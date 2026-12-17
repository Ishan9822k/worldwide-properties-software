import { beforeAll, describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;

const { getDb, schema } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const comm = await import("@/data/commission");
const portal = await import("@/data/portal");
const q = await import("@/data/queries");
const { buildVoucherPdf } = await import("@/lib/voucher-pdf");

type A = { id: string; role: "associate"; name: string };
const admin = { id: "", role: "admin" as const, name: "Admin" };
let A1: A, A2: A;
let c1 = "", c2 = "", b1 = "", b2 = "", lead2 = "", payout2 = "";

beforeAll(async () => {
  await runMigrations();
  const db = await getDb();
  const mk = async (role: "admin" | "associate", email: string, code?: string) => {
    const [u] = await db.insert(schema.users).values({ role, name: email, email, passwordHash: "x" }).returning();
    if (code) await db.insert(schema.associates).values({ userId: u.id, associateCode: code });
    return u.id;
  };
  admin.id = await mk("admin", "admin@t.dev");
  A1 = { id: await mk("associate", "a1@t.dev", "A1"), role: "associate", name: "A1" };
  A2 = { id: await mk("associate", "a2@t.dev", "A2"), role: "associate", name: "A2" };
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  const us = await db.insert(schema.units).values([1, 2].map((i) => ({ projectId: proj.id, unitNo: `U${i}`, area: 100000, basePrice: 10_000_000, totalPrice: 10_000_000 }))).returning();
  const cs = await db.insert(schema.customers).values([
    { name: "Cust1", phone: "9000000001", source: "associate", associateId: A1.id }, { name: "Cust2", phone: "9000000002", source: "associate", associateId: A2.id },
  ]).returning();
  c1 = cs[0].id; c2 = cs[1].id;
  await db.insert(schema.commissionRules).values({ name: "2%", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01" });
  b1 = (await sales.createBooking(admin, { customerId: c1, unitId: us[0].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 5_000_000 })).id;
  b2 = (await sales.createBooking(admin, { customerId: c2, unitId: us[1].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 5_000_000 })).id;
  for (const a of [A1, A2]) {
    const ids = (await db.select().from(schema.commissionEntries)).filter((e) => e.associateId === a.id).map((e) => e.id);
    await comm.setEntriesStatus(admin, ids, "payable");
  }
  payout2 = (await comm.createPayout(admin, { associateId: A2.id, mode: "upi", paidOn: "2026-06-05" })).id;
  lead2 = (await portal.addLead(A2, { name: "Lead of A2", phone: "9111111111" })).id;
  await portal.addLead(A1, { name: "Lead of A1", phone: "9222222222" });
});

describe("an associate can never see another associate's data", () => {
  it("customers: list is scoped and a guessed customer id returns nothing", async () => {
    const list = await q.listCustomers(A1, {});
    expect(list.rows.map((r) => r.name)).toEqual(["Cust1"]);
    expect(await q.getCustomer(A1, c2)).toBeNull();
    expect(await q.getCustomer(A1, c1)).not.toBeNull();
  });
  it("search cannot be used to reach other associates' customers", async () => {
    expect((await q.listCustomers(A1, { q: "Cust2" })).rows).toHaveLength(0);
    expect((await q.listCustomers(A1, { source: "direct" })).rows).toHaveLength(0);
  });
  it("bookings and payments lists are scoped", async () => {
    expect((await q.listBookings(A1, {})).rows.map((r) => r.id)).toEqual([b1]);
    const pays = await q.listPayments(A1, {});
    expect(pays.rows.every((p) => p.bookingId === b1)).toBe(true);
    await expect(sales.getBookingDetail(A1, b2)).rejects.toThrow(/not found/i);
  });
  it("overdue list is scoped", async () => {
    const o = await q.listOverdue(A1);
    expect(o.every((r) => r.bookingId === b1)).toBe(true);
  });
  it("leads: list scoped; changing or logging on another associate's lead behaves as not found", async () => {
    expect((await portal.myLeads(A1)).map((l) => l.name)).toEqual(["Lead of A1"]);
    await expect(portal.setLeadStatus(A1, lead2, "lost")).rejects.toThrow(/not found/i);
    await expect(portal.logLeadActivity(A1, lead2, { kind: "note", outcome: "x" })).rejects.toThrow(/not found/i);
    await portal.setLeadStatus(A2, lead2, "contacted"); // the owner can
  });
  it("commission: dashboard balances and payouts only reflect me", async () => {
    const h1 = await portal.homeStats(A1), h2 = await portal.homeStats(A2);
    expect(h1.balance.payable).toBe(100_000); // 2% of ₹50,000
    expect(h1.balance.paid).toBe(0);
    expect(h2.balance.paid).toBe(100_000);
    expect(await portal.myPayouts(A1)).toHaveLength(0);
    expect(h1.customers).toBe(1);
  });
  it("voucher PDFs: another associate's voucher id yields nothing; the owner and no-filter (admin) get it", async () => {
    expect(await buildVoucherPdf(payout2, A1.id)).toBeNull();
    const own = await buildVoucherPdf(payout2, A2.id);
    expect(own?.buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await buildVoucherPdf(payout2)).not.toBeNull();
  });
  it("customers an associate creates are always attributed to them (cannot be forged)", async () => {
    const c = await portal.addMyCustomer(A1, { name: "New", phone: "9333333333" });
    expect(c.associateId).toBe(A1.id);
    expect(c.source).toBe("associate");
    expect((await q.listCustomers(A2, {})).rows.map((r) => r.name)).not.toContain("New");
  });
  it("portal functions refuse non-associate actors and customers", async () => {
    await expect(portal.myLeads(admin as never)).rejects.toThrow(/Associates only/);
    await expect(portal.homeStats({ id: A1.id, role: "customer", name: "x" } as never)).rejects.toThrow(/Associates only/);
  });
});
