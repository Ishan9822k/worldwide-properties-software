import { beforeAll, describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
delete process.env.SMTP_URL;

const { getDb, schema } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const sales = await import("@/data/sales");
const crm = await import("@/data/crm");
const reports = await import("@/data/reports");
const settings = await import("@/data/settings");
const portal = await import("@/data/portal");
const comm = await import("@/data/commission");
const { notify } = await import("@/lib/notify");
const { render, DEFAULT_TEMPLATES } = await import("@/lib/templates");
const { reportXlsx, reportPdf } = await import("@/lib/report-export");

const admin = { id: "", role: "admin" as const, name: "Admin" };
let A1 = { id: "", role: "associate" as const, name: "A1" };
let bookingId = "";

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
  const [proj] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
  const [unit] = await db.insert(schema.units).values({ projectId: proj.id, unitNo: "U1", area: 100000, basePrice: 10_000_000, totalPrice: 10_000_000 }).returning();
  const [c] = await db.insert(schema.customers).values({ name: "Cust", phone: "9000000001", email: "cust@t.dev", source: "associate", associateId: A1.id }).returning();
  await db.insert(schema.commissionRules).values({ name: "2%", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01" });
  bookingId = (await sales.createBooking(admin, { customerId: c.id, unitId: unit.id, bookingDate: "2026-06-01", discount: 0, tokenAmount: 1_000_000 })).id;
});

describe("templates", () => {
  it("substitutes variables and renders unknown ones empty (no code evaluation)", () => {
    const r = render({ subject: "Hi {{name}}", body: "{{x}}|{{ name }}|{{constructor}}" }, { name: "Ravi" });
    expect(r.subject).toBe("Hi Ravi");
    expect(r.body).toBe("|Ravi|");
    expect(DEFAULT_TEMPLATES.payment_received.body).toContain("{{receiptNo}}");
  });
});

describe("notifications", () => {
  it("records a 'logged' email when no SMTP is configured, and uses admin overrides", async () => {
    const db = await getDb();
    await settings.saveSetting(admin, "templates", { payment_received: { subject: "Thanks {{customer}} — {{receiptNo}}", body: "Paid {{amount}}" } });
    expect(await notify({ key: "payment_received", to: "x@y.dev", vars: { customer: "Ravi", amount: "₹1", receiptNo: "R1", bookingNo: "B1" } })).toBe("logged");
    const rows = await db.select().from(schema.notifications);
    expect(rows.at(-1)?.title).toBe("Thanks Ravi — R1");
    expect(rows.at(-1)?.status).toBe("logged");
  });
  it("skips when there is no address, and de-duplicates reminders", async () => {
    expect(await notify({ key: "overdue_reminder", to: null, vars: {} })).toBe("skipped");
    const a = await notify({ key: "follow_up_reminder", to: "d@t.dev", vars: { count: 1 }, dedupeHours: 20 });
    const b = await notify({ key: "follow_up_reminder", to: "d@t.dev", vars: { count: 1 }, dedupeHours: 20 });
    expect([a, b]).toEqual(["logged", "skipped"]);
  });
  it("a recorded payment emails the customer after commit and never breaks the payment", async () => {
    const db = await getDb();
    const before = (await db.select().from(schema.notifications)).length;
    const p = await sales.recordPayment(admin, { bookingId, amount: 500_000, paidOn: "2026-06-10", mode: "upi", idempotencyKey: "k-1" });
    const after = await db.select().from(schema.notifications);
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)?.toAddress).toBe("cust@t.dev");
    await sales.recordPayment(admin, { bookingId, amount: 500_000, paidOn: "2026-06-10", mode: "upi", idempotencyKey: "k-1" }); // replay
    expect((await db.select().from(schema.notifications)).length).toBe(before + 1);
    expect(p.amount).toBe(500_000);
  });
});

describe("settings", () => {
  it("numbering prefix is configurable and the sequence continues", async () => {
    await settings.saveSetting(admin, "numbering", { receipt: "REC", booking: "BK", voucher: "PAY" });
    const p = await sales.recordPayment(admin, { bookingId, amount: 100_000, paidOn: "2026-06-11", mode: "cash" });
    expect(p.receiptNo).toMatch(/^REC\/2026-27\/\d{6}$/);
  });
  it("saving a setting writes an audit entry", async () => {
    const db = await getDb();
    expect((await db.select().from(schema.auditLogs)).some((a) => a.action === "settings.numbering")).toBe(true);
  });
});

describe("CRM", () => {
  let leadId = "";
  it("staff create, assign, move and convert a lead (idempotently, no duplicate customer)", async () => {
    const l = await crm.createLeadStaff(admin, { name: "Lead", phone: "9555555555", associateId: null });
    leadId = l.id;
    await crm.assignLead(admin, leadId, A1.id);
    expect((await portal.myLeads(A1)).map((x) => x.id)).toContain(leadId); // the associate now sees it
    await crm.moveLead(admin, leadId, "negotiation");
    const r1 = await crm.convertLead(admin, leadId);
    const r2 = await crm.convertLead(admin, leadId);
    expect(r1.created).toBe(true);
    expect(r2).toEqual({ customerId: r1.customerId, created: false });
    const db = await getDb();
    const custs = (await db.select().from(schema.customers)).filter((c) => c.phone === "9555555555");
    expect(custs).toHaveLength(1);
    expect(custs[0].associateId).toBe(A1.id); // attribution carried over
    await expect(crm.moveLead(admin, leadId, "new")).rejects.toThrow(/can't be moved back/);
  });
  it("funnel reflects conversion; non-staff are refused", async () => {
    const f = await crm.funnel(admin);
    expect(f.by.booked).toBe(1);
    expect(f.conversionPct).toBeGreaterThan(0);
    await expect(crm.listAllLeads(A1)).rejects.toThrow(/Staff only/);
    await expect(crm.moveLead(A1, leadId, "lost")).rejects.toThrow(/Staff only/);
  });
});

describe("reports", () => {
  const range = { from: "2026-01-01", to: "2026-12-31" };
  it("sales by project reconciles with bookings and payments", async () => {
    const r = await reports.buildReport(admin, "sales_by_project", range);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ project: "P", bookings: 1, value: 10_000_000 });
    expect(r.rows[0].collected).toBe(1_600_000); // 10L token + 5L + 1L
    expect(r.totals?.outstanding).toBe(10_000_000 - 1_600_000);
  });
  it("collections exclude reversed payments", async () => {
    const db = await getDb();
    const pays = await db.select().from(schema.payments);
    const before = (await reports.buildReport(admin, "collections", range)).totals!.amount;
    await sales.reversePayment(admin, pays.at(-1)!.id, "test");
    const after = (await reports.buildReport(admin, "collections", range)).totals!.amount;
    expect(after).toBe(before - pays.at(-1)!.amount);
  });
  it("every report runs, and exports valid Excel and PDF", async () => {
    for (const k of Object.keys(reports.REPORTS) as (keyof typeof reports.REPORTS)[]) {
      const r = await reports.buildReport(admin, k, range);
      expect(r.columns.length).toBeGreaterThan(0);
    }
    const r = await reports.buildReport(admin, "sales_by_associate", range);
    expect((await reportXlsx(r, range)).subarray(0, 2).toString()).toBe("PK");
    expect((await reportPdf(r, range, "Co")).subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("associates cannot run reports", async () => {
    await expect(reports.buildReport(A1 as never, "sales_by_project", range)).rejects.toThrow(/Staff only/);
  });
  it("commission summary matches balances", async () => {
    const db = await getDb();
    const r = await reports.buildReport(admin, "commission_summary", range);
    const bal = await comm.balances(db, A1.id);
    expect(r.rows[0].earned).toBe(bal.earned);
  });
});

describe("daily reminders job", () => {
  it("rejects without the secret, and sends each digest once when authorised", async () => {
    process.env.CRON_SECRET = "s3cret-for-tests";
    const { POST } = await import("@/app/api/cron/reminders/route");
    expect((await POST(new Request("http://x/api", { method: "POST" }))).status).toBe(401);
    expect((await POST(new Request("http://x/api", { method: "POST", headers: { authorization: "Bearer nope" } }))).status).toBe(401);
    const db = await getDb();
    await db.insert(schema.leads).values({ name: "Due lead", phone: "9666666666", associateId: A1.id, status: "contacted", nextFollowUp: new Date(Date.now() - 3600_000) });
    const ok = new Request("http://x/api", { method: "POST", headers: { authorization: "Bearer s3cret-for-tests" } });
    const r1 = await (await POST(ok)).json();
    expect(r1.followUpDigests).toBe(1);
    expect(r1.overdueReminders).toBeGreaterThanOrEqual(0);
    const r2 = await (await POST(new Request("http://x/api", { method: "POST", headers: { authorization: "Bearer s3cret-for-tests" } }))).json();
    expect(r2).toEqual({ overdueReminders: 0, followUpDigests: 0 }); // de-duplicated on re-run
    delete process.env.CRON_SECRET;
  });
});
