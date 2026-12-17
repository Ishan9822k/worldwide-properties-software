import Link from "next/link";
import { getDb, schema } from "@/db";
import { associateSelect } from "@/data/associates";
import { getCommissionSettings, listEntries, loadRules, payableByAssociate, payoutsFor, balances } from "@/data/commission";
import { listProjects } from "@/data/queries";
import { EntriesTable, PayoutForm, RuleForm, RulesList, SettingsForm, Simulator, type RuleDefaults, type RuleRow } from "@/components/commission-ui";
import { EmptyState, PageHeader, StatCard, Table, Td, Th } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDate, todayIST } from "@/lib/format";
import type { Rule } from "@/lib/commission";

export const metadata = { title: "Commission" };
export const dynamic = "force-dynamic";

const TABS = [["entries", "Entries"], ["payouts", "Payouts"], ["rules", "Rules"], ["simulator", "Simulator"], ["settings", "Settings"]] as const;

function describe(r: Rule): string {
  const inr = (p: number) => formatINR(p);
  switch (r.calcType) {
    case "percent": return `${(r.value ?? 0) / 100}% of price`;
    case "fixed_unit": return `${inr(r.value ?? 0)} per unit`;
    case "fixed_area": return `${inr(r.value ?? 0)} per area unit`;
    case "slab": return `Slab (${r.slabBasis}, ${r.slabMode}): ${(r.slabs ?? []).map((t) => `${r.slabBasis === "value" ? inr(t.from) : t.from}${t.to === null ? "+" : `–${r.slabBasis === "value" ? inr(t.to) : t.to}`} @ ${t.bps / 100}%`).join(", ")}`;
  }
}

export default async function CommissionPage({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string; edit?: string; new?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession({ staff: true });
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "entries";
  const canManage = can(s.role, "commission.manage");
  const canPay = can(s.role, "payouts.manage");
  const db = await getDb();
  const today = todayIST();
  if ((tab === "rules" || tab === "simulator" || tab === "settings") && !canManage) return <EmptyState title="Admins only" hint="Commission rules and settings are managed by an administrator." />;

  let body: React.ReactNode = null;
  if (tab === "entries") {
    const [rows, bal] = await Promise.all([listEntries({ status: sp.status }), balances(db)]);
    body = (
      <>
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Awaiting approval" value={formatINR(bal.earned)} /><StatCard label="Payable" value={formatINR(bal.payable)} />
          <StatCard label="Paid out" value={formatINR(bal.paid)} tone="success" /><StatCard label="On hold" value={formatINR(bal.held)} />
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {["", "earned", "payable", "held", "paid", "reversed"].map((v) => (
            <Link key={v} href={`/admin/commission${v ? `?status=${v}` : ""}`} className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${(sp.status ?? "") === v ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2"}`}>{v === "earned" ? "awaiting approval" : v || "all"}</Link>
          ))}
        </div>
        {rows.length === 0 ? <EmptyState title="No commission entries" hint="Entries appear automatically when a booking or payment is recorded for an associate's customer under an active rule." />
          : <EntriesTable canApprove={canPay} rows={rows.map((r) => ({ ...r, at: r.at.toISOString() }))} />}
      </>
    );
  } else if (tab === "payouts") {
    const [pays, payable, assocs] = await Promise.all([payoutsFor(db), payableByAssociate(db), associateSelect()]);
    body = (
      <div className="space-y-8">
        {canPay && <PayoutForm today={today} associates={assocs.map((a) => ({ ...a, payable: payable.get(a.id) ?? 0 })).filter((a) => a.payable !== 0)} />}
        {pays.length === 0 ? <EmptyState title="No payouts yet" /> : (
          <Table><thead><tr><Th>Voucher</Th><Th>Associate</Th><Th>Date</Th><Th className="text-right">Gross</Th><Th className="text-right">TDS</Th><Th className="text-right">Net</Th><Th><span className="sr-only">PDF</span></Th></tr></thead>
            <tbody>{pays.map(({ p, name, code }) => <tr key={p.id} className={sp.new === p.id ? "bg-success-soft/50" : ""}><Td className="font-medium">{p.voucherNo}</Td><Td>{name}<div className="text-xs text-muted">{code}</div></Td><Td>{formatDate(p.paidOn)}</Td>
              <Td className="text-right tabular-nums">{formatINR(p.grossAmount, { decimals: true })}</Td><Td className="text-right tabular-nums">{formatINR(p.tdsAmount, { decimals: true })}</Td><Td className="text-right tabular-nums font-medium">{formatINR(p.netAmount, { decimals: true })}</Td>
              <Td><a href={`/admin/vouchers/${p.id}`} target="_blank" className="text-xs font-medium text-accent hover:underline">Voucher PDF</a></Td></tr>)}</tbody></Table>
        )}
      </div>
    );
  } else if (tab === "rules") {
    const [rules, projects, assocs] = await Promise.all([loadRules(db), listProjects(), associateSelect()]);
    const pName = new Map(projects.map((p) => [p.id, p.name])); const aName = new Map(assocs.map((a) => [a.id, `${a.name} (${a.code})`]));
    const rows: RuleRow[] = rules.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1)).map((r) => ({
      id: r.id, name: r.name, scope: r.scope, scopeLabel: r.scope === "global" ? "Everything" : r.scope === "project" ? pName.get(r.scopeRef ?? "") ?? "?" : r.scope === "associate" ? aName.get(r.scopeRef ?? "") ?? "?" : r.scopeRef ?? "",
      calc: describe(r), trigger: r.trigger === "milestone" ? `milestone (${(r.milestones ?? []).join("/")}%)` : r.trigger, from: r.effectiveFrom, to: r.effectiveTo ?? null, isActive: r.isActive, overrides: (r.levelOverrides ?? []).map((b) => `${b / 100}%`).join(", "),
    }));
    const edit = rules.find((r) => r.id === sp.edit);
    const d: RuleDefaults = edit ? {
      id: edit.id, name: edit.name, scope: edit.scope, scopeRef: edit.scopeRef ?? undefined, calcType: edit.calcType, trigger: edit.trigger, effectiveFrom: today,
      value: edit.calcType === "percent" ? String((edit.value ?? 0) / 100) : edit.value ? String(edit.value / 100) : undefined, slabBasis: edit.slabBasis ?? undefined, slabMode: edit.slabMode ?? undefined,
      slabs: edit.slabs?.map((t) => { const k = edit.slabBasis === "value" ? 100 : 1; return `${t.from / k}-${t.to === null ? "" : t.to / k} : ${t.bps / 100}`; }).join("\n"),
      milestones: edit.milestones?.join(", "), levelOverrides: edit.levelOverrides?.map((b) => b / 100).join(", "),
    } : { effectiveFrom: today };
    body = (<div className="space-y-8">{rows.length === 0 ? <EmptyState title="No rules yet" hint="Without a rule, no commission is earned. Create a default (global) rule below." /> : <RulesList rules={rows} canManage={canManage} onEditId={sp.edit} />}
      <RuleForm key={sp.edit ?? "new"} projects={projects.map((p) => ({ id: p.id, name: p.name }))} associates={assocs} d={d} /></div>);
  } else if (tab === "simulator") {
    const [projects, assocs] = await Promise.all([listProjects(), associateSelect()]);
    body = <Simulator today={today} projects={projects.map((p) => ({ id: p.id, name: p.name }))} associates={assocs} />;
  } else {
    body = <SettingsForm s={await getCommissionSettings(db)} />;
  }
  void schema;
  return (
    <>
      <PageHeader title="Commission" subtitle="Rules, approvals, payouts and statements." />
      <div className="mb-6 flex flex-wrap gap-2" role="tablist">
        {TABS.filter(([k]) => canManage || k === "entries" || k === "payouts").map(([k, l]) => (
          <Link key={k} href={`/admin/commission?tab=${k}`} role="tab" aria-selected={tab === k} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === k ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2"}`}>{l}</Link>
        ))}
      </div>
      {body}
    </>
  );
}
