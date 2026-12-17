import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;

const { sql } = await import("drizzle-orm");
const { getDb, getRootDb, schema } = await import("@/db");
const { runAs } = await import("@/db/rls");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const comm = await import("@/data/commission");
const cp = await import("@/data/customer-portal");
const portal = await import("@/data/portal");
const q = await import("@/data/queries");

type Rows = Record<string, unknown>[];
const admin = { id: "", role: "admin" as const, name: "Admin" };
const mkA = (name: string) => ({ id: "", role: "associate" as const, name });
const top = mkA("Top"), mid = mkA("Mid"), other = mkA("Other");
let custMid: { id: string; role: "customer"; name: string }, custOther: { id: string; role: "customer"; name: string };
let cMidId = "", cOtherId = "", bMid = "", bOther = "", leadOther = "";

/** Raw SQL under a given actor's RLS scope. */
async function as<T = Rows>(actor: { id: string; role: "associate" | "customer" | "admin" }, query: ReturnType<typeof sql>): Promise<T> {
  return runAs(actor, async () => {
    const r = (await (await getDb()).execute(query)) as unknown as { rows?: Rows } | Rows;
    return (Array.isArray(r) ? r : (r.rows ?? [])) as T;
  });
}

beforeAll(async () => {
  await runMigrations();
  const db = await getRootDb();
  const mk = async (role: "admin" | "associate" | "customer", email: string, code?: string, parent?: string) => {
    const [u] = await db.insert(schema.users).values({ role, name: email.split("@")[0], email, passwordHash: "secret-hash" }).returning();
    if (code) await db.insert(schema.associates).values({ userId: u.id, associateCode: code, parentAssociateId: parent, bankDetailsEnc: "enc-bank-data" });
    return u.id;
  };
  admin.id = await mk("admin", "admin@t.dev");
  top.id = await mk("associate", "top@t.dev", "T1");
  mid.id = await mk("associate", "mid@t.dev", "T2", top.id);
  other.id = await mk("associate", "other@t.dev", "T9");
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  const us = await db.insert(schema.units).values([1, 2, 3].map((i) => ({ projectId: proj.id, unitNo: `U${i}`, area: 100000, basePrice: 10_000_000, totalPrice: 10_000_000 }))).returning();
  const cs = await db.insert(schema.customers).values([
    { name: "Cust Mid", phone: "9000000001", email: "cm@t.dev", pan: "ABCDE1234F", source: "associate", associateId: mid.id },
    { name: "Cust Other", phone: "9000000002", email: "co@t.dev", pan: "ZZZZZ9999Z", source: "associate", associateId: other.id },
  ]).returning();
  cMidId = cs[0].id; cOtherId = cs[1].id;
  await db.insert(schema.commissionRules).values({ name: "2%", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01", levelOverrides: [100] });
  await comm.saveCommissionSettings(admin, { multiLevel: true, maxLevels: 3, autoApprove: false, tdsBps: 0, tdsThresholdPaise: 0 });
  bMid = (await sales.createBooking(admin, { customerId: cMidId, unitId: us[0].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 1_000_000 })).id;
  bOther = (await sales.createBooking(admin, { customerId: cOtherId, unitId: us[1].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 2_000_000 })).id;
  await cp.enableCustomerAccess(admin, cMidId); await cp.enableCustomerAccess(admin, cOtherId);
  const links = await db.select().from(schema.customers);
  custMid = { id: links.find((c) => c.id === cMidId)!.userId!, role: "customer", name: "Cust Mid" };
  custOther = { id: links.find((c) => c.id === cOtherId)!.userId!, role: "customer", name: "Cust Other" };
  leadOther = (await portal.addLead(other, { name: "Other lead", phone: "9111111111" })).id;
  await portal.addLead(mid, { name: "Mid lead", phone: "9222222222" });
});

describe("the scope really switches to the restricted role", () => {
  it("inside runAs the session is app_restricted with the actor's GUCs; outside it is not", async () => {
    const [r] = await as(mid, sql`select current_user as u, app_uid()::text as uid, app_role() as role`);
    expect(r).toEqual({ u: "app_restricted", uid: mid.id, role: "associate" });
    const [o] = (await (await getRootDb()).execute(sql`select current_user as u`) as unknown as { rows: Rows }).rows;
    expect(o.u).not.toBe("app_restricted");
  });
  it("staff pass straight through (privileged connection)", async () => {
    const rows = await as(admin, sql`select id from customers`);
    expect(rows).toHaveLength(2);
  });
  it("the role does not leak after the transaction ends", async () => {
    await as(mid, sql`select 1`);
    expect(((await (await getRootDb()).execute(sql`select count(*)::int n from customers`)) as unknown as { rows: Rows }).rows[0].n).toBe(2);
  });
});

describe("associates: the DATABASE hides other people's rows even with no WHERE clause", () => {
  it("customers, bookings, payments, instalments, allocations", async () => {
    expect((await as(mid, sql`select name from customers`)).map((r) => r.name)).toEqual(["Cust Mid"]);
    expect((await as(other, sql`select name from customers`)).map((r) => r.name)).toEqual(["Cust Other"]);
    expect((await as(mid, sql`select id from bookings`)).map((r) => r.id)).toEqual([bMid]);
    expect((await as(mid, sql`select booking_id from payments`)).every((r) => r.booking_id === bMid)).toBe(true);
    expect((await as(mid, sql`select booking_id from installments`)).every((r) => r.booking_id === bMid)).toBe(true);
    expect((await as(other, sql`select count(*)::int n from payment_allocations`))[0].n).toBeGreaterThan(0);
    expect((await as(mid, sql`select * from customers where id = ${cOtherId}`))).toHaveLength(0);
  });
  it("leads and activities", async () => {
    expect((await as(mid, sql`select name from leads`)).map((r) => r.name)).toEqual(["Mid lead"]);
    expect(await as(mid, sql`select * from leads where id = ${leadOther}`)).toHaveLength(0);
  });
  it("commission entries and payouts are own-only", async () => {
    const e = await as(mid, sql`select associate_id from commission_entries`);
    expect(e.length).toBeGreaterThan(0);
    expect(e.every((r) => r.associate_id === mid.id)).toBe(true);
    expect(await as(other, sql`select * from commission_entries where associate_id = ${mid.id}`)).toHaveLength(0);
  });
  it("a team override shows the underlying booking row but NOT its customer, payments or instalments", async () => {
    expect((await as(top, sql`select id from bookings`)).map((r) => r.id)).toEqual([bMid]); // via Top's override entry
    expect(await as(top, sql`select * from customers`)).toHaveLength(0);
    expect(await as(top, sql`select * from payments`)).toHaveLength(0);
    expect(await as(top, sql`select * from installments`)).toHaveLength(0);
  });
  it("users/associates: only my own row", async () => {
    expect((await as(mid, sql`select id from users`)).map((r) => r.id)).toEqual([mid.id]);
    expect((await as(mid, sql`select user_id from associates`)).map((r) => r.user_id)).toEqual([mid.id]);
  });
});

describe("associates cannot write outside their lane", () => {
  const denied = async (actor: typeof mid, query: ReturnType<typeof sql>) => { await expect(as(actor, query)).rejects.toThrow(); };
  it("cannot create a lead or customer owned by someone else, or a 'direct' customer", async () => {
    await denied(mid, sql`insert into leads (name, phone, associate_id) values ('x','9333333333', ${other.id})`);
    await denied(mid, sql`insert into customers (name, phone, associate_id, source) values ('x','9333333333', ${other.id}, 'associate')`);
    await denied(mid, sql`insert into customers (name, phone, associate_id, source) values ('x','9333333333', ${mid.id}, 'direct')`);
    await denied(mid, sql`insert into customers (name, phone, associate_id, source, user_id) values ('x','9333333333', ${mid.id}, 'associate', ${other.id})`);
  });
  it("updating another associate's lead changes nothing; own lead works", async () => {
    await as(mid, sql`update leads set status = 'lost' where id = ${leadOther}`);
    expect(((await (await getRootDb()).execute(sql`select status from leads where id = ${leadOther}`)) as unknown as { rows: Rows }).rows[0].status).toBe("new");
    await denied(mid, sql`update leads set associate_id = ${mid.id} where id = ${leadOther}`); // column not even grantable
  });
  it("cannot modify money, bookings, units, commission or settings", async () => {
    await denied(mid, sql`update bookings set total_price = 1`);
    await denied(mid, sql`delete from payments`);
    await denied(mid, sql`update commission_entries set amount = amount * 100`);
    await denied(mid, sql`insert into commission_entries (booking_id, associate_id, amount) values (${bMid}, ${mid.id}, 1)`);
    await denied(mid, sql`update units set status = 'available'`);
    await denied(mid, sql`insert into payments (booking_id, amount, paid_on, mode, receipt_no) values (${bMid}, 1, now(), 'cash', 'X')`);
  });
  it("cannot read secrets: commission rules, settings, audit log, password hashes, bank details, lockout state", async () => {
    await denied(mid, sql`select * from commission_rules`);
    await denied(mid, sql`select * from settings`);
    await denied(mid, sql`select * from audit_logs`);
    await denied(mid, sql`select * from counters`);
    await denied(mid, sql`select password_hash from users`);
    await denied(mid, sql`select * from users`); // SELECT * includes the hash column
    await denied(mid, sql`select bank_details_enc from associates`);
    await denied(mid, sql`select session_version from users`);
  });
  it("audit rows can only be written as myself", async () => {
    await as(mid, sql`insert into audit_logs (actor_id, action, entity) values (${mid.id}, 'x', 'y')`);
    await denied(mid, sql`insert into audit_logs (actor_id, action, entity) values (${other.id}, 'x', 'y')`);
  });
});

describe("customers", () => {
  it("see only their own booking, instalments, payments and unit", async () => {
    expect((await as(custMid, sql`select id from bookings`)).map((r) => r.id)).toEqual([bMid]);
    expect((await as(custOther, sql`select id from bookings`)).map((r) => r.id)).toEqual([bOther]);
    expect((await as(custMid, sql`select booking_id from payments`)).every((r) => r.booking_id === bMid)).toBe(true);
    expect((await as(custMid, sql`select booking_id from installments`)).every((r) => r.booking_id === bMid)).toBe(true);
    expect(await as(custMid, sql`select * from units`)).toHaveLength(1);
    expect((await as(custMid, sql`select name from customers`)).map((r) => r.name)).toEqual(["Cust Mid"]);
  });
  it("see nothing of leads, commission, other customers, and cannot write", async () => {
    expect(await as(custMid, sql`select * from leads`)).toHaveLength(0);
    expect(await as(custMid, sql`select * from commission_entries`)).toHaveLength(0);
    await expect(as(custMid, sql`insert into customers (name, phone, source) values ('x','9444444444','direct')`)).rejects.toThrow();
    await expect(as(custMid, sql`update bookings set total_price = 1`)).rejects.toThrow();
    await expect(as(custMid, sql`select * from commission_rules`)).rejects.toThrow();
  });
  it("a missing/forged context sees nothing at all", async () => {
    const rows = await runAs({ id: "00000000-0000-0000-0000-000000000000", role: "associate" }, async () => ((await (await getDb()).execute(sql`select count(*)::int n from customers`)) as unknown as { rows: Rows }).rows[0].n);
    expect(rows).toBe(0);
  });
});

describe("the application's data layer works end-to-end under RLS", () => {
  it("every associate portal function runs on the restricted connection and returns correct data", async () => {
    const h = await portal.homeStats(mid);
    expect(h.customers).toBe(1); expect(h.deals).toBe(1);
    expect((await portal.myLeads(mid)).map((l) => l.name)).toEqual(["Mid lead"]);
    expect((await portal.inventoryFor(mid)).length).toBeGreaterThan(0);
    expect((await portal.myProfile(mid)).hasBank).toBe(true);
    expect((await portal.myCommission(mid)).led.length).toBeGreaterThan(0);
    expect((await q.listCustomers(mid, {})).rows.map((r) => r.name)).toEqual(["Cust Mid"]);
    expect((await q.getCustomer(mid, cOtherId))).toBeNull();
    expect((await q.listBookings(mid, {})).rows).toHaveLength(1);
    expect((await q.listPayments(mid, {})).rows.length).toBeGreaterThan(0);
    await q.listOverdue(mid);
    await expect(sales.getBookingDetail(mid, bOther)).rejects.toThrow(/not found/i);
    expect((await sales.getBookingDetail(mid, bMid)).booking.id).toBe(bMid);
  });
  it("associate writes work: add lead, move it, log activity, add customer", async () => {
    const l = await portal.addLead(mid, { name: "New lead", phone: "9555555555" });
    await portal.setLeadStatus(mid, l.id, "contacted");
    await portal.logLeadActivity(mid, l.id, { kind: "call", outcome: "ok" });
    const c = await portal.addMyCustomer(mid, { name: "New cust", phone: "9666666666" });
    expect(c.associateId).toBe(mid.id);
    await expect(portal.setLeadStatus(mid, leadOther, "lost")).rejects.toThrow(/not found/i);
  });
  it("the override ledger entry is visible to the upline without exposing the customer", async () => {
    const l = (await portal.myCommission(top)).led;
    expect(l.length).toBeGreaterThan(0);
    expect(l.every((r) => r.customer === null)).toBe(true);
    expect(l[0].bookingNo).toBeTruthy();
  });
  it("customer portal functions work under RLS", async () => {
    const h = await cp.customerHome(custMid);
    expect(h.bookings.map((b) => b.id)).toEqual([bMid]);
    expect((await cp.customerBooking(custMid, bMid)).installments.length).toBeGreaterThan(0);
    await expect(cp.customerBooking(custMid, bOther)).rejects.toThrow(/not found/i);
    expect((await cp.customerPayments(custMid)).length).toBeGreaterThan(0);
  });
  it("an error inside a scope rolls the whole scoped transaction back", async () => {
    await expect(runAs(mid, async () => { await portal.addLead(mid, { name: "ghost", phone: "9777777777" }); throw new Error("boom"); })).rejects.toThrow("boom");
    expect((await portal.myLeads(mid)).some((l) => l.name === "ghost")).toBe(false);
  });
});
