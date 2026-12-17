import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { onPayoutPaid } from "@/lib/notify-events";
import { getSetting } from "./settings";
import { getDb, schema, type Executor } from "@/db";
import { commissionForEvent, computeTds, selectRule, type Rule, type SlabContext } from "@/lib/commission";
import { formatINR } from "@/lib/money";
import { addDays } from "@/lib/format";
import { audit, DomainError, financialYear, nextNumber, type Actor } from "./common";

/* ───── Settings ───── */

export type CommissionSettings = {
  multiLevel: boolean; // default OFF
  maxLevels: number;
  autoApprove: boolean; // true → new entries are immediately payable
  tdsBps: number; // configuration, NOT hard-coded tax law — confirm with a CA
  tdsThresholdPaise: number;
};
export const DEFAULT_SETTINGS: CommissionSettings = { multiLevel: false, maxLevels: 3, autoApprove: false, tdsBps: 0, tdsThresholdPaise: 0 };

export async function getCommissionSettings(db: Executor): Promise<CommissionSettings> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "commission"));
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<CommissionSettings>) ?? {}) };
}

export async function saveCommissionSettings(actor: Actor, v: CommissionSettings) {
  if (v.maxLevels < 1 || v.maxLevels > 10) throw new DomainError("Levels must be between 1 and 10");
  if (v.tdsBps < 0 || v.tdsBps > 5000) throw new DomainError("TDS rate looks wrong");
  const db = await getDb();
  const before = await getCommissionSettings(db);
  await db.insert(schema.settings).values({ key: "commission", value: v }).onConflictDoUpdate({ target: schema.settings.key, set: { value: v, updatedAt: new Date() } });
  await audit(db, actor, "commission.settings", "settings", "commission", before, v);
}

/* ───── Rules ───── */

const toRule = (r: typeof schema.commissionRules.$inferSelect): Rule => ({
  id: r.id, name: r.name, scope: r.scope as Rule["scope"], scopeRef: r.scopeRef, calcType: r.calcType as Rule["calcType"], value: r.value,
  slabs: r.slabs, slabBasis: r.slabBasis as Rule["slabBasis"], slabMode: r.slabMode as Rule["slabMode"], trigger: r.trigger as Rule["trigger"],
  milestones: r.milestones, levelOverrides: r.levelOverrides, effectiveFrom: r.effectiveFrom, effectiveTo: r.effectiveTo, isActive: r.isActive,
});

export async function loadRules(db: Executor): Promise<Rule[]> {
  return (await db.select().from(schema.commissionRules)).map(toRule);
}

export async function saveRule(actor: Actor, input: Omit<Rule, "id" | "isActive"> & { id?: string }) {
  if (input.calcType === "slab" && !input.slabs?.length) throw new DomainError("Add at least one slab tier");
  if (input.calcType !== "slab" && (input.value ?? 0) <= 0) throw new DomainError("Enter a value greater than zero");
  if (input.calcType === "percent" && (input.value ?? 0) > 5000) throw new DomainError("Percentage above 50% — please check");
  if (input.scope !== "global" && !input.scopeRef) throw new DomainError("Choose what this rule applies to");
  const db = await getDb();
  // Editing = retire the old version (effectiveTo = day before) and insert a new one, so history stays intact.
  return db.transaction(async (tx) => {
    if (input.id) {
      const [old] = await tx.select().from(schema.commissionRules).where(eq(schema.commissionRules.id, input.id));
      if (old) {
        await tx.update(schema.commissionRules).set({ effectiveTo: addDays(input.effectiveFrom, -1), isActive: old.isActive }).where(eq(schema.commissionRules.id, old.id));
        await audit(tx, actor, "commission.rule.retire", "commission_rule", old.id, old, { effectiveTo: addDays(input.effectiveFrom, -1) });
      }
    }
    const { id: _ignore, ...rest } = input;
    const [r] = await tx.insert(schema.commissionRules).values({ ...rest, value: rest.value ?? null, scopeRef: rest.scopeRef ?? null, slabs: rest.slabs ?? null, milestones: rest.milestones ?? null, levelOverrides: rest.levelOverrides ?? null, isActive: true }).returning();
    await audit(tx, actor, "commission.rule.create", "commission_rule", r.id, null, r);
    return r;
  });
}

export async function setRuleActive(actor: Actor, ruleId: string, active: boolean) {
  const db = await getDb();
  await db.update(schema.commissionRules).set({ isActive: active }).where(eq(schema.commissionRules.id, ruleId));
  await audit(db, actor, active ? "commission.rule.enable" : "commission.rule.disable", "commission_rule", ruleId, null, { active });
}

/* ───── Accrual ───── */

async function uplineOf(db: Executor, associateId: string, levels: number): Promise<string[]> {
  const out: string[] = [];
  let cur = associateId;
  const seen = new Set([cur]);
  while (out.length < levels) {
    const [a] = await db.select({ parent: schema.associates.parentAssociateId }).from(schema.associates).where(eq(schema.associates.userId, cur));
    if (!a?.parent || seen.has(a.parent)) break; // stop on missing parent or a cycle
    out.push(a.parent); seen.add(a.parent); cur = a.parent;
  }
  return out;
}

function fyStart(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  return `${m >= 4 ? y : y - 1}-04-01`;
}

/** Slab context = this associate's earlier, non-cancelled bookings in the same financial year. */
export async function slabContextFor(db: Executor, associateId: string, bookingDate: string, createdAt: Date, excludeBookingId?: string): Promise<SlabContext> {
  const [r] = await db.select({ n: sql<number>`count(*)::int`, v: sql<number>`coalesce(sum(${schema.bookings.totalPrice}),0)` }).from(schema.bookings)
    .where(and(eq(schema.bookings.associateId, associateId), ne(schema.bookings.status, "cancelled"), sql`${schema.bookings.bookingDate} >= ${fyStart(bookingDate)}`,
      sql`${schema.bookings.createdAt} < ${createdAt}`, excludeBookingId ? ne(schema.bookings.id, excludeBookingId) : undefined));
  return { priorUnits: Number(r.n), priorValue: Number(r.v) };
}

type BookingRow = typeof schema.bookings.$inferSelect;

/**
 * Creates commission entries for a booking/payment event. MUST be called inside the caller's transaction so the
 * money event and its commission succeed or fail together.
 */
export async function accrue(tx: Executor, booking: BookingRow, event: { kind: "booking" } | { kind: "payment"; payment: typeof schema.payments.$inferSelect; paidBefore: number }, actor: Actor) {
  if (!booking.associateId) return []; // direct sale — no commission
  const [unit] = await tx.select().from(schema.units).where(eq(schema.units.id, booking.unitId));
  const rule = selectRule(await loadRules(tx), { projectId: unit.projectId, unitType: unit.type, associateId: booking.associateId, date: booking.bookingDate });
  if (!rule) return [];
  const settings = await getCommissionSettings(tx);
  const upline = settings.multiLevel ? await uplineOf(tx, booking.associateId, settings.maxLevels) : [];
  const slab = await slabContextFor(tx, booking.associateId, booking.bookingDate, booking.createdAt, booking.id);
  const ev = event.kind === "booking" ? ({ kind: "booking" } as const) : ({ kind: "payment", paidBefore: event.paidBefore, paidAfter: event.paidBefore + event.payment.amount } as const);
  const drafts = commissionForEvent({ rule, price: booking.totalPrice, areaX100: unit.area, slab, event: ev, seller: booking.associateId, upline, fmt: (p) => formatINR(p, { decimals: true }) });
  const status = settings.autoApprove ? "payable" : "earned";
  const created = [];
  for (const d of drafts) {
    const [e] = await tx.insert(schema.commissionEntries).values({
      associateId: d.associateId, bookingId: booking.id, paymentId: event.kind === "payment" ? event.payment.id : null, level: d.level, ruleId: rule.id,
      ruleSnapshot: rule as never, baseAmount: d.baseAmount, amount: d.amount, status, earnedOn: event.kind === "payment" ? event.payment.paidOn : booking.bookingDate,
      explanation: d.explanation,
    }).returning();
    await audit(tx, actor, "commission.accrue", "commission_entry", e.id, null, e);
    created.push(e);
  }
  return created;
}

/** Reverses commission linked to a payment or a whole booking. Unpaid → cancels out; already paid → negative balance to recover. */
async function clawback(tx: Executor, actor: Actor, where: ReturnType<typeof and>, reason: string) {
  const originals = await tx.select().from(schema.commissionEntries).where(and(where, sql`${schema.commissionEntries.amount} > 0`, ne(schema.commissionEntries.status, "reversed")));
  for (const o of originals) {
    const [already] = await tx.select({ id: schema.commissionEntries.id }).from(schema.commissionEntries).where(eq(schema.commissionEntries.reversesEntryId, o.id));
    if (already) continue;
    const wasPaid = o.status === "paid";
    const [neg] = await tx.insert(schema.commissionEntries).values({
      associateId: o.associateId, bookingId: o.bookingId, paymentId: o.paymentId, level: o.level, ruleId: o.ruleId, ruleSnapshot: o.ruleSnapshot as never,
      reversesEntryId: o.id, baseAmount: -o.baseAmount, amount: -o.amount, status: wasPaid ? "payable" : "reversed", earnedOn: o.earnedOn,
      explanation: `Clawback: ${reason}${wasPaid ? " — already paid, will be netted against the next payout" : ""}`,
    }).returning();
    if (!wasPaid) await tx.update(schema.commissionEntries).set({ status: "reversed" }).where(eq(schema.commissionEntries.id, o.id));
    await audit(tx, actor, "commission.clawback", "commission_entry", neg.id, o, neg);
  }
}
export const clawbackForPayment = (tx: Executor, actor: Actor, paymentId: string, reason: string) => clawback(tx, actor, eq(schema.commissionEntries.paymentId, paymentId), reason);
export const clawbackForBooking = (tx: Executor, actor: Actor, bookingId: string, reason: string) => clawback(tx, actor, eq(schema.commissionEntries.bookingId, bookingId), reason);

/* ───── Approvals ───── */

export async function setEntriesStatus(actor: Actor, ids: string[], to: "payable" | "held" | "earned") {
  if (!ids.length) return 0;
  const from = to === "payable" ? ["earned", "held"] : to === "held" ? ["earned", "payable"] : ["held"];
  const db = await getDb();
  return db.transaction(async (tx) => {
    const rows = await tx.update(schema.commissionEntries).set({ status: to }).where(and(inArray(schema.commissionEntries.id, ids), inArray(schema.commissionEntries.status, from as never))).returning({ id: schema.commissionEntries.id });
    await audit(tx, actor, `commission.${to}`, "commission_entry", null, { ids }, { updated: rows.length, to });
    return rows.length;
  });
}

/* ───── Payouts ───── */

export type PayoutInput = { associateId: string; mode: (typeof schema.paymentModeEnum.enumValues)[number]; referenceNo?: string; paidOn: string };

/** Pays ALL payable entries of the associate (negative clawbacks are netted). Gross must be positive. */
export async function createPayout(actor: Actor, input: PayoutInput) {
  const db = await getDb();
  const payout = await db.transaction(async (tx) => {
    const entries = await tx.select().from(schema.commissionEntries).where(and(eq(schema.commissionEntries.associateId, input.associateId), eq(schema.commissionEntries.status, "payable"))).for("update");
    const gross = entries.reduce((a, e) => a + e.amount, 0);
    if (!entries.length || gross <= 0) throw new DomainError("Nothing payable for this associate (balance is zero or negative)", "conflict");
    const s = await getCommissionSettings(tx);
    const tds = computeTds(gross, s.tdsBps, s.tdsThresholdPaise);
    const voucherNo = await nextNumber(tx, `voucher-${financialYear()}`, `${(await getSetting(tx, "numbering")).voucher}/${financialYear()}/`, 5);
    const [p] = await tx.insert(schema.payouts).values({ associateId: input.associateId, grossAmount: gross, tdsAmount: tds, netAmount: gross - tds, paidOn: input.paidOn, mode: input.mode, referenceNo: input.referenceNo, voucherNo, status: "paid", createdBy: actor.id }).returning();
    await tx.insert(schema.payoutItems).values(entries.map((e) => ({ payoutId: p.id, commissionEntryId: e.id })));
    await tx.update(schema.commissionEntries).set({ status: "paid" }).where(inArray(schema.commissionEntries.id, entries.map((e) => e.id)));
    await audit(tx, actor, "payout.create", "payout", p.id, null, p);
    return p;
  });
  await onPayoutPaid(payout); // after commit; best-effort
  return payout;
}

/* ───── Reads (ledger / balances) ───── */

export type Balance = { earned: number; payable: number; paid: number; held: number; pendingTotal: number };

/** Balances for an associate: earned (awaiting approval), payable (approved), paid, held. Reversed entries excluded. */
export async function balances(db: Executor, associateId?: string): Promise<Balance> {
  const rows = await db.select({ status: schema.commissionEntries.status, s: sql<number>`coalesce(sum(${schema.commissionEntries.amount}),0)` }).from(schema.commissionEntries)
    .where(associateId ? eq(schema.commissionEntries.associateId, associateId) : undefined).groupBy(schema.commissionEntries.status);
  const m = Object.fromEntries(rows.map((r) => [r.status, Number(r.s)]));
  return { earned: m.earned ?? 0, payable: m.payable ?? 0, paid: m.paid ?? 0, held: m.held ?? 0, pendingTotal: (m.earned ?? 0) + (m.payable ?? 0) + (m.held ?? 0) };
}

/** Ledger with running balance (oldest → newest); reversed pairs are shown but net to zero. */
export async function ledger(db: Executor, associateId: string) {
  const rows = await db.select({
    id: schema.commissionEntries.id, at: schema.commissionEntries.createdAt, status: schema.commissionEntries.status, amount: schema.commissionEntries.amount,
    level: schema.commissionEntries.level, explanation: schema.commissionEntries.explanation, bookingNo: schema.bookings.bookingNo, unitNo: schema.units.unitNo, project: schema.projects.name,
    customer: schema.customers.name,
  }).from(schema.commissionEntries)
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.commissionEntries.bookingId))
    .innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId)).innerJoin(schema.projects, eq(schema.projects.id, schema.units.projectId))
    .innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(eq(schema.commissionEntries.associateId, associateId)).orderBy(asc(schema.commissionEntries.createdAt));
  let run = 0;
  return rows.map((r) => { if (r.status !== "reversed") run += r.amount; return { ...r, running: run }; });
}

export async function payoutsFor(db: Executor, associateId?: string) {
  return db.select({ p: schema.payouts, name: schema.users.name, code: schema.associates.associateCode }).from(schema.payouts)
    .innerJoin(schema.associates, eq(schema.associates.userId, schema.payouts.associateId)).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId))
    .where(associateId ? eq(schema.payouts.associateId, associateId) : undefined).orderBy(desc(schema.payouts.createdAt));
}

export { isNull };

/* ───── Admin lists ───── */

export async function listEntries(opts: { status?: string; associateId?: string; limit?: number }) {
  const db = await getDb();
  const valid = ["earned", "payable", "paid", "held", "reversed", "pending"].includes(opts.status ?? "");
  return db.select({
    id: schema.commissionEntries.id, at: schema.commissionEntries.createdAt, amount: schema.commissionEntries.amount, level: schema.commissionEntries.level,
    status: schema.commissionEntries.status, explanation: schema.commissionEntries.explanation, associate: schema.users.name, code: schema.associates.associateCode,
    bookingNo: schema.bookings.bookingNo, unitNo: schema.units.unitNo, project: schema.projects.name, customer: schema.customers.name,
  }).from(schema.commissionEntries)
    .innerJoin(schema.associates, eq(schema.associates.userId, schema.commissionEntries.associateId)).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId))
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.commissionEntries.bookingId)).innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.units.projectId)).innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(and(valid ? eq(schema.commissionEntries.status, opts.status as "earned") : undefined, opts.associateId ? eq(schema.commissionEntries.associateId, opts.associateId) : undefined))
    .orderBy(desc(schema.commissionEntries.createdAt)).limit(opts.limit ?? 200);
}

export async function payableByAssociate(db: Executor) {
  const rows = await db.select({ id: schema.commissionEntries.associateId, s: sql<number>`sum(${schema.commissionEntries.amount})` }).from(schema.commissionEntries)
    .where(eq(schema.commissionEntries.status, "payable")).groupBy(schema.commissionEntries.associateId);
  return new Map(rows.map((r) => [r.id, Number(r.s)]));
}
