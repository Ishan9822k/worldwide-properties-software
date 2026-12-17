import { Download } from "lucide-react";
import { getDb } from "@/db";
import { balances, ledger } from "@/data/commission";
import { myPayouts } from "@/data/portal";
import { Card, EmptyState, StatCard, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const metadata = { title: "My commission" };
export const dynamic = "force-dynamic";

export default async function MyCommission() {
  const s = await requireSession({ role: "associate" });
  const t = translator(s.language);
  const db = await getDb();
  const actor = { id: s.userId, role: "associate" as const, name: s.name };
  const [bal, led, pays] = await Promise.all([balances(db, s.userId), ledger(db, s.userId), myPayouts(actor)]);
  return (
    <>
      <div className="mb-6 flex items-center justify-between"><h1 className="text-3xl font-semibold">{t("commission.title")}</h1><a href="/associate/statement" className="inline-flex items-center gap-1 text-sm font-medium text-accent"><Download className="size-4" /> {t("commission.statement")}</a></div>
      <div className="mb-6 grid grid-cols-2 gap-3">
        <StatCard label="Awaiting approval" value={formatINR(bal.earned)} /><StatCard label="Payable" value={formatINR(bal.payable)} tone="success" />
        <StatCard label="Paid" value={formatINR(bal.paid)} /><StatCard label="On hold" value={formatINR(bal.held)} />
      </div>
      <h2 className="mb-2 text-xl">{t("commission.ledger")}</h2>
      {led.length === 0 ? <EmptyState title="No commission yet" hint="You earn commission as your customers' payments are received." /> : (
        <div className="mb-8 space-y-2">{[...led].reverse().map((r) => (
          <Card key={r.id} className={`p-3 ${r.status === "reversed" ? "opacity-50" : ""}`}>
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{r.customer} · {r.project} {r.unitNo}</p><p className="text-xs text-muted">{formatDate(r.at)} · {r.bookingNo}</p></div>
              <div className="text-right"><p className={`font-medium tabular-nums ${r.amount < 0 ? "text-danger" : ""}`}>{formatINR(r.amount, { decimals: true })}</p><StatusBadge status={r.status === "earned" ? "pending" : r.status} /></div></div>
            {r.explanation && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-xs text-muted"><b>{t("commission.how")}:</b> {r.explanation}</p>}
          </Card>))}</div>)}
      <h2 className="mb-2 text-xl">{t("commission.payouts")}</h2>
      {pays.length === 0 ? <p className="text-sm text-muted">No payouts yet.</p> : pays.map((p) => (
        <Card key={p.id} className="mb-2 flex items-center justify-between p-3 text-sm"><div><p className="font-medium">{p.voucherNo}</p><p className="text-xs text-muted">{formatDate(p.paidOn)} · gross {formatINR(p.grossAmount)} − TDS {formatINR(p.tdsAmount)}</p></div>
          <div className="text-right"><p className="font-medium">{formatINR(p.netAmount, { decimals: true })}</p><a href={`/associate/voucher/${p.id}`} target="_blank" className="text-xs text-accent">Voucher PDF</a></div></Card>))}
    </>
  );
}
