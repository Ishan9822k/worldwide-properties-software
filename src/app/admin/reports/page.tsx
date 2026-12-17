import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { buildReport, isReportKey, REPORTS, type ReportKey } from "@/data/reports";
import { EmptyState, PageHeader, Table, Td, Th, Input, Button, cn } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { fmtCell } from "@/lib/report-export";
import { todayIST } from "@/lib/format";

export const metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

function fyStart(): string {
  const t = todayIST(); const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7));
  return `${m >= 4 ? y : y - 1}-04-01`;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ report?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession({ staff: true });
  if (!can(s.role, "reports.read")) redirect("/admin");
  const key: ReportKey = sp.report && isReportKey(sp.report) ? sp.report : "sales_by_project";
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const from = sp.from && re.test(sp.from) ? sp.from : fyStart();
  const to = sp.to && re.test(sp.to) ? sp.to : todayIST();
  const r = await buildReport({ id: s.userId, role: s.role, name: s.name }, key, { from, to });
  const qs = (f: string) => `/admin/reports/export?report=${key}&from=${from}&to=${to}&format=${f}`;
  return (
    <>
      <PageHeader title="Reports" subtitle="Live figures from the ledger. Export any report to Excel or PDF." />
      <nav aria-label="Reports" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(REPORTS) as ReportKey[]).map((k) => (
          <Link key={k} href={`/admin/reports?report=${k}&from=${from}&to=${to}`} className={cn("rounded-full border px-3 py-1.5 text-sm", k === key ? "border-accent bg-accent text-primary" : "border-border")}>{REPORTS[k]}</Link>
        ))}
      </nav>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="report" value={key} />
        <label className="text-xs text-muted">From<Input type="date" name="from" defaultValue={from} className="mt-1" /></label>
        <label className="text-xs text-muted">To<Input type="date" name="to" defaultValue={to} className="mt-1" /></label>
        <Button type="submit" variant="outline">Apply</Button>
        <span className="ml-auto flex gap-2">
          <a href={qs("xlsx")} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm"><Download className="size-4" /> Excel</a>
          <a href={qs("pdf")} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm"><Download className="size-4" /> PDF</a>
        </span>
      </form>
      <p className="mb-3 text-sm text-muted">{r.description}</p>
      {r.rows.length === 0 ? <EmptyState title="No data for this period" /> : (
        <Table>
          <thead><tr>{r.columns.map((c) => <Th key={c.key} className={c.type !== "text" ? "text-right" : ""}>{c.label}</Th>)}</tr></thead>
          <tbody>
            {r.rows.map((row, i) => <tr key={i}>{r.columns.map((c) => <Td key={c.key} className={c.type !== "text" ? "text-right tabular-nums" : ""}>{fmtCell({ ...c }, row[c.key]).replace(/^/, c.type === "money" ? "₹" : "")}</Td>)}</tr>)}
            {r.totals && <tr className="font-semibold">{r.columns.map((c, i) => <Td key={c.key} className={c.type !== "text" ? "text-right tabular-nums" : ""}>{i === 0 ? "Total" : c.key in r.totals! ? fmtCell(c, r.totals![c.key]).replace(/^/, c.type === "money" ? "₹" : "") : ""}</Td>)}</tr>}
          </tbody>
        </Table>
      )}
    </>
  );
}
