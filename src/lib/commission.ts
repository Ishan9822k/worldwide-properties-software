/**
 * Pure commission engine — no DB, no I/O. Everything is integer paise / basis points (bps; 250 = 2.5%).
 * Fully unit-tested in tests/commission.test.ts.
 *
 * Model
 *  1. selectRule()       picks the most specific valid rule: associate > unit_type > project > global
 *                        (ties: latest effectiveFrom). Evaluated at the BOOKING date, so a rule change
 *                        never rewrites history.
 *  2. fullCommission()   commission on the whole sale price under that rule (percent / fixed per unit /
 *                        fixed per area / slab).
 *  3. entitledSlice()    which part of the sale price this event "releases":
 *                          booking   → whole price, once, at booking
 *                          payment   → the amount actually received (proportional)
 *                          milestone → price × (highest milestone % reached) — released in steps
 *  4. commissionForEvent() = fullCommission × slice / price, plus upline overrides when multi-level is on.
 */

export type CalcType = "percent" | "fixed_unit" | "fixed_area" | "slab";
export type Trigger = "booking" | "payment" | "milestone";
export type Slab = { from: number; to: number | null; bps: number };

export type Rule = {
  id: string;
  name: string;
  scope: "global" | "project" | "unit_type" | "associate";
  scopeRef?: string | null;
  calcType: CalcType;
  /** bps for percent; paise for fixed_unit; paise per sq ft/yd for fixed_area. */
  value?: number | null;
  slabs?: Slab[] | null;
  /** slab tiers measured in number of units sold, or total sales value (paise), within the financial year. */
  slabBasis?: "units" | "value" | null;
  /** all: the tier reached applies to the whole sale. incremental (value basis): each band of value earns its own rate. */
  slabMode?: "all" | "incremental" | null;
  trigger: Trigger;
  milestones?: number[] | null; // percent-of-price thresholds, e.g. [25, 50, 100]
  levelOverrides?: number[] | null; // bps for upline level 1, 2, 3 …
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
  isActive: boolean;
};

export type SaleContext = {
  projectId: string;
  unitType: string;
  associateId: string;
  /** YYYY-MM-DD used for rule validity (the booking date). */
  date: string;
};

const SPECIFICITY: Record<Rule["scope"], number> = { global: 0, project: 1, unit_type: 2, associate: 3 };

export const roundHalfUp = (n: number) => Math.round(n);

export function selectRule(rules: Rule[], ctx: SaleContext): Rule | null {
  const matches = rules.filter((r) => {
    if (!r.isActive) return false;
    if (r.effectiveFrom > ctx.date) return false;
    if (r.effectiveTo && r.effectiveTo < ctx.date) return false;
    switch (r.scope) {
      case "global": return true;
      case "project": return r.scopeRef === ctx.projectId;
      case "unit_type": return r.scopeRef === ctx.unitType;
      case "associate": return r.scopeRef === ctx.associateId;
    }
  });
  matches.sort((a, b) => SPECIFICITY[b.scope] - SPECIFICITY[a.scope] || (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  return matches[0] ?? null;
}

export type SlabContext = { priorUnits: number; priorValue: number };

/** bps that apply to a sale under a slab rule (non-incremental). */
export function slabBps(rule: Rule, price: number, s: SlabContext): number {
  const slabs = rule.slabs ?? [];
  if (!slabs.length) return 0;
  const point = rule.slabBasis === "value" ? s.priorValue + price : s.priorUnits + 1;
  const tier = slabs.find((t) => point >= t.from && (t.to === null || point <= t.to)) ?? slabs[slabs.length - 1];
  return tier.bps;
}

/** Incremental value slabs: bands are [from, to) in cumulative paise; each band earns its own rate. */
function incrementalSlabCommission(rule: Rule, price: number, s: SlabContext): number {
  const start = s.priorValue;
  const end = s.priorValue + price;
  let total = 0;
  for (const t of rule.slabs ?? []) {
    const lo = Math.max(start, t.from);
    const hi = Math.min(end, t.to === null ? Infinity : t.to);
    if (hi > lo) total += ((hi - lo) * t.bps) / 10000;
  }
  return roundHalfUp(total);
}

/** areaX100: unit area stored ×100 (e.g. 1250.50 sq ft = 125050). */
export function fullCommission(rule: Rule, price: number, areaX100: number, s: SlabContext = { priorUnits: 0, priorValue: 0 }): number {
  switch (rule.calcType) {
    case "percent": return roundHalfUp((price * (rule.value ?? 0)) / 10000);
    case "fixed_unit": return rule.value ?? 0;
    case "fixed_area": return roundHalfUp(((rule.value ?? 0) * areaX100) / 100);
    case "slab":
      if (rule.slabBasis === "value" && rule.slabMode === "incremental") return incrementalSlabCommission(rule, price, s);
      return roundHalfUp((price * slabBps(rule, price, s)) / 10000);
  }
}

/** Part of the price released by an event. `paidBefore/paidAfter` are cumulative received amounts. */
export function entitledSlice(rule: Rule, price: number, ev: { kind: "booking" } | { kind: "payment"; paidBefore: number; paidAfter: number }): number {
  if (rule.trigger === "booking") return ev.kind === "booking" ? price : 0;
  if (ev.kind === "booking") return 0;
  if (rule.trigger === "payment") return Math.min(ev.paidAfter, price) - Math.min(ev.paidBefore, price);
  // milestone: release in steps when cumulative collection crosses each threshold
  const ms = [...(rule.milestones?.length ? rule.milestones : [100])].sort((a, b) => a - b);
  const reached = (paid: number) => {
    const done = ms.filter((m) => paid * 100 >= price * m);
    return done.length ? Math.round((price * done[done.length - 1]) / 100) : 0;
  };
  return reached(ev.paidAfter) - reached(ev.paidBefore);
}

export type EntryDraft = {
  level: number; // 0 = the selling associate, 1+ = upline
  associateId: string;
  baseAmount: number; // slice of the price this commission was computed on
  amount: number;
  explanation: string;
};

export function commissionForEvent(args: {
  rule: Rule;
  price: number;
  areaX100: number;
  slab?: SlabContext;
  event: { kind: "booking" } | { kind: "payment"; paidBefore: number; paidAfter: number };
  seller: string;
  /** Upline associate ids, nearest first (only pass when multi-level is enabled; already truncated to max levels). */
  upline?: string[];
  fmt?: (paise: number) => string;
}): EntryDraft[] {
  const { rule, price, areaX100, event, seller } = args;
  const f = args.fmt ?? ((p: number) => `₹${(p / 100).toLocaleString("en-IN")}`);
  const slice = entitledSlice(rule, price, event);
  if (slice <= 0 || price <= 0) return [];
  const full = fullCommission(rule, price, areaX100, args.slab);
  const amount = roundHalfUp((full * slice) / price);
  const out: EntryDraft[] = [];
  const how =
    rule.calcType === "percent" ? `${(rule.value ?? 0) / 100}% of sale price`
    : rule.calcType === "fixed_unit" ? `fixed ${f(rule.value ?? 0)} per unit`
    : rule.calcType === "fixed_area" ? `${f(rule.value ?? 0)} per area unit × ${areaX100 / 100}`
    : `slab rule "${rule.name}"`;
  const part = slice === price ? "full sale price" : `${f(slice)} of ${f(price)} released`;
  if (amount !== 0) out.push({ level: 0, associateId: seller, baseAmount: slice, amount, explanation: `${how} → ${f(full)} total; ${part} → ${f(amount)}` });
  (args.upline ?? []).forEach((id, i) => {
    const bps = rule.levelOverrides?.[i] ?? 0;
    const amt = roundHalfUp((slice * bps) / 10000);
    if (bps > 0 && amt !== 0) out.push({ level: i + 1, associateId: id, baseAmount: slice, amount: amt, explanation: `Level ${i + 1} override ${bps / 100}% on ${f(slice)}` });
  });
  return out;
}

/** TDS on a payout. Rate/threshold are configuration — confirm current rules with a CA. */
export function computeTds(gross: number, rateBps: number, thresholdPaise: number): number {
  if (gross <= 0 || rateBps <= 0 || gross < thresholdPaise) return 0;
  return roundHalfUp((gross * rateBps) / 10000);
}
