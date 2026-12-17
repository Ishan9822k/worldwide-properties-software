import Link from "next/link";
import { customerHome } from "@/data/customer-portal";
import { Badge, Card, EmptyState, StatCard, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { formatDate, todayIST } from "@/lib/format";
import { translator } from "@/lib/i18n";

export const metadata = { title: "My property" };
export const dynamic = "force-dynamic";

export default async function CustomerHome() {
  const s = await requireSession({ role: "customer" });
  const t = translator(s.language);
  const d = await customerHome({ id: s.userId, role: "customer", name: s.name });
  const live = d.bookings.filter((b) => b.status !== "cancelled");
  const total = live.reduce((a, b) => a + b.total, 0), paid = live.reduce((a, b) => a + b.paid, 0);
  return (
    <>
      <h1 className="text-3xl font-semibold">{t("c.hello")}, {d.customer.name.split(" ")[0]}</h1>
      <p className="mb-6 mt-1 text-sm text-muted">{t("c.yourProperty")}</p>
      {d.bookings.length === 0 ? <EmptyState title={t("c.noBookings")} /> : (<>
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3"><StatCard label={t("c.total")} value={formatINR(total)} /><StatCard label={t("c.paid")} value={formatINR(paid)} tone="success" /><StatCard label={t("c.pending")} value={formatINR(Math.max(0, total - paid))} /></div>
        {d.upcoming.length > 0 && (<section className="mb-6"><h2 className="mb-2 text-xl">{t("c.nextDue")}</h2>
          <div className="space-y-2">{d.upcoming.map((u, i) => { const late = u.due < todayIST(); return (
            <Card key={i} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{u.label}</p><p className="text-xs text-muted">{u.bookingNo} · {t("c.due")} {formatDate(u.due)}</p></div>
              <div className="text-right"><p className="font-medium tabular-nums">{formatINR(u.left)}</p>{late && <Badge tone="danger">{t("c.overdue")}</Badge>}</div></Card>); })}</div></section>)}
        <div className="space-y-3">{d.bookings.map((b) => (
          <Link key={b.id} href={`/customer/bookings/${b.id}`} className="block"><Card className="p-4"><div className="flex items-start justify-between gap-2"><div><p className="font-display text-xl">{b.project} · {b.unitNo}</p><p className="text-xs text-muted">{b.bookingNo} · {formatDate(b.bookingDate)}</p></div><StatusBadge status={b.status} /></div>
            <p className="mt-3 text-sm">{t("c.paid")} {formatINR(b.paid)} / {formatINR(b.total)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((b.paid / Math.max(1, b.total)) * 100)}><div className="h-full bg-accent" style={{ width: `${Math.min(100, (b.paid / Math.max(1, b.total)) * 100)}%` }} /></div></Card></Link>))}</div></>)}
    </>
  );
}
