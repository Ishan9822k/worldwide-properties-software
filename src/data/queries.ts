import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { scoped } from "@/db/rls";
import { getDb, schema } from "@/db";
import { todayIST } from "@/lib/format";
import type { Actor } from "./common";
import { assocPredicate, visibleAssociateIds } from "./scope";

export const PAGE_SIZE = 20;
const offset = (page: number) => Math.max(0, (page - 1) * PAGE_SIZE);
const num = (v: unknown) => Number(v ?? 0);
async function raw<T>(q: SQL): Promise<T[]> {
  const db = await getDb();
  const r = await db.execute(q);
  return (Array.isArray(r) ? r : (r as { rows: T[] }).rows) as T[];
}

/* ───── Projects & units ───── */

export async function listProjects() {
  return raw<{ id: string; name: string; banner_url: string | null; type: string; city: string | null; location: string | null; status: string; total: number; available: number; hold: number; booked: number; sold: number }>(sql`
    select p.id, p.name, p.banner_url, p.type, p.city, p.location, p.status,
      count(u.id)::int total,
      (count(*) filter (where u.status='available'))::int available,
      (count(*) filter (where u.status='hold'))::int hold,
      (count(*) filter (where u.status='booked'))::int booked,
      (count(*) filter (where u.status='sold'))::int sold
    from projects p left join units u on u.project_id = p.id and u.deleted_at is null
    where p.deleted_at is null group by p.id order by p.created_at desc`);
}

export async function getProjectWithUnits(projectId: string) {
  const db = await getDb();
  const [project] = await db.select().from(schema.projects).where(and(eq(schema.projects.id, projectId), isNull(schema.projects.deletedAt)));
  if (!project) return null;
  const units = await raw<{
    id: string; unit_no: string; type: string; area: number; area_unit: string; facing: string | null; total_price: number; status: string;
    hold_until: string | null; layout_row: number | null; layout_col: number | null;
    booking_id: string | null; customer_name: string | null; customer_id: string | null; associate_name: string | null; paid: number | null; booking_total: number | null;
  }>(sql`
    select u.id, u.unit_no, u.type, u.area, u.area_unit, u.facing, u.total_price, u.status, u.hold_until, u.layout_row, u.layout_col,
      b.id booking_id, c.name customer_name, c.id customer_id, au.name associate_name, b.total_price booking_total,
      (select coalesce(sum(amount),0) from payments p where p.booking_id = b.id and p.status='received') paid
    from units u
    left join bookings b on b.unit_id = u.id and b.status in ('active','completed')
    left join customers c on c.id = b.customer_id
    left join users au on au.id = b.associate_id
    where u.project_id = ${projectId} and u.deleted_at is null
    order by u.layout_row nulls last, u.layout_col nulls last, u.unit_no`);
  return { project, units: units.map((u) => ({ ...u, paid: num(u.paid), booking_total: u.booking_total === null ? null : num(u.booking_total) })) };
}

export async function availableUnits() {
  return raw<{ id: string; unit_no: string; project_name: string; total_price: number }>(sql`
    select u.id, u.unit_no, p.name project_name, u.total_price from units u join projects p on p.id = u.project_id
    where u.deleted_at is null and (u.status = 'available' or (u.status='hold' and u.hold_until < now())) order by p.name, u.unit_no`);
}

/* ───── Customers ───── */

async function listCustomers_(actor: Actor, opts: { q?: string; page?: number; source?: string }) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  const where = and(
    isNull(schema.customers.deletedAt),
    assocPredicate(schema.customers.associateId, ids),
    opts.q ? or(ilike(schema.customers.name, `%${opts.q}%`), ilike(schema.customers.phone, `%${opts.q}%`)) : undefined,
    opts.source === "direct" ? eq(schema.customers.source, "direct") : opts.source === "associate" ? eq(schema.customers.source, "associate") : undefined,
  );
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.customers).where(where);
  const rows = await db
    .select({
      id: schema.customers.id, name: schema.customers.name, phone: schema.customers.phone, source: schema.customers.source,
      associateName: schema.users.name, createdAt: schema.customers.createdAt,
      invested: sql<number>`coalesce((select sum(b.total_price) from bookings b where b.customer_id = ${schema.customers.id} and b.status <> 'cancelled'),0)`,
      paid: sql<number>`coalesce((select sum(p.amount) from payments p join bookings b on b.id = p.booking_id where b.customer_id = ${schema.customers.id} and p.status='received'),0)`,
    })
    .from(schema.customers)
    .leftJoin(schema.users, eq(schema.users.id, schema.customers.associateId))
    .where(where)
    .orderBy(desc(schema.customers.createdAt))
    .limit(PAGE_SIZE)
    .offset(offset(opts.page ?? 1));
  return { rows: rows.map((r) => ({ ...r, invested: num(r.invested), paid: num(r.paid) })), total: n };
}

async function getCustomer_(actor: Actor, id: string) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  const [customer] = await db.select().from(schema.customers).where(and(eq(schema.customers.id, id), isNull(schema.customers.deletedAt), assocPredicate(schema.customers.associateId, ids)));
  if (!customer) return null;
  const [assoc] = customer.associateId
    ? await db.select({ name: schema.users.name, code: schema.associates.associateCode }).from(schema.associates).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId)).where(eq(schema.associates.userId, customer.associateId))
    : [];
  const bookings = await raw<{ id: string; booking_no: string; status: string; total_price: number; unit_no: string; project_name: string; paid: number; booking_date: string }>(sql`
    select b.id, b.booking_no, b.status, b.total_price, b.booking_date, u.unit_no, p.name project_name,
      (select coalesce(sum(amount),0) from payments x where x.booking_id=b.id and x.status='received') paid
    from bookings b join units u on u.id=b.unit_id join projects p on p.id=u.project_id
    where b.customer_id = ${id} order by b.created_at desc`);
  const timeline = await raw<{ at: string; label: string; amount: number | null }>(sql`
    select b.created_at at, 'Booked ' || u.unit_no || ' (' || b.booking_no || ')' label, b.total_price amount from bookings b join units u on u.id=b.unit_id where b.customer_id=${id}
    union all
    select p.created_at, 'Payment ' || p.receipt_no || case when p.status='reversed' then ' (reversed)' else '' end, p.amount from payments p join bookings b on b.id=p.booking_id where b.customer_id=${id}
    order by at desc limit 30`);
  return { customer, associate: assoc ?? null, bookings: bookings.map((b) => ({ ...b, paid: num(b.paid), total_price: num(b.total_price) })), timeline: timeline.map((t) => ({ ...t, amount: t.amount === null ? null : num(t.amount) })) };
}

export async function customerOptions(actor: Actor) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  return db.select({ id: schema.customers.id, name: schema.customers.name, phone: schema.customers.phone, associateId: schema.customers.associateId })
    .from(schema.customers).where(and(isNull(schema.customers.deletedAt), assocPredicate(schema.customers.associateId, ids))).orderBy(asc(schema.customers.name));
}

export async function associateOptions() {
  const db = await getDb();
  return db.select({ id: schema.associates.userId, name: schema.users.name, code: schema.associates.associateCode })
    .from(schema.associates).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId))
    .where(and(isNull(schema.users.deletedAt), eq(schema.users.status, "active"))).orderBy(asc(schema.associates.associateCode));
}

export async function paymentPlanOptions() {
  const db = await getDb();
  return db.select().from(schema.paymentPlans).where(eq(schema.paymentPlans.isActive, true));
}

/* ───── Bookings & payments ───── */

async function listBookings_(actor: Actor, opts: { page?: number; status?: string; q?: string }) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  const status = ["active", "completed", "cancelled"].includes(opts.status ?? "") ? (opts.status as "active" | "completed" | "cancelled") : undefined;
  const where = and(
    assocPredicate(schema.bookings.associateId, ids),
    status ? eq(schema.bookings.status, status) : undefined,
    opts.q ? or(ilike(schema.customers.name, `%${opts.q}%`), ilike(schema.bookings.bookingNo, `%${opts.q}%`), ilike(schema.units.unitNo, `%${opts.q}%`)) : undefined,
  );
  const base = db.select({ n: sql<number>`count(*)::int` }).from(schema.bookings)
    .innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId)).innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId)).where(where);
  const [{ n }] = await base;
  const rows = await db.select({
    id: schema.bookings.id, bookingNo: schema.bookings.bookingNo, date: schema.bookings.bookingDate, status: schema.bookings.status,
    total: schema.bookings.totalPrice, customer: schema.customers.name, unitNo: schema.units.unitNo, project: schema.projects.name,
    paid: sql<number>`coalesce((select sum(p.amount) from payments p where p.booking_id = ${schema.bookings.id} and p.status='received'),0)`,
  }).from(schema.bookings)
    .innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.units.projectId))
    .where(where).orderBy(desc(schema.bookings.createdAt)).limit(PAGE_SIZE).offset(offset(opts.page ?? 1));
  return { rows: rows.map((r) => ({ ...r, paid: num(r.paid) })), total: n };
}

async function listPayments_(actor: Actor, opts: { page?: number }) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  const where = assocPredicate(schema.bookings.associateId, ids);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.payments).innerJoin(schema.bookings, eq(schema.bookings.id, schema.payments.bookingId)).where(where);
  const rows = await db.select({
    id: schema.payments.id, receiptNo: schema.payments.receiptNo, amount: schema.payments.amount, paidOn: schema.payments.paidOn, mode: schema.payments.mode,
    status: schema.payments.status, reference: schema.payments.referenceNo, bookingId: schema.bookings.id, bookingNo: schema.bookings.bookingNo, customer: schema.customers.name,
  }).from(schema.payments)
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.payments.bookingId))
    .innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(where).orderBy(desc(schema.payments.createdAt)).limit(PAGE_SIZE).offset(offset(opts.page ?? 1));
  return { rows, total: n };
}

async function listOverdue_(actor: Actor) {
  const db = await getDb();
  const ids = await visibleAssociateIds(db, actor);
  const where = and(
    assocPredicate(schema.bookings.associateId, ids),
    eq(schema.bookings.status, "active"),
    sql`${schema.installments.status} in ('pending','partial')`,
    sql`${schema.installments.dueDate} < ${todayIST()}`,
  );
  const rows = await db.select({
    id: schema.installments.id, label: schema.installments.label, dueDate: schema.installments.dueDate,
    due: sql<number>`${schema.installments.amount} - ${schema.installments.paidAmount}`,
    bookingId: schema.bookings.id, bookingNo: schema.bookings.bookingNo, customer: schema.customers.name, phone: schema.customers.phone,
  }).from(schema.installments)
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.installments.bookingId))
    .innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(where).orderBy(asc(schema.installments.dueDate)).limit(200);
  return rows.map((r) => ({ ...r, due: num(r.due) }));
}

export async function listAudit(opts: { page?: number; entity?: string; q?: string }) {
  const db = await getDb();
  const where = and(opts.entity ? eq(schema.auditLogs.entity, opts.entity) : undefined, opts.q ? or(ilike(schema.auditLogs.action, `%${opts.q}%`), ilike(schema.auditLogs.actorName, `%${opts.q}%`)) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.auditLogs).where(where);
  const rows = await db.select().from(schema.auditLogs).where(where).orderBy(desc(schema.auditLogs.at)).limit(PAGE_SIZE).offset(offset(opts.page ?? 1));
  return { rows, total: n };
}

/* Every function below runs under Postgres RLS for associate/customer actors (see src/db/rls.ts). */
export const listCustomers = scoped(listCustomers_);
export const getCustomer = scoped(getCustomer_);
export const listBookings = scoped(listBookings_);
export const listPayments = scoped(listPayments_);
export const listOverdue = scoped(listOverdue_);
