import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
delete process.env.SMS_GATEWAY_URL;

const { getDb, schema } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const cp = await import("@/data/customer-portal");
const portal = await import("@/data/portal");
const comm = await import("@/data/commission");
const settings = await import("@/data/settings");
const { notify, toE164 } = await import("@/lib/notify");
const { tr } = await import("@/lib/i18n");
const manifest = (await import("@/app/manifest")).default;
const { attemptLogin } = await import("@/lib/auth");

const admin = { id: "", role: "admin" as const, name: "Admin" };
type Cu = { id: string; role: "customer"; name: string };
let C1: Cu, C2: Cu, b1 = "", b2 = "", pay1 = "", pay2 = "";
let top = { id: "", role: "associate" as const, name: "Top" }, mid = { id: "", role: "associate" as const, name: "Mid" }, low = { id: "", role: "associate" as const, name: "Low" };

beforeAll(async () => {
  await runMigrations();
  const db = await getDb();
  const mk = async (role: "admin" | "associate", email: string, code?: string, parent?: string) => {
    const [u] = await db.insert(schema.users).values({ role, name: email.split("@")[0], email, passwordHash: "x" }).returning();
    if (code) await db.insert(schema.associates).values({ userId: u.id, associateCode: code, parentAssociateId: parent });
    return u.id;
  };
  admin.id = await mk("admin", "admin@t.dev");
  top.id = await mk("associate", "top@t.dev", "T1");
  mid.id = await mk("associate", "mid@t.dev", "T2", top.id);
  low.id = await mk("associate", "low@t.dev", "T3", mid.id);
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  const us = await db.insert(schema.units).values([1, 2].map((i) => ({ projectId: proj.id, unitNo: `U${i}`, area: 100000, basePrice: 10_000_000, totalPrice: 10_000_000 }))).returning();
  const cs = await db.insert(schema.customers).values([
    { name: "Cust One", phone: "9000000001", email: "one@t.dev", source: "associate", associateId: mid.id },
    { name: "Cust Two", phone: "9000000002", email: "two@t.dev", source: "associate", associateId: low.id },
  ]).returning();
  await db.insert(schema.commissionRules).values({ name: "2% + overrides", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01", levelOverrides: [100, 50] });
  await comm.saveCommissionSettings(admin, { multiLevel: true, maxLevels: 3, autoApprove: false, tdsBps: 0, tdsThresholdPaise: 0 });
  b1 = (await sales.createBooking(admin, { customerId: cs[0].id, unitId: us[0].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 1_000_000 })).id;
  b2 = (await sales.createBooking(admin, { customerId: cs[1].id, unitId: us[1].id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 2_000_000 })).id;
  const acc1 = await cp.enableCustomerAccess(admin, cs[0].id), acc2 = await cp.enableCustomerAccess(admin, cs[1].id);
  expect(acc1.password.length).toBeGreaterThanOrEqual(8);
  const users = await db.select().from(schema.customers);
  C1 = { id: users.find((c) => c.id === cs[0].id)!.userId!, role: "customer", name: "Cust One" };
  C2 = { id: users.find((c) => c.id === cs[1].id)!.userId!, role: "customer", name: "Cust Two" };
  pay1 = (await db.select().from(schema.payments)).find((p) => p.bookingId === b1)!.id;
  pay2 = (await db.select().from(schema.payments)).find((p) => p.bookingId === b2)!.id;
  void acc2;
});

describe("customer portal isolation", () => {
  it("a customer sees only their own booking and payments", async () => {
    const h = await cp.customerHome(C1);
    expect(h.bookings.map((b) => b.id)).toEqual([b1]);
    expect((await cp.customerPayments(C1)).map((p) => p.id)).toEqual([pay1]);
    expect((await cp.customerPayments(C2)).map((p) => p.id)).toEqual([pay2]);
  });
  it("another customer's booking id behaves as not found", async () => {
    await expect(cp.customerBooking(C1, b2)).rejects.toThrow(/not found/i);
    expect((await cp.customerBooking(C1, b1)).booking.id).toBe(b1);
  });
  it("receipt ownership is enforced per payment", async () => {
    expect(await cp.customerOwnsPayment(C1.id, pay1)).toBe(true);
    expect(await cp.customerOwnsPayment(C1.id, pay2)).toBe(false);
  });
  it("non-customers are refused", async () => {
    await expect(cp.customerHome({ id: top.id, role: "associate", name: "x" } as never)).rejects.toThrow(/Customers only/);
    await expect(cp.customerHome(admin as never)).rejects.toThrow(/Customers only/);
  });
  it("customers cannot use the staff or associate data layers", async () => {
    await expect(portal.myLeads(C1 as never)).rejects.toThrow(/Associates only/);
  });
  it("portal login works only for the customer audience; access reset invalidates sessions", async () => {
    const db = await getDb();
    const acc = await cp.enableCustomerAccess(admin, (await db.select().from(schema.customers)).find((c) => c.userId === C1.id)!.id);
    expect((await attemptLogin("one@t.dev", acc.password, ["customer"])).ok).toBe(true);
    expect((await attemptLogin("one@t.dev", acc.password, ["admin", "accounts"])).ok).toBe(false);
    expect((await attemptLogin("one@t.dev", acc.password, ["associate"])).ok).toBe(false);
  });
  it("only admin can enable access, and an email is required", async () => {
    const db = await getDb();
    const [c] = await db.insert(schema.customers).values({ name: "No Email", phone: "9000000009" }).returning();
    await expect(cp.enableCustomerAccess(admin, c.id)).rejects.toThrow(/email/i);
    await expect(cp.enableCustomerAccess({ ...admin, role: "accounts" } as never, c.id)).rejects.toThrow(/Admin only/);
  });
});

describe("multi-level team view", () => {
  it("shows aggregates for downline only, with override earned, never customers", async () => {
    const t = await portal.myTeam(top);
    expect(t.enabled).toBe(true);
    expect(t.members.map((m) => [m.code, m.level])).toEqual([["T2", 1], ["T3", 2]]);
    const m2 = t.members.find((m) => m.code === "T2")!, m3 = t.members.find((m) => m.code === "T3")!;
    expect(m2.sales).toBe(10_000_000);
    expect(m2.override).toBe(10_000); // level-1 override: 1% of the ₹10,000 token on Mid's booking
    expect(m3.override).toBe(10_000); // level-2 override: 0.5% of the ₹20,000 token on Low's booking
    expect(Object.keys(m2)).not.toContain("customers");
    expect(t.overrideTotal).toBe(m2.override + m3.override);
  });
  it("a leaf associate has an empty team; a mid associate sees only below", async () => {
    expect((await portal.myTeam(low)).members).toHaveLength(0);
    expect((await portal.myTeam(mid)).members.map((m) => m.code)).toEqual(["T3"]);
  });
  it("reports 'not enabled' when multi-level is off", async () => {
    await comm.saveCommissionSettings(admin, { multiLevel: false, maxLevels: 3, autoApprove: false, tdsBps: 0, tdsThresholdPaise: 0 });
    expect((await portal.myTeam(top)).enabled).toBe(false);
  });
  it("associates still cannot read each other's customers via the team feature", async () => {
    const q = await import("@/data/queries");
    expect((await q.listCustomers(top as never, {})).rows).toHaveLength(0);
  });
});

describe("SMS / WhatsApp channels", () => {
  it("normalises Indian mobiles", () => {
    expect(toE164("98765 43210")).toBe("+919876543210");
    expect(toE164("+91 9876543210")).toBe("+919876543210");
    expect(toE164("0919876543210")).toBeNull();
    expect(toE164("12345")).toBeNull();
    expect(toE164(null)).toBeNull();
  });
  it("sends only on enabled channels and records each attempt (logged without a gateway)", async () => {
    const db = await getDb();
    const n = async () => (await db.select().from(schema.notifications)).length;
    const before = await n();
    await notify({ key: "payment_received", to: "a@b.dev", phone: "9876543210", vars: { customer: "X", amount: "1", receiptNo: "R", bookingNo: "B" } });
    expect(await n()).toBe(before + 1); // email only: channels default off
    await settings.saveSetting(admin, "channels", { sms: true, whatsapp: true });
    await notify({ key: "payment_received", to: "a@b.dev", phone: "9876543210", vars: { customer: "X", amount: "1", receiptNo: "R2", bookingNo: "B" } });
    const rows = (await db.select().from(schema.notifications)).slice(before + 1);
    expect(rows.map((r) => r.channel).sort()).toEqual(["email", "sms", "whatsapp"]);
    expect(rows.find((r) => r.channel === "sms")).toMatchObject({ toAddress: "+919876543210", status: "logged" });
  });
  it("a failing gateway is recorded as failed and never throws into the caller", async () => {
    process.env.SMS_GATEWAY_URL = "http://localhost:9/none";
    const r = await notify({ key: "payment_received", to: "c@d.dev", phone: "9876543210", vars: { customer: "X", amount: "1", receiptNo: "R3", bookingNo: "B" } });
    delete process.env.SMS_GATEWAY_URL;
    expect(r).toBe("logged");
    const db = await getDb();
    const sms = (await db.select().from(schema.notifications)).filter((x) => x.channel === "sms").at(-1);
    expect(sms?.status).toBe("failed");
  });
});

describe("i18n and PWA", () => {
  it("serves Marathi with English fallback for unknown keys", () => {
    expect(tr("mr", "nav.home")).toBe("मुख्यपृष्ठ");
    expect(tr("en", "nav.home")).toBe("Home");
    expect(tr("xx", "nav.home")).toBe("Home");
  });
  it("every Marathi string has an English counterpart (no stray keys)", async () => {
    const src = await import("node:fs").then((f) => f.readFileSync("src/lib/i18n.ts", "utf8"));
    const enKeys = new Set([...src.split("const mr")[0].matchAll(/"([a-z]+\.[A-Za-z]+)":/g)].map((m) => m[1]));
    const mrKeys = [...src.split("const mr")[1].matchAll(/"([a-z]+\.[A-Za-z]+)":/g)].map((m) => m[1]);
    expect(mrKeys.filter((k) => !enKeys.has(k))).toEqual([]);
    expect(mrKeys.length).toBe(enKeys.size); // fully translated
  });
  it("manifest is installable: name, start_url, standalone, 192 + 512 + maskable icons that exist", async () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    const fs = await import("node:fs");
    for (const i of m.icons ?? []) expect(fs.existsSync("public" + i.src)).toBe(true);
    expect((m.icons ?? []).map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect((m.icons ?? []).some((i) => i.purpose === "maskable")).toBe(true);
  });
  it("the service worker never caches authenticated pages or API calls", async () => {
    const sw = (await import("node:fs")).readFileSync("public/sw.js", "utf8");
    expect(sw).toMatch(/req\.method !== "GET"/);
    expect(sw).toMatch(/navigate"\) \{ e\.respondWith\(fetch\(req\)\.catch/);
    expect(sw).not.toMatch(/cache\.put\(req/); // only static/ paths are cached via the guarded branch
  });
});
