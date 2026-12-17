import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { scoped } from "@/db/rls";
import { getDb, schema } from "@/db";
import { audit, DomainError, type Actor } from "./common";
import { balances } from "./commission";

/** Every function here is for the signed-in associate ONLY: the id always comes from `actor`, never from arguments. */
function me(actor: Actor): string {
  if (actor.role !== "associate") throw new DomainError("Associates only", "forbidden");
  return actor.id;
}

async function homeStats_(actor: Actor) {
  const id = me(actor);
  const db = await getDb();
  const [s] = await db.select({ deals: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${schema.bookings.totalPrice}),0)` }).from(schema.bookings).where(and(eq(schema.bookings.associateId, id), sql`${schema.bookings.status} <> 'cancelled'`));
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.customers).where(and(eq(schema.customers.associateId, id), isNull(schema.customers.deletedAt)));
  const [f] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.leads).where(and(eq(schema.leads.associateId, id), isNull(schema.leads.deletedAt), sql`${schema.leads.status} not in ('booked','lost')`, lte(schema.leads.nextFollowUp, sql`now() + interval '1 day'`)));
  const [due] = await db.select({ n: sql<number>`count(*)::int`, amt: sql<number>`coalesce(sum(${schema.installments.amount} - ${schema.installments.paidAmount}),0)` }).from(schema.installments)
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.installments.bookingId))
    .where(and(eq(schema.bookings.associateId, id), eq(schema.bookings.status, "active"), sql`${schema.installments.status} in ('pending','partial')`, sql`${schema.installments.dueDate} < current_date`));
  return { deals: Number(s.deals), value: Number(s.value), customers: Number(c.n), followUps: Number(f.n), overdueCount: Number(due.n), overdueAmount: Number(due.amt), balance: await balances(db, id) };
}

async function myLeads_(actor: Actor) {
  const db = await getDb();
  return db.select().from(schema.leads).where(and(eq(schema.leads.associateId, me(actor)), isNull(schema.leads.deletedAt))).orderBy(asc(schema.leads.nextFollowUp), desc(schema.leads.createdAt));
}

async function addLead_(actor: Actor, v: { name: string; phone: string; interest?: string; source?: string; nextFollowUp?: Date | null; notes?: string }) {
  const db = await getDb();
  const [l] = await db.insert(schema.leads).values({ ...v, associateId: me(actor), status: "new" }).returning();
  await audit(db, actor, "lead.create", "lead", l.id, null, l);
  return l;
}

const STATUSES = ["new", "contacted", "site_visit", "negotiation", "lost"] as const; // 'booked' is set by the system on conversion
async function setLeadStatus_(actor: Actor, leadId: string, status: (typeof STATUSES)[number]) {
  if (!STATUSES.includes(status)) throw new DomainError("Invalid status");
  const db = await getDb();
  const res = await db.update(schema.leads).set({ status, updatedAt: new Date() }).where(and(eq(schema.leads.id, leadId), eq(schema.leads.associateId, me(actor)))).returning({ id: schema.leads.id });
  if (!res.length) throw new DomainError("Lead not found", "not_found"); // other people's leads look nonexistent
}

async function logLeadActivity_(actor: Actor, leadId: string, v: { kind: "call" | "visit" | "note" | "follow_up"; outcome?: string; nextFollowUp?: Date | null }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(schema.leads).where(and(eq(schema.leads.id, leadId), eq(schema.leads.associateId, me(actor))));
    if (!lead) throw new DomainError("Lead not found", "not_found");
    await tx.insert(schema.leadActivities).values({ leadId, kind: v.kind, outcome: v.outcome, createdBy: actor.id });
    if (v.nextFollowUp !== undefined) await tx.update(schema.leads).set({ nextFollowUp: v.nextFollowUp, updatedAt: new Date() }).where(eq(schema.leads.id, leadId));
  });
}

async function addMyCustomer_(actor: Actor, v: { name: string; phone: string; email?: string; address?: string; pan?: string; notes?: string }) {
  const db = await getDb();
  // source + owner are forced server-side: an associate can only ever create customers attributed to themselves.
  const [c] = await db.insert(schema.customers).values({ ...v, source: "associate", associateId: me(actor) }).returning();
  await audit(db, actor, "customer.create", "customer", c.id, null, c);
  return c;
}

async function inventoryFor_(actor: Actor) {
  me(actor);
  const db = await getDb();
  const r = await db.execute(sql`
    select u.id, u.unit_no, u.type, u.area, u.area_unit, u.facing, u.total_price, p.id project_id, p.name project, p.city, p.location
    from units u join projects p on p.id = u.project_id
    where u.deleted_at is null and p.deleted_at is null and p.status <> 'archived' and (u.status = 'available' or (u.status='hold' and u.hold_until < now()))
    order by p.name, u.unit_no`);
  return (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { id: string; unit_no: string; type: string; area: number; area_unit: string; facing: string | null; total_price: number; project_id: string; project: string; city: string | null; location: string | null }[];
}

async function myPayouts_(actor: Actor) {
  const db = await getDb();
  return db.select().from(schema.payouts).where(eq(schema.payouts.associateId, me(actor))).orderBy(desc(schema.payouts.createdAt));
}

async function myProfile_(actor: Actor) {
  const db = await getDb();
  const [row] = await db.select({ u: { name: schema.users.name, email: schema.users.email, phone: schema.users.phone, language: schema.users.language }, a: { associateCode: schema.associates.associateCode, pan: schema.associates.pan, aadhaarMasked: schema.associates.aadhaarMasked, address: schema.associates.address, joinedOn: schema.associates.joinedOn, hasBank: sql<boolean>`app_has_bank()` } }).from(schema.users).innerJoin(schema.associates, eq(schema.associates.userId, schema.users.id)).where(eq(schema.users.id, me(actor)));
  return { name: row.u.name, email: row.u.email, phone: row.u.phone, language: row.u.language, code: row.a.associateCode, pan: row.a.pan, aadhaarMasked: row.a.aadhaarMasked, address: row.a.address, joinedOn: row.a.joinedOn, hasBank: !!row.a.hasBank };
}

/** The signed-in associate's downline (only when multi-level is enabled): aggregate totals per member — NEVER their customers, leads or payments. */
export async function myTeam(actor: Actor) {
  const id = me(actor);
  const db = await getDb();
  const { getCommissionSettings } = await import("./commission");
  const s = await getCommissionSettings(db);
  if (!s.multiLevel) return { enabled: false as const, members: [], overrideTotal: 0 };
  const r = await db.execute(sql`
    with recursive t as (
      select a.user_id, 1 depth, array[a.user_id] path from associates a where a.parent_associate_id = ${id}
      union all
      select a.user_id, t.depth + 1, t.path || a.user_id from associates a join t on a.parent_associate_id = t.user_id where t.depth < ${s.maxLevels} and not a.user_id = any(t.path))
    select t.user_id mid, u.name, a.associate_code code, t.depth,
      (select count(*) from bookings b where b.associate_id = t.user_id and b.status <> 'cancelled')::int deals,
      (select coalesce(sum(b.total_price),0) from bookings b where b.associate_id = t.user_id and b.status <> 'cancelled') sales,
      (select coalesce(sum(e.amount),0) from commission_entries e join bookings b on b.id = e.booking_id where e.associate_id = ${id} and e.level > 0 and e.status <> 'reversed' and b.associate_id = t.user_id) override
    from t join users u on u.id = t.user_id join associates a on a.user_id = t.user_id order by t.depth, a.associate_code`);
  const rows = (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { mid: string; name: string; code: string; depth: number; deals: number; sales: string; override: string }[];
  const members = rows.map((x) => ({ id: x.mid, name: x.name, code: x.code, level: Number(x.depth), deals: Number(x.deals), sales: Number(x.sales), override: Number(x.override) }));
  return { enabled: true as const, members, overrideTotal: members.reduce((a, m) => a + m.override, 0) };
}

/* Every function below runs under Postgres RLS for associate/customer actors (see src/db/rls.ts). */
export const homeStats = scoped(homeStats_);
export const myLeads = scoped(myLeads_);
export const addLead = scoped(addLead_);
export const setLeadStatus = scoped(setLeadStatus_);
export const logLeadActivity = scoped(logLeadActivity_);
export const addMyCustomer = scoped(addMyCustomer_);
export const inventoryFor = scoped(inventoryFor_);
export const myPayouts = scoped(myPayouts_);
export const myProfile = scoped(myProfile_);

/** Everything the associate's commission screen needs, in one RLS-scoped transaction. */
async function myCommission_(actor: Actor) {
  me(actor);
  const db = await getDb();
  const { ledger } = await import("./commission");
  const [bal, led, pays] = await Promise.all([balances(db, actor.id), ledger(db, actor.id), db.select().from(schema.payouts).where(eq(schema.payouts.associateId, actor.id)).orderBy(desc(schema.payouts.createdAt))]);
  return { bal, led, pays };
}
export const myCommission = scoped(myCommission_);
