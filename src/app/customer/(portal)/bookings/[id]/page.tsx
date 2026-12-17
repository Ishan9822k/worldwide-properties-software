import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { customerBooking } from "@/data/customer-portal";
import { DomainError } from "@/data/common";
import { Card, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { formatArea, formatDate, todayIST } from "@/lib/format";
import { translator } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function CustomerBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession({ role: "customer" });
  const t = translator(s.language);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d;
  try { d = await customerBooking({ id: s.userId, role: "customer", name: s.name }, id); } catch (e) { if (e instanceof DomainError) notFound(); throw e; }
  const live = d.payments.filter((p) => p.status === "received");
  return (
    <>
      <h1 className="text-3xl font-semibold">{d.project.name} · {d.unit.unitNo}</h1>
      <p className="mb-1 mt-1 text-sm text-muted">{d.booking.bookingNo} · {formatDate(d.booking.bookingDate)} · {formatArea(d.unit.area, d.unit.areaUnit)}</p>
      <p className="mb-6 flex items-center gap-2 text-sm"><StatusBadge status={d.booking.status} /> <span>{t("c.total")}: <b>{formatINR(d.booking.totalPrice)}</b></span></p>
      <h2 className="mb-2 text-xl">{t("c.schedule")}</h2>
      <div className="mb-8 space-y-2">{d.installments.map((i) => { const late = i.dueDate < todayIST() && ["pending", "partial"].includes(i.status); return (
        <Card key={i.id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{i.label}</p><p className={`text-xs ${late ? "text-danger" : "text-muted"}`}>{t("c.due")} {formatDate(i.dueDate)}{late ? ` · ${t("c.overdue")}` : ""}</p></div>
          <div className="text-right"><p className="font-medium tabular-nums">{formatINR(i.amount)}</p><StatusBadge status={i.status} /></div></Card>); })}</div>
      <h2 className="mb-2 text-xl">{t("c.receipts")}</h2>
      {live.length === 0 ? <p className="text-sm text-muted">—</p> : <div className="space-y-2">{live.map((p) => (
        <Card key={p.id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{p.receiptNo}</p><p className="text-xs text-muted">{formatDate(p.paidOn)} · {p.mode.replace("_", " ")}</p></div>
          <div className="text-right"><p className="font-medium tabular-nums">{formatINR(p.amount)}</p><a href={`/customer/receipts/${p.id}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-accent"><Download className="size-3" aria-hidden />{t("c.download")}</a></div></Card>))}</div>}
    </>
  );
}
