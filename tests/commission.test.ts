import { describe, expect, it } from "vitest";
import { commissionForEvent, computeTds, entitledSlice, fullCommission, selectRule, slabBps, type Rule } from "@/lib/commission";

const base: Rule = { id: "g", name: "Global 2%", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: "2026-01-01", isActive: true };
const R = (o: Partial<Rule>): Rule => ({ ...base, ...o });
const PRICE = 10_000_000; // ₹1,00,000
const ctx = { projectId: "p1", unitType: "plot", associateId: "a1", date: "2026-06-01" };

describe("rule precedence", () => {
  const rules = [
    R({ id: "g" }),
    R({ id: "p", scope: "project", scopeRef: "p1", value: 300 }),
    R({ id: "t", scope: "unit_type", scopeRef: "plot", value: 350 }),
    R({ id: "a", scope: "associate", scopeRef: "a1", value: 400 }),
  ];
  it("most specific wins: associate > unit_type > project > global", () => {
    expect(selectRule(rules, ctx)?.id).toBe("a");
    expect(selectRule(rules.filter((r) => r.id !== "a"), ctx)?.id).toBe("t");
    expect(selectRule(rules.filter((r) => !["a", "t"].includes(r.id)), ctx)?.id).toBe("p");
    expect(selectRule([rules[0]], ctx)?.id).toBe("g");
  });
  it("ignores other associates/projects, inactive and out-of-date rules", () => {
    expect(selectRule([R({ id: "x", scope: "associate", scopeRef: "other" })], ctx)).toBeNull();
    expect(selectRule([R({ isActive: false })], ctx)).toBeNull();
    expect(selectRule([R({ effectiveTo: "2026-05-31" })], ctx)).toBeNull();
    expect(selectRule([R({ effectiveFrom: "2026-06-02" })], ctx)).toBeNull();
  });
  it("same scope: latest effectiveFrom wins (history not rewritten — old date still gets old rule)", () => {
    const old = R({ id: "old", value: 200, effectiveFrom: "2026-01-01", effectiveTo: "2026-05-31" });
    const nu = R({ id: "new", value: 250, effectiveFrom: "2026-06-01" });
    expect(selectRule([old, nu], ctx)?.id).toBe("new");
    expect(selectRule([old, nu], { ...ctx, date: "2026-03-01" })?.id).toBe("old");
  });
});

describe("calculation types", () => {
  it("percent with rounding", () => {
    expect(fullCommission(R({ value: 250 }), PRICE, 0)).toBe(250_000);
    expect(fullCommission(R({ value: 333 }), 1_000_001, 0)).toBe(33_300); // 33,300.033 -> 33,300
  });
  it("fixed per unit and per area", () => {
    expect(fullCommission(R({ calcType: "fixed_unit", value: 5_000_000 }), PRICE, 0)).toBe(5_000_000);
    expect(fullCommission(R({ calcType: "fixed_area", value: 10_000 }), PRICE, 125_050)).toBe(12_505_000); // ₹100/sqft × 1250.5
  });
  const slabs = [{ from: 1, to: 5, bps: 200 }, { from: 6, to: 10, bps: 250 }, { from: 11, to: null, bps: 300 }];
  const slabRule = R({ calcType: "slab", slabBasis: "units", slabMode: "all", slabs });
  it("unit-count slabs pick the tier by the sale's ordinal", () => {
    expect(slabBps(slabRule, PRICE, { priorUnits: 0, priorValue: 0 })).toBe(200);
    expect(slabBps(slabRule, PRICE, { priorUnits: 5, priorValue: 0 })).toBe(250);
    expect(slabBps(slabRule, PRICE, { priorUnits: 10, priorValue: 0 })).toBe(300);
    expect(fullCommission(slabRule, PRICE, 0, { priorUnits: 10, priorValue: 0 })).toBe(300_000);
  });
  it("value slabs: 'all' applies the reached tier to the whole sale", () => {
    const r = R({ calcType: "slab", slabBasis: "value", slabMode: "all", slabs: [{ from: 0, to: 10_000_000, bps: 200 }, { from: 10_000_001, to: null, bps: 300 }] });
    expect(fullCommission(r, PRICE, 0, { priorUnits: 0, priorValue: 0 })).toBe(200_000);
    expect(fullCommission(r, PRICE, 0, { priorUnits: 1, priorValue: PRICE })).toBe(300_000);
  });
  it("value slabs: 'incremental' splits the sale across bands", () => {
    const r = R({ calcType: "slab", slabBasis: "value", slabMode: "incremental", slabs: [{ from: 0, to: 10_000_000, bps: 200 }, { from: 10_000_000, to: null, bps: 300 }] });
    // prior 60,000 + sale 100,000: 40,000 @2% + 60,000 @3%
    expect(fullCommission(r, PRICE, 0, { priorUnits: 1, priorValue: 6_000_000 })).toBe(4_000_000 * 0.02 + 6_000_000 * 0.03);
  });
});

describe("triggers", () => {
  it("booking trigger pays the full commission once, nothing on payments", () => {
    const r = R({ trigger: "booking" });
    expect(entitledSlice(r, PRICE, { kind: "booking" })).toBe(PRICE);
    expect(entitledSlice(r, PRICE, { kind: "payment", paidBefore: 0, paidAfter: 1_000_000 })).toBe(0);
  });
  it("payment trigger is proportional and capped at the price", () => {
    const r = R({});
    expect(entitledSlice(r, PRICE, { kind: "booking" })).toBe(0);
    expect(entitledSlice(r, PRICE, { kind: "payment", paidBefore: 0, paidAfter: 2_500_000 })).toBe(2_500_000);
    expect(entitledSlice(r, PRICE, { kind: "payment", paidBefore: 9_000_000, paidAfter: 12_000_000 })).toBe(1_000_000);
  });
  it("milestone trigger releases in steps and never double-counts", () => {
    const r = R({ trigger: "milestone", milestones: [25, 50, 100] });
    const slice = (b: number, a: number) => entitledSlice(r, PRICE, { kind: "payment", paidBefore: b, paidAfter: a });
    expect(slice(0, 2_000_000)).toBe(0); // 20% < 25%
    expect(slice(2_000_000, 3_000_000)).toBe(2_500_000); // crosses 25%
    expect(slice(3_000_000, 4_900_000)).toBe(0);
    expect(slice(4_900_000, 10_000_000)).toBe(7_500_000); // crosses 50% and 100%
    const all = slice(0, 2_000_000) + slice(2_000_000, 3_000_000) + slice(3_000_000, 4_900_000) + slice(4_900_000, 10_000_000);
    expect(all).toBe(PRICE);
  });
  it("proportional payments add up to exactly the full commission", () => {
    const r = R({ value: 275 });
    const pays = [1_234_567, 3_333_333, 5_432_100];
    let before = 0, sum = 0;
    for (const p of pays) { sum += commissionForEvent({ rule: r, price: PRICE, areaX100: 0, event: { kind: "payment", paidBefore: before, paidAfter: before + p }, seller: "a1" })[0].amount; before += p; }
    expect(Math.abs(sum - 275_000)).toBeLessThanOrEqual(1); // rounding drift ≤ 1 paisa
  });
});

describe("multi-level overrides", () => {
  it("creates upline entries from level bps on the same slice", () => {
    const r = R({ trigger: "booking", levelOverrides: [100, 50] });
    const out = commissionForEvent({ rule: r, price: PRICE, areaX100: 0, event: { kind: "booking" }, seller: "a1", upline: ["p1", "g1"] });
    expect(out.map((e) => [e.level, e.associateId, e.amount])).toEqual([[0, "a1", 200_000], [1, "p1", 100_000], [2, "g1", 50_000]]);
  });
  it("no upline entries when none passed (feature off)", () => {
    const r = R({ trigger: "booking", levelOverrides: [100] });
    expect(commissionForEvent({ rule: r, price: PRICE, areaX100: 0, event: { kind: "booking" }, seller: "a1" })).toHaveLength(1);
  });
});

describe("TDS", () => {
  it("applies only at/above the threshold", () => {
    expect(computeTds(10_000_000, 200, 5_000_000)).toBe(200_000);
    expect(computeTds(4_000_000, 200, 5_000_000)).toBe(0);
    expect(computeTds(10_000_000, 0, 0)).toBe(0);
    expect(computeTds(-5, 200, 0)).toBe(0);
  });
});
