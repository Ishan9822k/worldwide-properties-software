import Link from "next/link";
import { AlertTriangle, Clock } from "lucide-react";
import { getDashboard } from "@/data/dashboard";
import { balances } from "@/data/commission";
import { getDb } from "@/db";
import { Card, PageHeader, StatCard, EmptyState } from "@/components/ui";
import { CollectionsChart, SalesTrendChart } from "@/components/dashboard-charts";
import { formatINR, formatINRCompact } from "@/lib/money";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const [d, cb] = await Promise.all([getDashboard(), getDb().then((db) => balances(db))]);
  const u = d.units;
  return (
    <>
      <PageHeader title="Dashboard" subtitle="A live view of inventory, collections and sales." />

      {(d.overdueCount > 0 || d.expiringHolds > 0) && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          {d.overdueCount > 0 && (
            <Link href="/admin/payments?tab=overdue" className="flex items-center gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
              <AlertTriangle className="size-5 shrink-0" />
              <span><b>{d.overdueCount}</b> overdue instalments totalling <b>{formatINR(d.overdue)}</b></span>
            </Link>
          )}
          {d.expiringHolds > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
              <Clock className="size-5 shrink-0" /> <span><b>{d.expiringHolds}</b> unit holds expire within 24 hours</span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Projects" value={String(d.projects)} sub={`${u.total} units in total`} />
        <StatCard label="Sold" value={String(u.sold)} sub={`${u.booked} booked · ${u.hold} on hold`} tone="success" />
        <StatCard label="Available" value={String(u.available)} sub={`${u.total ? Math.round((u.available / u.total) * 100) : 0}% of inventory`} />
        <StatCard label="Sales value" value={formatINRCompact(d.salesValue)} sub={`${d.salesCount} active bookings`} />
        <StatCard label="Collected this month" value={formatINRCompact(d.collectionThisMonth)} />
        <StatCard label="Outstanding dues" value={formatINRCompact(d.outstanding)} sub={`${formatINRCompact(d.overdue)} overdue`} tone={d.overdue > 0 ? "danger" : undefined} />
        <StatCard label="New leads (30d)" value={String(d.newLeads)} />
        <StatCard label="Commission payable" value={formatINRCompact(cb.payable)} sub={`${formatINRCompact(cb.earned)} awaiting approval`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-1 text-xl">Collections vs dues</h2>
          <p className="mb-4 text-xs text-muted">Last 6 months, ₹</p>
          <CollectionsChart data={d.trend} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 text-xl">Bookings trend</h2>
          <p className="mb-4 text-xs text-muted">Bookings created per month</p>
          <SalesTrendChart data={d.trend} />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-1">
          <h2 className="mb-4 text-xl">Project progress</h2>
          <ul className="space-y-4">
            {d.perProject.map((p) => (
              <li key={p.name}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{p.name}</span><span className="text-muted">{p.sold + p.booked}/{p.total} · {p.pct}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} sold percentage`}>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${p.pct}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 text-xl">Top associates</h2>
          {d.topAssociates.length === 0 ? <EmptyState title="No associate sales yet" /> : (
            <ol className="space-y-3">
              {d.topAssociates.map((a, i) => (
                <li key={a.code} className="flex items-center gap-3 text-sm">
                  <span className="grid size-7 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{i + 1}</span>
                  <span className="flex-1"><span className="block font-medium">{a.name}</span><span className="text-xs text-muted">{a.code} · {a.deals} deals</span></span>
                  <span className="tabular-nums">{formatINRCompact(a.value)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 text-xl">Recent activity</h2>
          <ul className="space-y-3 text-sm">
            {d.recent.map((r, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span><span className="font-medium">{r.actor_name ?? "System"}</span> <span className="text-muted">· {r.action}</span></span>
                <span className="shrink-0 text-xs text-muted">{formatDateTime(r.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
