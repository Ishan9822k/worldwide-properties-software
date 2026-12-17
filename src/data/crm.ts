import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit, DomainError, type Actor } from "./common";

export const LEAD_STATUSES = ["new", "contacted", "site_visit", "negotiation", "booked", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

function staff(actor: Actor) {
  if (actor.role !== "admin" && actor.role !== "accounts") throw new DomainError("Staff only", "forbidden");
}

/** Staff view of every lead, with owner + last activity. */
export async function listAllLeads(actor: Actor, f: { associateId?: string; q?: string } = {}) {
  staff(actor);
  const db = await getDb();
  const conds = [isNull(schema.leads.deletedAt)];
  if (f.associateId) conds.push(f.associateId === "none" ? isNull(schema.leads.associateId) : eq(schema.leads.associateId, f.associateId));
  if (f.q) conds.push(sql`(${schema.leads.name} ilike ${"%" + f.q + "%"} or ${schema.leads.phone} like ${"%" + f.q + "%"})`);
  return db.select({
    id: schema.leads.id, name: schema.leads.name, phone: schema.leads.phone, interest: schema.leads.interest, source: schema.leads.source,
    status: schema.leads.status, nextFollowUp: schema.leads.nextFollowUp, associateId: schema.leads.associateId, createdAt: schema.leads.createdAt,
    associateName: schema.users.name, convertedCustomerId: schema.leads.convertedCustomerId,
  }).from(schema.leads).leftJoin(schema.users, eq(schema.users.id, schema.leads.associateId)).where(and(...conds)).orderBy(asc(schema.leads.nextFollowUp), desc(schema.leads.createdAt));
}

export async function createLeadStaff(actor: Actor, v: { name: string; phone: string; interest?: string; source?: string; associateId?: string | null; nextFollowUp?: Date | null }) {
  staff(actor);
  const db = await getDb();
  const [l] = await db.insert(schema.leads).values({ ...v, associateId: v.associateId || null, status: "new" }).returning();
  await audit(db, actor, "lead.create", "lead", l.id, null, l);
  return l;
}

export async function moveLead(actor: Actor, leadId: string, status: LeadStatus) {
  staff(actor);
  if (!LEAD_STATUSES.includes(status)) throw new DomainError("Invalid status");
  const db = await getDb();
  const [before] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId));
  if (!before || before.deletedAt) throw new DomainError("Lead not found", "not_found");
  if (before.status === "booked" && status !== "booked") throw new DomainError("A converted lead can't be moved back.");
  await db.update(schema.leads).set({ status, updatedAt: new Date() }).where(eq(schema.leads.id, leadId));
  await audit(db, actor, "lead.status", "lead", leadId, { status: before.status }, { status });
}

export async function assignLead(actor: Actor, leadId: string, associateId: string | null) {
  staff(actor);
  const db = await getDb();
  if (associateId) {
    const [a] = await db.select({ id: schema.associates.userId }).from(schema.associates).where(eq(schema.associates.userId, associateId));
    if (!a) throw new DomainError("Associate not found", "not_found");
  }
  const [before] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId));
  if (!before) throw new DomainError("Lead not found", "not_found");
  await db.update(schema.leads).set({ associateId, updatedAt: new Date() }).where(eq(schema.leads.id, leadId));
  await audit(db, actor, "lead.assign", "lead", leadId, { associateId: before.associateId }, { associateId });
}

/** Creates a customer from a lead (carrying the associate attribution) and marks the lead booked. Idempotent. */
export async function convertLead(actor: Actor, leadId: string) {
  staff(actor);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(schema.leads).where(eq(schema.leads.id, leadId)).for("update");
    if (!l) throw new DomainError("Lead not found", "not_found");
    if (l.convertedCustomerId) return { customerId: l.convertedCustomerId, created: false };
    const [existing] = await tx.select().from(schema.customers).where(and(eq(schema.customers.phone, l.phone), isNull(schema.customers.deletedAt)));
    const customerId = existing?.id ?? (await tx.insert(schema.customers).values({ name: l.name, phone: l.phone, source: l.associateId ? "associate" : "direct", associateId: l.associateId }).returning())[0].id;
    await tx.update(schema.leads).set({ status: "booked", convertedCustomerId: customerId, updatedAt: new Date() }).where(eq(schema.leads.id, leadId));
    await audit(tx, actor, "lead.convert", "lead", leadId, { status: l.status }, { status: "booked", customerId });
    return { customerId, created: !existing };
  });
}

export async function leadTimeline(actor: Actor, leadId: string) {
  staff(actor);
  const db = await getDb();
  return db.select({ id: schema.leadActivities.id, kind: schema.leadActivities.kind, outcome: schema.leadActivities.outcome, at: schema.leadActivities.createdAt, by: schema.users.name })
    .from(schema.leadActivities).leftJoin(schema.users, eq(schema.users.id, schema.leadActivities.createdBy)).where(eq(schema.leadActivities.leadId, leadId)).orderBy(desc(schema.leadActivities.createdAt));
}

/** Funnel + conversion for the CRM header and reports. */
export async function funnel(actor: Actor) {
  staff(actor);
  const db = await getDb();
  const rows = await db.select({ status: schema.leads.status, n: sql<number>`count(*)::int` }).from(schema.leads).where(isNull(schema.leads.deletedAt)).groupBy(schema.leads.status);
  const by = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Record<LeadStatus, number>;
  const total = rows.reduce((a, r) => a + Number(r.n), 0);
  return { by, total, conversionPct: total ? Math.round(((by.booked ?? 0) / total) * 1000) / 10 : 0 };
}
