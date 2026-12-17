import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { scoped } from "@/db/rls";
import { getDb, schema } from "@/db";
import { audit, DomainError, type Actor } from "./common";
import { generatePassword } from "./associates";
import bcrypt from "bcryptjs";

/** Resolves the customer record that belongs to the signed-in customer user. Identity comes ONLY from the session actor. */
async function me(actor: Actor) {
  if (actor.role !== "customer") throw new DomainError("Customers only", "forbidden");
  const db = await getDb();
  const [c] = await db.select().from(schema.customers).where(and(eq(schema.customers.userId, actor.id), isNull(schema.customers.deletedAt)));
  if (!c) throw new DomainError("Customer not found", "not_found");
  return { db, c };
}

async function customerHome_(actor: Actor) {
  const { db, c } = await me(actor);
  const bookings = await db.select({
    id: schema.bookings.id, bookingNo: schema.bookings.bookingNo, status: schema.bookings.status, total: schema.bookings.totalPrice, bookingDate: schema.bookings.bookingDate,
    unitNo: schema.units.unitNo, project: schema.projects.name,
    paid: sql<number>`coalesce((select sum(amount) from payments p where p.booking_id = ${schema.bookings.id} and p.status='received'),0)`,
  }).from(schema.bookings).innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId)).innerJoin(schema.projects, eq(schema.projects.id, schema.units.projectId))
    .where(eq(schema.bookings.customerId, c.id)).orderBy(desc(schema.bookings.createdAt));
  const ids = bookings.filter((b) => b.status === "active").map((b) => b.id);
  const next = ids.length ? await db.select({ bookingNo: schema.bookings.bookingNo, label: schema.installments.label, due: schema.installments.dueDate, left: sql<number>`${schema.installments.amount} - ${schema.installments.paidAmount}` })
    .from(schema.installments).innerJoin(schema.bookings, eq(schema.bookings.id, schema.installments.bookingId))
    .where(and(eq(schema.bookings.customerId, c.id), eq(schema.bookings.status, "active"), sql`${schema.installments.status} in ('pending','partial')`)).orderBy(asc(schema.installments.dueDate)).limit(5) : [];
  return { customer: { name: c.name, phone: c.phone, email: c.email }, bookings: bookings.map((b) => ({ ...b, paid: Number(b.paid) })), upcoming: next.map((n) => ({ ...n, left: Number(n.left) })) };
}

async function customerBooking_(actor: Actor, bookingId: string) {
  const { db, c } = await me(actor);
  const [b] = await db.select().from(schema.bookings).where(and(eq(schema.bookings.id, bookingId), eq(schema.bookings.customerId, c.id)));
  if (!b) throw new DomainError("Booking not found", "not_found"); // someone else's booking looks identical to a missing one
  const [u] = await db.select().from(schema.units).where(eq(schema.units.id, b.unitId));
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, u.projectId));
  const installments = await db.select().from(schema.installments).where(eq(schema.installments.bookingId, b.id)).orderBy(asc(schema.installments.seq));
  const payments = await db.select({ id: schema.payments.id, amount: schema.payments.amount, paidOn: schema.payments.paidOn, mode: schema.payments.mode, receiptNo: schema.payments.receiptNo, status: schema.payments.status })
    .from(schema.payments).where(eq(schema.payments.bookingId, b.id)).orderBy(desc(schema.payments.paidOn));
  return { booking: b, unit: u, project: p, installments, payments };
}

async function customerPayments_(actor: Actor) {
  const { db, c } = await me(actor);
  return db.select({ id: schema.payments.id, amount: schema.payments.amount, paidOn: schema.payments.paidOn, mode: schema.payments.mode, receiptNo: schema.payments.receiptNo, status: schema.payments.status, bookingNo: schema.bookings.bookingNo })
    .from(schema.payments).innerJoin(schema.bookings, eq(schema.bookings.id, schema.payments.bookingId)).where(eq(schema.bookings.customerId, c.id)).orderBy(desc(schema.payments.paidOn));
}

/** True when the payment belongs to this customer user (used by the receipt download). */
export async function customerOwnsPayment(userId: string, paymentId: string): Promise<boolean> {
  const db = await getDb();
  const [r] = await db.select({ id: schema.payments.id }).from(schema.payments).innerJoin(schema.bookings, eq(schema.bookings.id, schema.payments.bookingId)).innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(and(eq(schema.payments.id, paymentId), eq(schema.customers.userId, userId)));
  return !!r;
}

/** Staff: enable (or re-issue) portal access. The one-time password is returned to the caller and never stored or logged in clear. */
export async function enableCustomerAccess(actor: Actor, customerId: string): Promise<{ email: string; password: string }> {
  if (actor.role !== "admin") throw new DomainError("Admin only", "forbidden");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.id, customerId)).for("update");
    if (!c || c.deletedAt) throw new DomainError("Customer not found", "not_found");
    if (!c.email) throw new DomainError("Add the customer's email address first — it is their login.");
    const email = c.email.trim().toLowerCase();
    const password = generatePassword();
    const passwordHash = await bcrypt.hash(password, 11);
    if (c.userId) {
      await tx.update(schema.users).set({ passwordHash, sessionVersion: sql`${schema.users.sessionVersion} + 1`, failedLogins: 0, lockedUntil: null, status: "active" }).where(eq(schema.users.id, c.userId));
      await audit(tx, actor, "customer.access_reset", "customer", c.id, null, null);
    } else {
      const [taken] = await tx.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
      if (taken) throw new DomainError("That email is already used by another account.", "conflict");
      const [u] = await tx.insert(schema.users).values({ role: "customer", name: c.name, email, phone: c.phone, passwordHash }).returning();
      await tx.update(schema.customers).set({ userId: u.id }).where(eq(schema.customers.id, c.id));
      await audit(tx, actor, "customer.access_enabled", "customer", c.id, null, { email });
    }
    return { email, password };
  });
}

/* Every function below runs under Postgres RLS for associate/customer actors (see src/db/rls.ts). */
export const customerHome = scoped(customerHome_);
export const customerBooking = scoped(customerBooking_);
export const customerPayments = scoped(customerPayments_);
