import Link from "next/link";
import { homeStats } from "@/data/portal";
import { Card, StatCard } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR, formatINRCompact } from "@/lib/money";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function AssociateHome() {
  const s = await requireSession({ role: "associate" });
  const h = await homeStats({ id: s.userId, role: "associate", name: s.name });
  return (
    <>
      <h1 className="text-3xl font-semibold">Hello, {s.name.split(" ")[0]}</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Here&apos;s how you&apos;re doing.</p>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard label="My sales" value={formatINRCompact(h.value)} sub={`${h.deals} bookings`} />
        <StatCard label="My customers" value={String(h.customers)} />
        <StatCard label="Commission payable" value={formatINR(h.balance.payable)} tone="success" sub={h.balance.earned ? `${formatINR(h.balance.earned)} awaiting approval` : undefined} />
        <StatCard label="Commission paid" value={formatINR(h.balance.paid)} />
      </div>
      {h.followUps > 0 && <Link href="/associate/leads" className="mb-3 block rounded-2xl bg-warning-soft p-4 text-sm text-warning"><b>{h.followUps}</b> follow-up{h.followUps > 1 ? "s" : ""} due today or overdue →</Link>}
      {h.overdueCount > 0 && <Link href="/associate/customers" className="mb-3 block rounded-2xl bg-danger-soft p-4 text-sm text-danger"><b>{h.overdueCount}</b> of your customers&apos; instalments are overdue ({formatINR(h.overdueAmount)})</Link>}
      <Card className="mt-4 p-4"><p className="mb-3 text-sm font-medium">Quick actions</p>
        <div className="grid grid-cols-2 gap-3 text-center text-sm font-medium"><Link href="/associate/leads" className="rounded-xl bg-primary px-3 py-3 text-primary-fg">+ Add lead</Link><Link href="/associate/customers/new" className="rounded-xl border border-border px-3 py-3">+ Add customer</Link></div></Card>
    </>
  );
}
