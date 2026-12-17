import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;

const { getDb, schema } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const scope = await import("@/data/scope");

const admin = { id: "", role: "admin" as const, name: "Admin" };
let A1: { id: string; role: "associate"; name: string };
let A2: { id: string; role: "associate"; name: string };
let unit1: string, unit2: string, cust1: string, cust2: string;

async function mkUser(role: "admin" | "associate", email: string) {
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({ role, name: email, email, passwordHash: "x" }).returning();
  return u;
}

beforeAll(async () => {
  await runMigrations();
  const db = await getDb();
  admin.id = (await mkUser("admin", "admin@t.dev")).id;
  const u1 = await mkUser("associate", "a1@t.dev");
  const u2 = await mkUser("associate", "a2@t.dev");
  await db.insert(schema.associates).values([{ userId: u1.id, associateCode: "A001" }, { userId: u2.id, associateCode: "A002" }]);
  A1 = { id: u1.id, role: "associate", name: "A1" };
  A2 = { id: u2.id, role: "associate", name: "A2" };
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  const us = await db.insert(schema.units).values([
    { projectId: proj.id, unitNo: "1", area: 120000, basePrice: 10_000_000, totalPrice: 10_000_000 },
    { projectId: proj.id, unitNo: "2", area: 120000, basePrice: 20_000_000, totalPrice: 20_000_000 },
  ]).returning();
  unit1 = us[0].id; unit2 = us[1].id;
  const cs = await db.insert(schema.customers).values([
    { name: "C1", phone: "9000000001", source: "associate", associateId: A1.id },
    { name: "C2", phone: "9000000002", source: "associate", associateId: A2.id },
  ]).returning();
  cust1 = cs[0].id; cust2 = cs[1].id;
});

describe("bookings & payments", () => {
  let bookingId: string;

  it("creates a booking atomically with installments and token payment", async () => {
    const plan = (await (await getDb()).insert(schema.paymentPlans).values({
      name: "25/25/50", schedule: [{ label: "Booking", percent: 25, offsetDays: 0 }, { label: "Mid", percent: 25, offsetDays: 60 }, { label: "Final", percent: 50, offsetDays: 120 }],
    }).returning())[0];
    const b = await sales.createBooking(admin, { customerId: cust1, unitId: unit1, bookingDate: "2026-04-10", discount: 100_000, tokenAmount: 1_000_000, paymentPlanId: plan.id });
    bookingId = b.id;
    const db = await getDb();
    const insts = await db.select().from(schema.installments).where(eq(schema.installments.bookingId, b.id));
    expect(insts.reduce((s, i) => s + i.amount, 0)).toBe(9_900_000); // no paise lost
    expect(insts.find((i) => i.seq === 1)!.paidAmount).toBe(1_000_000);
    const [u] = await db.select().from(schema.units).where(eq(schema.units.id, unit1));
    expect(u.status).toBe("booked");
    expect(b.associateId).toBe(A1.id);
  });

  it("rejects double-booking a unit", async () => {
    await expect(sales.createBooking(admin, { customerId: cust2, unitId: unit1, bookingDate: "2026-04-11", discount: 0, tokenAmount: 0 })).rejects.toThrow(/not available/);
  });

  it("payment recording is idempotent", async () => {
    const a = await sales.recordPayment(admin, { bookingId, amount: 500_000, paidOn: "2026-05-01", mode: "upi", idempotencyKey: "k1" });
    const b = await sales.recordPayment(admin, { bookingId, amount: 500_000, paidOn: "2026-05-01", mode: "upi", idempotencyKey: "k1" });
    expect(b.id).toBe(a.id);
    const db = await getDb();
    const all = await db.select().from(schema.payments).where(eq(schema.payments.bookingId, bookingId));
    expect(all).toHaveLength(2); // token + this one
  });

  it("issues unique sequential receipt numbers", async () => {
    const db = await getDb();
    const all = await db.select().from(schema.payments).where(eq(schema.payments.bookingId, bookingId));
    expect(new Set(all.map((p) => p.receiptNo)).size).toBe(all.length);
  });

  it("rejects overpayment", async () => {
    await expect(sales.recordPayment(admin, { bookingId, amount: 99_999_999, paidOn: "2026-05-02", mode: "cash" })).rejects.toThrow(/exceeds/);
  });

  it("reversal restores installments and requires a reason", async () => {
    const p = await sales.recordPayment(admin, { bookingId, amount: 200_000, paidOn: "2026-05-03", mode: "cash" });
    await expect(sales.reversePayment(admin, p.id, " ")).rejects.toThrow(/reason/);
    await sales.reversePayment(admin, p.id, "Cheque bounced");
    const db = await getDb();
    const insts = await db.select().from(schema.installments).where(eq(schema.installments.bookingId, bookingId));
    expect(insts.reduce((s, i) => s + i.paidAmount, 0)).toBe(1_500_000);
  });

  it("completes booking and marks unit sold when fully paid, then cancel is allowed with refund calc", async () => {
    const detail = await sales.getBookingDetail(admin, bookingId);
    const due = detail.installments.reduce((s, i) => s + i.amount - i.paidAmount, 0);
    await sales.recordPayment(admin, { bookingId, amount: due, paidOn: "2026-06-01", mode: "bank_transfer" });
    const db = await getDb();
    expect((await db.select().from(schema.units).where(eq(schema.units.id, unit1)))[0].status).toBe("sold");
    const res = await sales.cancelBooking(admin, bookingId, { reason: "Customer request", charges: 500_000 });
    expect(res.refund).toBe(9_900_000 - 500_000);
    expect((await db.select().from(schema.units).where(eq(schema.units.id, unit1)))[0].status).toBe("available");
  });
});

describe("associate data isolation", () => {
  it("an associate cannot read another associate's booking even with the exact ID", async () => {
    const b = await sales.createBooking(admin, { customerId: cust2, unitId: unit2, bookingDate: "2026-04-12", discount: 0, tokenAmount: 100_000 });
    await expect(sales.getBookingDetail(A1, b.id)).rejects.toThrow(/not found/i);
    await expect(sales.getBookingDetail(A2, b.id)).resolves.toBeTruthy();
    await expect(sales.getBookingDetail(admin, b.id)).resolves.toBeTruthy();
  });

  it("scope helper yields only own id for associates and denies customers", async () => {
    const db = await getDb();
    expect(await scope.visibleAssociateIds(db, A1)).toEqual([A1.id]);
    expect(await scope.visibleAssociateIds(db, admin)).toBe("all");
    expect(await scope.visibleAssociateIds(db, { id: "x", role: "customer", name: "c" })).toEqual([]);
  });
});
