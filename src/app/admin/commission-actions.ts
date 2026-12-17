"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { actorFor, safely, type ActionResult } from "@/lib/action";
import { DomainError } from "@/data/common";
import { createAssociate, forceLogout, resetPassword, setAssociateStatus, setParent } from "@/data/associates";
import { createPayout, getCommissionSettings, loadRules, saveCommissionSettings, saveRule, setEntriesStatus, setRuleActive } from "@/data/commission";
import { commissionForEvent, selectRule, type Rule, type Slab } from "@/lib/commission";
import { formatINR, toPaise } from "@/lib/money";

const fd = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const phone = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");

/* ───── Associates ───── */

const assocSchema = z.object({
  name: z.string().trim().min(2).max(120), email: z.string().email(), phone,
  password: z.string().max(100).optional().or(z.literal("")), parentAssociateId: z.string().uuid().optional().or(z.literal("")),
  pan: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/i, "Invalid PAN").optional().or(z.literal("")),
  aadhaar: z.string().regex(/^\d{12}$/, "Aadhaar must be 12 digits").optional().or(z.literal("")),
  address: z.string().max(300).optional(), notes: z.string().max(1000).optional(),
  bankName: z.string().max(80).optional(), accountName: z.string().max(120).optional(), accountNo: z.string().regex(/^\d{6,20}$/, "Digits only").optional().or(z.literal("")),
  ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/i, "Invalid IFSC").optional().or(z.literal("")),
});

export async function createAssociateAction(_: unknown, form: FormData): Promise<ActionResult<{ userId: string; code: string; password: string }>> {
  const res = await safely(async () => {
    const actor = await actorFor("associates.manage");
    const v = assocSchema.parse(fd(form));
    return createAssociate(actor, { ...v, password: v.password || undefined, parentAssociateId: v.parentAssociateId || null, bank: { bank: v.bankName, accountName: v.accountName, accountNo: v.accountNo, ifsc: v.ifsc?.toUpperCase() } });
  });
  if (res.ok) revalidatePath("/admin/associates");
  return res;
}

export async function associateStatusAction(id: string, status: "active" | "suspended"): Promise<ActionResult> {
  const res = await safely(async () => setAssociateStatus(await actorFor("associates.manage"), id, status));
  revalidatePath(`/admin/associates/${id}`); return res;
}
export async function forceLogoutAction(id: string): Promise<ActionResult> {
  return safely(async () => forceLogout(await actorFor("associates.manage"), id));
}
/** Returns the new password ONCE so the admin can hand it over; it is never stored or logged in clear text. */
export async function resetPasswordAction(id: string): Promise<ActionResult<{ password: string }>> {
  return safely(async () => ({ password: await resetPassword(await actorFor("associates.manage"), id) }));
}
export async function setParentAction(id: string, parentId: string): Promise<ActionResult> {
  const res = await safely(async () => setParent(await actorFor("associates.manage"), id, parentId || null));
  revalidatePath(`/admin/associates/${id}`); return res;
}

/* ───── Rules ───── */

function parseSlabs(text: string, basis: string): Slab[] {
  // one tier per line: "from-to : percent"   e.g. "1-5 : 2"  /  "11- : 3"  (value basis: amounts in ₹)
  const out: Slab[] = [];
  for (const raw of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = raw.match(/^(\d[\d,]*)\s*-\s*(\d[\d,]*)?\s*:\s*(\d+(?:\.\d+)?)%?$/);
    if (!m) throw new DomainError(`Cannot read slab line "${raw}". Use  from-to : percent  (e.g. 1-5 : 2)`);
    const n = (s: string) => Number(s.replace(/,/g, ""));
    const k = basis === "value" ? 100 : 1;
    out.push({ from: n(m[1]) * k, to: m[2] ? n(m[2]) * k : null, bps: Math.round(Number(m[3]) * 100) });
  }
  return out;
}

const ruleSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(100),
  scope: z.enum(["global", "project", "unit_type", "associate"]),
  scopeRef: z.string().max(80).optional(),
  calcType: z.enum(["percent", "fixed_unit", "fixed_area", "slab"]),
  value: z.coerce.number().min(0).optional(),
  slabs: z.string().optional(), slabBasis: z.enum(["units", "value"]).optional(), slabMode: z.enum(["all", "incremental"]).optional(),
  trigger: z.enum(["booking", "payment", "milestone"]),
  milestones: z.string().optional(), levelOverrides: z.string().optional(),
  effectiveFrom: iso, effectiveTo: iso.optional().or(z.literal("")),
});
const pctList = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(Number);

export async function saveRuleAction(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => {
    const actor = await actorFor("commission.manage");
    const v = ruleSchema.parse(fd(form));
    const ms = pctList(v.milestones);
    if (v.trigger === "milestone" && (!ms.length || ms.some((m) => !(m > 0 && m <= 100)))) throw new DomainError("Milestones must be percentages between 1 and 100, e.g. 25, 50, 100");
    const lv = pctList(v.levelOverrides).map((p) => Math.round(p * 100));
    await saveRule(actor, {
      id: v.id || undefined, name: v.name, scope: v.scope, scopeRef: v.scope === "global" ? null : v.scopeRef, calcType: v.calcType,
      value: v.calcType === "percent" ? Math.round((v.value ?? 0) * 100) : v.calcType === "slab" ? null : toPaise(v.value ?? 0),
      slabs: v.calcType === "slab" ? parseSlabs(v.slabs ?? "", v.slabBasis ?? "units") : null, slabBasis: v.calcType === "slab" ? v.slabBasis ?? "units" : null,
      slabMode: v.calcType === "slab" ? v.slabMode ?? "all" : null, trigger: v.trigger, milestones: v.trigger === "milestone" ? ms : null,
      levelOverrides: lv.length ? lv : null, effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo || null,
    });
  });
  if (res.ok) revalidatePath("/admin/commission");
  return res;
}

export async function toggleRuleAction(id: string, active: boolean): Promise<ActionResult> {
  const res = await safely(async () => setRuleActive(await actorFor("commission.manage"), id, active));
  revalidatePath("/admin/commission"); return res;
}

const settingsSchema = z.object({ maxLevels: z.coerce.number().int().min(1).max(10), tdsRate: z.coerce.number().min(0).max(50), tdsThreshold: z.coerce.number().min(0) });
export async function saveSettingsAction(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => {
    const actor = await actorFor("commission.manage");
    const raw = fd(form);
    const v = settingsSchema.parse(raw);
    await saveCommissionSettings(actor, { multiLevel: raw.multiLevel === "on", autoApprove: raw.autoApprove === "on", maxLevels: v.maxLevels, tdsBps: Math.round(v.tdsRate * 100), tdsThresholdPaise: toPaise(v.tdsThreshold) });
  });
  if (res.ok) revalidatePath("/admin/commission");
  return res;
}

/* ───── Entries & payouts ───── */

export async function entriesStatusAction(ids: string[], to: "payable" | "held" | "earned"): Promise<ActionResult<{ updated: number }>> {
  const res = await safely(async () => ({ updated: await setEntriesStatus(await actorFor("payouts.manage"), ids, to) }));
  revalidatePath("/admin/commission"); return res;
}

const payoutSchema = z.object({ associateId: z.string().uuid(), mode: z.enum(["cash", "cheque", "upi", "bank_transfer", "card", "dd"]), referenceNo: z.string().max(80).optional(), paidOn: iso });
export async function createPayoutAction(_: unknown, form: FormData): Promise<ActionResult<{ payoutId: string }>> {
  let id = "";
  const res = await safely(async () => {
    const p = await createPayout(await actorFor("payouts.manage"), payoutSchema.parse(fd(form)));
    id = p.id;
  });
  if (!res.ok) return res;
  revalidatePath("/admin/commission");
  redirect(`/admin/commission?tab=payouts&new=${id}`);
}

/* ───── Simulator ───── */

const simSchema = z.object({
  projectId: z.string().max(80).optional(), unitType: z.string().max(30).default("plot"), associateId: z.string().uuid("Select an associate"),
  price: z.coerce.number().positive("Enter the sale price"), area: z.coerce.number().min(0).default(0), date: iso,
  priorUnits: z.coerce.number().int().min(0).default(0), priorValue: z.coerce.number().min(0).default(0),
});
export type SimResult = { ruleName: string | null; scope?: string; full: number; steps: { label: string; paid: number; entries: { who: string; level: number; amount: number; explanation: string }[] }[]; multiLevel: boolean };

export async function simulateAction(_: unknown, form: FormData): Promise<ActionResult<SimResult>> {
  return safely(async () => {
    await actorFor("commission.manage");
    const v = simSchema.parse(fd(form));
    const db = await getDb();
    const rules = await loadRules(db);
    const settings = await getCommissionSettings(db);
    const rule = selectRule(rules, { projectId: v.projectId ?? "", unitType: v.unitType, associateId: v.associateId, date: v.date });
    if (!rule) return { ruleName: null, full: 0, steps: [], multiLevel: settings.multiLevel };
    const price = toPaise(v.price), areaX100 = Math.round(v.area * 100);
    const slab = { priorUnits: v.priorUnits, priorValue: toPaise(v.priorValue) };
    const upline = settings.multiLevel ? ["upline-1", "upline-2", "upline-3"].slice(0, settings.maxLevels) : [];
    const fmt = (p: number) => formatINR(p, { decimals: true });
    const run = (event: Parameters<typeof commissionForEvent>[0]["event"]) =>
      commissionForEvent({ rule: rule as Rule, price, areaX100, slab, event, seller: "Seller", upline, fmt }).map((e) => ({ who: e.level === 0 ? "Selling associate" : `Upline level ${e.level}`, level: e.level, amount: e.amount, explanation: e.explanation }));
    const steps: SimResult["steps"] = [{ label: "On booking confirmed", paid: 0, entries: run({ kind: "booking" }) }];
    let before = 0;
    for (const pct of [10, 25, 50, 75, 100]) {
      const after = Math.round((price * pct) / 100);
      steps.push({ label: `Cumulative collection reaches ${pct}%`, paid: after, entries: run({ kind: "payment", paidBefore: before, paidAfter: after }) });
      before = after;
    }
    const full = steps.reduce((a, s) => a + s.entries.filter((e) => e.level === 0).reduce((x, e) => x + e.amount, 0), 0);
    return { ruleName: rule.name, scope: rule.scope, full, steps, multiLevel: settings.multiLevel };
  });
}
