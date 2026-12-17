import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;

const { getDb, schema } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const comm = await import("@/data/commission");

const admin = { id: "", role: "admin" as const, name: "Admin" };
let seller = "", parent = "", grand = "", projectId = "";
const units: string[] = [];
let custId = "";

async function mk(email: string, role: "admin" | "associate", code?: string, parentId?: string) {
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({ role, name: email, email, passwordHash: "x" }).returning();
  if (code) await db.insert(schema.associates).values({ userId: u.id, associateCode: code, parentAssociateId: parentId ?? null });
  return u.id;
}
const entries = async (assoc?: string) => (await (await getDb()).select().from(schema.commissionEntries)).filter((e) => !assoc || e.associateId === assoc);
const sum = (rows: { amount: number; status: string }[], st?: string[]) => rows.filter((r) => !st || st.includes(r.status)).reduce((a, r) => a + r.amount, 0);

beforeAll(async () => {
  await runMigrations();
  const db = await getDb();
  admin.id = await mk("admin@t.dev", "admin");
  grand = await mk("g@t.dev", "associate", "G1");
  parent = await mk("p@t.dev", "associate", "P1", grand);
  seller = await mk("s@t.dev", "associate", "S1", parent);
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  projectId = proj.id;
  const us = await db.insert(schema.units).values(Array.from({ length: 4 }, (_, i) => ({ projectId, unitNo: `U${i}`, area: 100000, basePrice: 10_000_000, totalPrice: 10_000_000 }))).returning();
  units.push(...us.map((u) => u.id));
  const [c] = await db.insert(schema.customers).values({ name: "C", phone: "9000000001", source: "associate", associateId: seller }).returning();
  custId = c.id;
  await db.insert(schema.commissionRules).values({ name: "Global 2% on payments", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01", levelOverrides: [100, 50] });
});

describe("accrual on payment", () => {
  let bk = "";
  it("accrues proportional commission inside the payment transaction", async () => {
    const b = await sales.createBooking(admin, { customerId: custId, unitId: units[0], bookingDate: "2026-06-01", discount: 0, tokenAmount: 1_000_000 });
    bk = b.id;
    const e = await entries(seller);
    expect(e).toHaveLength(1);
    expect(e[0].amount).toBe(20_000); // 2% of ₹10,000
    expect(e[0].status).toBe("earned");
    expect(e[0].ruleSnapshot).toMatchObject({ calcType: "percent", value: 200 });
    expect(e[0].explanation).toMatch(/2% of sale price/);
  });
  it("multi-level is OFF by default: no upline entries", async () => {
    expect(await entries(parent)).toHaveLength(0);
  });
  it("direct sales (no associate) earn nothing", async () => {
    const db = await getDb();
    const [direct] = await db.insert(schema.customers).values({ name: "D", phone: "9000000002" }).returning();
    await sales.createBooking(admin, { customerId: direct.id, unitId: units[3], bookingDate: "2026-06-01", discount: 0, tokenAmount: 1_000_000 });
    expect((await entries()).filter((e) => e.bookingId !== bk && e.associateId === seller)).toHaveLength(0);
  });
  it("a failed payment creates no commission (atomic)", async () => {
    const before = (await entries()).length;
    await expect(sales.recordPayment(admin, { bookingId: bk, amount: 99_999_999_999, paidOn: "2026-06-02", mode: "cash" })).rejects.toThrow();
    expect((await entries()).length).toBe(before);
  });
  it("reversing a payment claws back an unpaid entry (nets to zero)", async () => {
    const p = await sales.recordPayment(admin, { bookingId: bk, amount: 2_000_000, paidOn: "2026-06-03", mode: "upi" });
    expect(sum(await entries(seller), ["earned"])).toBe(20_000 + 40_000);
    await sales.reversePayment(admin, p.id, "Cheque bounced");
    const e = await entries(seller);
    expect(sum(e, ["earned", "payable", "paid"])).toBe(20_000);
    expect(e.filter((x) => x.status === "reversed")).toHaveLength(2); // original + its clawback
    // idempotent: a second clawback pass creates nothing new
    const db = await getDb();
    await db.transaction((tx) => comm.clawbackForPayment(tx, admin, p.id, "again"));
    expect((await entries(seller)).length).toBe(e.length);
  });
});

describe("approval, payout, TDS and post-payout clawback", () => {
  it("approve → payable → payout with TDS; voucher numbered; entries paid", async () => {
    await comm.saveCommissionSettings(admin, { ...comm.DEFAULT_SETTINGS, tdsBps: 500, tdsThresholdPaise: 10_000 });
    const earned = (await entries(seller)).filter((e) => e.status === "earned").map((e) => e.id);
    expect(await comm.setEntriesStatus(admin, earned, "payable")).toBe(earned.length);
    const p = await comm.createPayout(admin, { associateId: seller, mode: "bank_transfer", paidOn: "2026-06-10", referenceNo: "UTR1" });
    expect(p.grossAmount).toBe(20_000);
    expect(p.tdsAmount).toBe(1_000);
    expect(p.netAmount).toBe(19_000);
    expect(p.voucherNo).toMatch(/^PAY\/\d{4}-\d{2}\/00001$/);
    expect((await entries(seller)).filter((e) => e.status === "paid")).toHaveLength(1);
    await expect(comm.createPayout(admin, { associateId: seller, mode: "cash", paidOn: "2026-06-11" })).rejects.toThrow(/Nothing payable/);
  });
  it("cancelling after payout leaves a negative balance recovered from the next payout", async () => {
    const [b] = await (await getDb()).select().from(schema.bookings).where(eq(schema.bookings.unitId, units[0]));
    await sales.cancelBooking(admin, b.id, { reason: "Customer request", charges: 0 });
    const bal = await comm.balances(await getDb(), seller);
    expect(bal.payable).toBe(-20_000); // clawback of an already-paid entry
    expect(bal.paid).toBe(20_000);
    await expect(comm.createPayout(admin, { associateId: seller, mode: "cash", paidOn: "2026-06-12" })).rejects.toThrow(/zero or negative/);
    // a new sale earns, and the next payout nets the debt
    const b2 = await sales.createBooking(admin, { customerId: custId, unitId: units[1], bookingDate: "2026-07-01", discount: 0, tokenAmount: 5_000_000 });
    expect(b2.id).toBeTruthy();
    const ids = (await entries(seller)).filter((e) => e.status === "earned").map((e) => e.id);
    await comm.setEntriesStatus(admin, ids, "payable");
    const p2 = await comm.createPayout(admin, { associateId: seller, mode: "upi", paidOn: "2026-07-05" });
    expect(p2.grossAmount).toBe(100_000 - 20_000); // 2% of ₹50,000 = ₹1,000 minus ₹200 debt
  });
  it("ledger running balance ignores reversed pairs", async () => {
    const l = await comm.ledger(await getDb(), seller);
    expect(l.length).toBeGreaterThan(3);
    expect(l[l.length - 1].running).toBe(sum(await entries(seller), ["earned", "payable", "paid", "held"]));
  });
});

describe("multi-level overrides (enabled)", () => {
  it("creates level-1 and level-2 entries when the toggle is on", async () => {
    await comm.saveCommissionSettings(admin, { ...comm.DEFAULT_SETTINGS, multiLevel: true, maxLevels: 2 });
    const db = await getDb();
    const [c2] = await db.insert(schema.customers).values({ name: "C2", phone: "9000000003", source: "associate", associateId: seller }).returning();
    await sales.createBooking(admin, { customerId: c2.id, unitId: units[2], bookingDate: "2026-08-01", discount: 0, tokenAmount: 10_000_000 });
    expect(sum((await entries(parent)), ["earned"])).toBe(100_000); // 1% of ₹1,00,000
    expect(sum((await entries(grand)), ["earned"])).toBe(50_000); // 0.5%
  });
});

describe("rule changes never rewrite history", () => {
  it("saving a new rule version retires the old one; old entries keep their snapshot", async () => {
    const rules = await comm.loadRules(await getDb());
    const g = rules[0];
    const before = await entries(seller);
    await comm.saveRule(admin, { ...g, value: 300, effectiveFrom: "2026-09-01" });
    const after = await entries(seller);
    expect(after.map((e) => e.amount)).toEqual(before.map((e) => e.amount));
    const all = await comm.loadRules(await getDb());
    expect(all.find((r) => r.id === g.id)?.effectiveTo).toBe("2026-08-31");
    expect(all.some((r) => r.value === 300 && r.effectiveFrom === "2026-09-01")).toBe(true);
  });
});
