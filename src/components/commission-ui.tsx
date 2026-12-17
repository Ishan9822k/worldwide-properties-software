"use client";
import { useActionState, useState, useTransition } from "react";
import { Badge, Button, Card, Field, Input, Select, StatusBadge, Table, Td, Textarea, Th } from "./ui";
import { ActionForm } from "./action-form";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { createAssociateAction, createPayoutAction, entriesStatusAction, forceLogoutAction, resetPasswordAction, saveRuleAction, saveSettingsAction, setParentAction, simulateAction, associateStatusAction, toggleRuleAction } from "@/app/admin/commission-actions";
import type { ActionResult } from "@/lib/action";

type Opt = { id: string; name: string; code?: string };

function TF({ e, n, label, ...p }: { e: Record<string, string>; n: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <Field label={label} error={e[n]}><Input name={n} {...p} /></Field>;
}

/* ───── Create associate (shows the credentials once) ───── */
export function CreateAssociateForm({ associates }: { associates: Opt[] }) {
  const [state, run, pending] = useActionState(createAssociateAction as (p: unknown, f: FormData) => Promise<ActionResult<{ userId: string; code: string; password: string }>>, null as never);
  const e = state && !state.ok ? state.fieldErrors ?? {} : {};
  if (state?.ok) {
    return (
      <Card className="max-w-xl p-6">
        <h2 className="text-2xl">Associate created</h2>
        <p className="mt-2 text-sm text-muted">Share these credentials securely. The password is shown <b>only now</b> and can&apos;t be retrieved later (you can reset it any time).</p>
        <dl className="mt-4 space-y-2 rounded-xl bg-surface-2 p-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Associate code</dt><dd className="font-medium">{state.data!.code}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Temporary password</dt><dd className="font-mono font-medium">{state.data!.password}</dd></div>
        </dl>
        <a href={`/admin/associates/${state.data!.userId}`} className="mt-4 inline-block text-sm font-medium text-accent hover:underline">Open profile →</a>
      </Card>
    );
  }
  return (
    <Card className="max-w-3xl p-6">
      <form action={run}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TF e={e} n="name" label="Full name" required /><TF e={e} n="phone" label="Mobile" inputMode="numeric" maxLength={10} required />
          <TF e={e} n="email" label="Email (login)" type="email" required /><TF e={e} n="password" label="Password (blank = auto-generate)" type="text" autoComplete="off" />
          <div className="sm:col-span-2"><Field label="Parent associate (upline)" error={e.parentAssociateId}>
            <Select name="parentAssociateId" defaultValue=""><option value="">None (top level)</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}</Select></Field></div>
          <TF e={e} n="pan" label="PAN" maxLength={10} className="uppercase" /><TF e={e} n="aadhaar" label="Aadhaar (stored masked)" inputMode="numeric" maxLength={12} />
          <div className="sm:col-span-2"><TF e={e} n="address" label="Address" /></div>
          <TF e={e} n="bankName" label="Bank" /><TF e={e} n="accountName" label="Account holder" /><TF e={e} n="accountNo" label="Account number" inputMode="numeric" /><TF e={e} n="ifsc" label="IFSC" className="uppercase" maxLength={11} />
        </div>
        {state && !state.ok && <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
        <Button type="submit" className="mt-5" disabled={pending}>{pending ? "Creating…" : "Create associate"}</Button>
      </form>
    </Card>
  );
}

/* ───── Associate controls ───── */
export function AssociateControls({ id, status, parentId, options }: { id: string; status: string; parentId: string | null; options: Opt[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [parent, setParent] = useState(parentId ?? "");
  const act = (fn: () => Promise<ActionResult<any>>, ok: (d: any) => string) => start(async () => { const r = await fn(); setMsg(r.ok ? ok(r.data) : r.error); });
  return (
    <Card className="p-5">
      <h3 className="mb-3 font-display text-xl">Account controls</h3>
      <div className="flex flex-wrap gap-2">
        {status === "active"
          ? <Button size="sm" variant="outline" disabled={pending} onClick={() => confirm("Suspend this associate? They will be signed out immediately.") && act(() => associateStatusAction(id, "suspended"), () => "Suspended and signed out.")}>Suspend</Button>
          : <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => associateStatusAction(id, "active"), () => "Reactivated.")}>Reactivate</Button>}
        <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => forceLogoutAction(id), () => "All sessions signed out.")}>Force logout</Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => confirm("Reset the password? The current one stops working.") && act(() => resetPasswordAction(id), (d) => `New temporary password: ${d.password} (shown once)`)}>Reset password</Button>
      </div>
      <div className="mt-4 flex items-end gap-2">
        <Field label="Parent associate"><Select value={parent} onChange={(e) => setParent(e.target.value)}><option value="">None</option>{options.filter((o) => o.id !== id).map((o) => <option key={o.id} value={o.id}>{o.name} · {o.code}</option>)}</Select></Field>
        <Button size="sm" disabled={pending} onClick={() => act(() => setParentAction(id, parent), () => "Hierarchy updated.")}>Save</Button>
      </div>
      {msg && <p role="status" className="mt-3 break-all rounded-lg bg-surface-2 p-2 text-sm">{msg}</p>}
    </Card>
  );
}

/* ───── Entries table with approve / hold ───── */
export type EntryRow = { id: string; at: string; associate: string; code: string; bookingNo: string; project: string; unitNo: string; customer: string; amount: number; level: number; status: string; explanation: string | null };

export function EntriesTable({ rows, canApprove }: { rows: EntryRow[]; canApprove: boolean }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const go = (to: "payable" | "held" | "earned") => start(async () => { const r = await entriesStatusAction([...sel], to); setMsg(r.ok ? `${r.data!.updated} entries updated.` : r.error); setSel(new Set()); });
  const tone = (s: string) => (s === "paid" ? "success" : s === "payable" ? "info" : s === "held" ? "warning" : s === "reversed" ? "danger" : "gold") as never;
  return (
    <div>
      {canApprove && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!sel.size || pending} onClick={() => go("payable")}>Approve ({sel.size})</Button>
          <Button size="sm" variant="outline" disabled={!sel.size || pending} onClick={() => go("held")}>Hold</Button>
          <Button size="sm" variant="ghost" disabled={!sel.size || pending} onClick={() => go("earned")}>Release hold</Button>
          {msg && <span role="status" className="text-sm text-muted">{msg}</span>}
        </div>
      )}
      <Table>
        <thead><tr>{canApprove && <Th><span className="sr-only">Select</span></Th>}<Th>Date</Th><Th>Associate</Th><Th>Booking</Th><Th>How calculated</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.status === "reversed" ? "opacity-50" : ""}>
              {canApprove && <Td>{["earned", "held"].includes(r.status) || (r.status === "payable") ? <input type="checkbox" aria-label={`Select entry ${r.bookingNo}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /> : null}</Td>}
              <Td className="whitespace-nowrap">{formatDate(r.at)}</Td>
              <Td><span className="font-medium">{r.associate}</span><div className="text-xs text-muted">{r.code}{r.level > 0 ? ` · level ${r.level}` : ""}</div></Td>
              <Td>{r.bookingNo}<div className="text-xs text-muted">{r.project} · {r.unitNo}</div></Td>
              <Td className="max-w-xs text-xs text-muted">{r.explanation}</Td>
              <Td className={`text-right tabular-nums font-medium ${r.amount < 0 ? "text-danger" : ""}`}>{formatINR(r.amount, { decimals: true })}</Td>
              <Td><Badge tone={tone(r.status)}>{r.status}</Badge></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/* ───── Rules ───── */
export type RuleRow = { id: string; name: string; scope: string; scopeLabel: string; calc: string; trigger: string; from: string; to: string | null; isActive: boolean; overrides: string };

export function RulesList({ rules, canManage, onEditId }: { rules: RuleRow[]; canManage: boolean; onEditId?: string }) {
  const [pending, start] = useTransition();
  return (
    <Table>
      <thead><tr><Th>Rule</Th><Th>Applies to</Th><Th>Calculation</Th><Th>Trigger</Th><Th>Valid</Th><Th>Status</Th>{canManage && <Th><span className="sr-only">Actions</span></Th>}</tr></thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.id} className={onEditId === r.id ? "bg-accent-soft/40" : ""}>
            <Td className="font-medium">{r.name}{r.overrides && <div className="text-xs text-muted">Overrides: {r.overrides}</div>}</Td>
            <Td><Badge tone="gold">{r.scope.replace("_", " ")}</Badge><div className="text-xs text-muted">{r.scopeLabel}</div></Td>
            <Td className="text-sm">{r.calc}</Td><Td className="capitalize">{r.trigger}</Td>
            <Td className="whitespace-nowrap text-xs">{formatDate(r.from)} → {r.to ? formatDate(r.to) : "open"}</Td>
            <Td><StatusBadge status={r.isActive ? "active" : "archived"} /></Td>
            {canManage && <Td className="whitespace-nowrap">
              <a href={`/admin/commission?tab=rules&edit=${r.id}`} className="mr-2 text-xs font-medium text-accent hover:underline">New version</a>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await toggleRuleAction(r.id, !r.isActive); })}>{r.isActive ? "Disable" : "Enable"}</Button>
            </Td>}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export type RuleDefaults = { id?: string; name?: string; scope?: string; scopeRef?: string; calcType?: string; value?: string; slabs?: string; slabBasis?: string; slabMode?: string; trigger?: string; milestones?: string; levelOverrides?: string; effectiveFrom: string };

export function RuleForm({ projects, associates, d }: { projects: Opt[]; associates: Opt[]; d: RuleDefaults }) {
  const [scope, setScope] = useState(d.scope ?? "global");
  const [calc, setCalc] = useState(d.calcType ?? "percent");
  const [trigger, setTrigger] = useState(d.trigger ?? "payment");
  return (
    <Card className="max-w-3xl p-6">
      <h3 className="mb-1 font-display text-xl">{d.id ? "New version of rule" : "New commission rule"}</h3>
      <p className="mb-4 text-xs text-muted">{d.id ? "The current version is retired the day before the new one takes effect — past commission is never recalculated." : "Most specific rule wins: associate › unit type › project › global."}</p>
      <ActionForm action={saveRuleAction} submitLabel={d.id ? "Publish new version" : "Create rule"} onSuccess="Rule saved.">
        {(e) => (
          <div className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={d.id ?? ""} />
            <div className="sm:col-span-2"><Field label="Name" error={e.name}><Input name="name" defaultValue={d.name} required placeholder="Standard 2% on collections" /></Field></div>
            <Field label="Applies to" error={e.scope}><Select name="scope" value={scope} onChange={(x) => setScope(x.target.value)}><option value="global">Everything (default)</option><option value="project">A project</option><option value="unit_type">A unit type</option><option value="associate">One associate</option></Select></Field>
            {scope === "project" && <Field label="Project" error={e.scopeRef}><Select name="scopeRef" defaultValue={d.scopeRef ?? ""} required><option value="" disabled>Select…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
            {scope === "unit_type" && <Field label="Unit type" error={e.scopeRef}><Select name="scopeRef" defaultValue={d.scopeRef ?? "plot"}><option value="plot">Plot</option><option value="flat">Flat</option><option value="villa">Villa</option></Select></Field>}
            {scope === "associate" && <Field label="Associate" error={e.scopeRef}><Select name="scopeRef" defaultValue={d.scopeRef ?? ""} required><option value="" disabled>Select…</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}</Select></Field>}
            <Field label="Calculation" error={e.calcType}><Select name="calcType" value={calc} onChange={(x) => setCalc(x.target.value)}><option value="percent">Percentage of sale price</option><option value="fixed_unit">Fixed amount per unit</option><option value="fixed_area">Fixed amount per sq ft / sq yd</option><option value="slab">Slab-based</option></Select></Field>
            {calc !== "slab" && <Field label={calc === "percent" ? "Percentage (%)" : calc === "fixed_unit" ? "Amount per unit (₹)" : "Amount per area unit (₹)"} error={e.value}><Input name="value" type="number" step="0.01" min={0} defaultValue={d.value} required /></Field>}
            {calc === "slab" && (<>
              <Field label="Tiers measured in" error={e.slabBasis}><Select name="slabBasis" defaultValue={d.slabBasis ?? "units"}><option value="units">Units sold (per financial year)</option><option value="value">Sales value in ₹ (per financial year)</option></Select></Field>
              <Field label="Slab mode" hint="All: the tier reached applies to the whole sale. Incremental (value only): each band earns its own rate." error={e.slabMode}><Select name="slabMode" defaultValue={d.slabMode ?? "all"}><option value="all">Applies to all sales</option><option value="incremental">Incremental bands</option></Select></Field>
              <div className="sm:col-span-2"><Field label="Tiers — one per line:  from-to : percent" hint="e.g.  1-5 : 2   then   6-10 : 2.5   then   11- : 3   (value basis: amounts in ₹)" error={e.slabs}><Textarea name="slabs" defaultValue={d.slabs ?? "1-5 : 2\n6-10 : 2.5\n11- : 3"} /></Field></div>
            </>)}
            <Field label="Earned when" error={e.trigger}><Select name="trigger" value={trigger} onChange={(x) => setTrigger(x.target.value)}><option value="booking">Booking is confirmed</option><option value="payment">Every payment is received (proportional)</option><option value="milestone">Collection milestones are reached</option></Select></Field>
            {trigger === "milestone" && <Field label="Milestones (% of price, comma separated)" error={e.milestones}><Input name="milestones" defaultValue={d.milestones ?? "25, 50, 100"} /></Field>}
            <Field label="Upline override % per level (optional)" hint="Only used when multi-level is enabled in settings. e.g. 1, 0.5" error={e.levelOverrides}><Input name="levelOverrides" defaultValue={d.levelOverrides} placeholder="1, 0.5" /></Field>
            <Field label="Effective from" error={e.effectiveFrom}><Input type="date" name="effectiveFrom" defaultValue={d.effectiveFrom} required /></Field>
            <Field label="Effective to (optional)" error={e.effectiveTo}><Input type="date" name="effectiveTo" /></Field>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

/* ───── Settings ───── */
export function SettingsForm({ s }: { s: { multiLevel: boolean; maxLevels: number; autoApprove: boolean; tdsBps: number; tdsThresholdPaise: number } }) {
  return (
    <Card className="max-w-xl p-6">
      <ActionForm action={saveSettingsAction} submitLabel="Save settings" onSuccess="Settings saved.">
        {(e) => (
          <div className="space-y-4">
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="multiLevel" defaultChecked={s.multiLevel} className="mt-1" /><span><b>Multi-level commission</b><br /><span className="text-muted">Uplines earn the override % defined on the rule. Off by default.</span></span></label>
            <Field label="Max upline levels" error={e.maxLevels}><Input type="number" name="maxLevels" min={1} max={10} defaultValue={s.maxLevels} /></Field>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="autoApprove" defaultChecked={s.autoApprove} className="mt-1" /><span><b>Auto-approve new entries</b><br /><span className="text-muted">Entries become payable immediately instead of waiting for approval.</span></span></label>
            <div className="grid grid-cols-2 gap-4">
              <Field label="TDS rate (%)" error={e.tdsRate}><Input type="number" step="0.01" min={0} name="tdsRate" defaultValue={s.tdsBps / 100} /></Field>
              <Field label="TDS threshold (₹)" error={e.tdsThreshold}><Input type="number" min={0} name="tdsThreshold" defaultValue={s.tdsThresholdPaise / 100} /></Field>
            </div>
            <p className="rounded-lg bg-warning-soft p-3 text-xs text-warning">Tax rates and thresholds are not built in. Confirm the correct TDS treatment with your CA before setting these.</p>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

/* ───── Payout ───── */
export function PayoutForm({ associates, today }: { associates: (Opt & { payable: number })[]; today: string }) {
  return (
    <Card className="max-w-xl p-6">
      <h3 className="mb-1 font-display text-xl">Pay an associate</h3>
      <p className="mb-4 text-xs text-muted">Pays every <b>approved (payable)</b> entry, netting any clawbacks. TDS is applied from settings and a voucher is generated.</p>
      <ActionForm action={createPayoutAction} submitLabel="Record payout & generate voucher">
        {(_e) => (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Associate"><Select name="associateId" required defaultValue=""><option value="" disabled>Select…</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code} — payable {formatINR(a.payable)}</option>)}</Select></Field></div>
            <Field label="Mode"><Select name="mode" defaultValue="bank_transfer"><option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option><option value="cheque">Cheque</option><option value="cash">Cash</option></Select></Field>
            <Field label="Date"><Input type="date" name="paidOn" defaultValue={today} required /></Field>
            <div className="sm:col-span-2"><Field label="Reference (UTR / cheque no.)"><Input name="referenceNo" /></Field></div>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

/* ───── Simulator ───── */
export function Simulator({ projects, associates, today }: { projects: Opt[]; associates: Opt[]; today: string }) {
  const [state, run, pending] = useActionState(simulateAction as (p: unknown, f: FormData) => Promise<ActionResult<import("@/app/admin/commission-actions").SimResult>>, null as never);
  const e = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <Card className="p-5">
        <h3 className="mb-3 font-display text-xl">Simulate a sale</h3>
        <form action={run} className="space-y-3">
          <Field label="Associate" error={e.associateId}><Select name="associateId" required defaultValue=""><option value="" disabled>Select…</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}</Select></Field>
          <Field label="Project"><Select name="projectId" defaultValue=""><option value="">Any</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Unit type"><Select name="unitType" defaultValue="plot"><option value="plot">Plot</option><option value="flat">Flat</option><option value="villa">Villa</option></Select></Field>
          <Field label="Sale price (₹)" error={e.price}><Input type="number" name="price" min={1} defaultValue={5000000} required /></Field>
          <Field label="Area (sq ft)" error={e.area}><Input type="number" name="area" min={0} step="0.01" defaultValue={1500} /></Field>
          <Field label="Booking date"><Input type="date" name="date" defaultValue={today} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Units already sold (FY)"><Input type="number" name="priorUnits" min={0} defaultValue={0} /></Field>
            <Field label="Value already sold (₹)"><Input type="number" name="priorValue" min={0} defaultValue={0} /></Field>
          </div>
          <Button type="submit" disabled={pending} className="w-full">{pending ? "Calculating…" : "Calculate"}</Button>
        </form>
      </Card>
      <div>
        {!state && <p className="rounded-2xl border border-dashed border-border p-8 text-sm text-muted">Enter a sale to see exactly how commission would be calculated, step by step, under the rule that would apply.</p>}
        {state && !state.ok && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{state.error}</p>}
        {state?.ok && !state.data!.ruleName && <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">No rule applies to this sale — it would earn no commission.</p>}
        {state?.ok && state.data!.ruleName && (
          <Card className="p-5">
            <p className="text-sm text-muted">Rule applied</p>
            <p className="font-display text-xl">{state.data!.ruleName} <Badge tone="gold">{state.data!.scope?.replace("_", " ")}</Badge></p>
            <p className="mt-2 text-sm">Total commission to the selling associate: <b>{formatINR(state.data!.full, { decimals: true })}</b></p>
            <ol className="mt-4 space-y-3">
              {state.data!.steps.filter((s) => s.entries.length).map((s, i) => (
                <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm">
                  <p className="font-medium">{s.label}{s.paid ? ` — ${formatINR(s.paid)} collected` : ""}</p>
                  {s.entries.map((en, j) => <p key={j} className="mt-1 text-xs text-muted"><b className="text-foreground">{en.who}: {formatINR(en.amount, { decimals: true })}</b> — {en.explanation}</p>)}
                </li>
              ))}
            </ol>
            {!state.data!.multiLevel && <p className="mt-3 text-xs text-muted">Multi-level is off, so no upline overrides are shown.</p>}
          </Card>
        )}
      </div>
    </div>
  );
}
