import { Download } from "lucide-react";
import { customerPayments } from "@/data/customer-portal";
import { Card, EmptyState, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { translator } from "@/lib/i18n";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function CustomerPayments() {
  const s = await requireSession({ role: "customer" });
  const t = translator(s.language);
  const rows = await customerPayments({ id: s.userId, role: "customer", name: s.name });
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">{t("nav.payments")}</h1>
      {rows.length === 0 ? <EmptyState title="—" /> : <div className="space-y-2">{rows.map((p) => (
        <Card key={p.id} className={`flex items-center justify-between gap-3 p-3 text-sm ${p.status === "reversed" ? "opacity-60" : ""}`}><div><p className="font-medium">{p.receiptNo}</p><p className="text-xs text-muted">{formatDate(p.paidOn)} · {p.bookingNo} · {p.mode.replace("_", " ")}</p></div>
          <div className="text-right"><p className="font-medium tabular-nums">{formatINR(p.amount)}</p>{p.status === "reversed" ? <StatusBadge status="reversed" /> : <a href={`/customer/receipts/${p.id}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-accent"><Download className="size-3" aria-hidden />{t("c.download")}</a>}</div></Card>))}</div>}
    </>
  );
}
