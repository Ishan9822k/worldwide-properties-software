import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { getBookingDetail } from "@/data/sales";
import { DomainError } from "@/data/common";
import { Badge, Card, PageHeader, StatCard, StatusBadge, Table, Td, Th } from "@/components/ui";
import { CancelBooking, RecordPayment, ReversePayment } from "@/components/booking-actions";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDate, todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession({ staff: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d;
  try { d = await getBookingDetail({ id: s.userId, role: s.role, name: s.name }, id); }
  catch (e) { if (e instanceof DomainError) notFound(); throw e; }
  const { booking: b, customer, unit, project, installments, payments } = d;
  const today = todayIST();
  const paid = payments.filter((p) => p.status === "received").reduce((a, p) => a + p.amount, 0);
  const open = installments.filter((i) => i.status === "pending" || i.status === "partial");
  const outstanding = open.reduce((a, i) => a + i.amount - i.paidAmount, 0);
  const live = b.status !== "cancelled";
  return (
    <>
      <PageHeader title={b.bookingNo} subtitle={`${project.name} · Unit ${unit.unitNo} · ${customer.name}`} actions={<StatusBadge status={b.status} />} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Price" value={formatINR(b.totalPrice)} sub={b.discount ? `after ${formatINR(b.discount)} discount` : undefined} />
        <StatCard label="Paid" value={formatINR(paid)} tone="success" />
        <StatCard label="Outstanding" value={formatINR(live ? outstanding : 0)} tone={outstanding > 0 && live ? "danger" : undefined} />
        <StatCard label="Booked on" value={formatDate(b.bookingDate)} sub={b.associateId ? "via associate" : "direct"} />
      </div>
      {b.status === "cancelled" && (
        <Card className="mb-6 border-danger/40 bg-danger-soft p-4 text-sm text-danger">
          Cancelled on {formatDate(b.cancelledAt)} — {b.cancelReason}. Charges {formatINR(b.cancellationCharges ?? 0)}, refund {formatINR(b.refundAmount ?? 0)}.
        </Card>
      )}
      <h2 className="mb-3 text-xl">Instalment schedule</h2>
      <Table className="mb-8">
        <thead><tr><Th>#</Th><Th>Milestone</Th><Th>Due</Th><Th className="text-right">Amount</Th><Th className="text-right">Paid</Th><Th>Status</Th></tr></thead>
        <tbody>
          {installments.map((i) => {
            const overdue = (i.status === "pending" || i.status === "partial") && i.dueDate < today && live;
            return (
              <tr key={i.id} className={overdue ? "bg-danger-soft/50" : ""}>
                <Td>{i.seq}</Td><Td>{i.label}</Td>
                <Td>{formatDate(i.dueDate)} {overdue && <Badge tone="danger">overdue</Badge>}</Td>
                <Td className="text-right tabular-nums">{formatINR(i.amount)}</Td>
                <Td className="text-right tabular-nums">{formatINR(i.paidAmount)}</Td>
                <Td><StatusBadge status={i.status} /></Td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      <h2 className="mb-3 text-xl">Payments</h2>
      {payments.length === 0 ? <p className="mb-8 text-sm text-muted">No payments recorded yet.</p> : (
        <Table className="mb-8">
          <thead><tr><Th>Receipt</Th><Th>Date</Th><Th>Mode</Th><Th>Reference</Th><Th className="text-right">Amount</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className={p.status === "reversed" ? "opacity-60" : ""}>
                <Td className="font-medium">{p.receiptNo}</Td><Td>{formatDate(p.paidOn)}</Td><Td className="uppercase">{p.mode.replace("_", " ")}</Td>
                <Td>{p.referenceNo ?? "—"}{p.reversalReason && <div className="text-xs text-danger">Reversed: {p.reversalReason}</div>}</Td>
                <Td className="text-right tabular-nums">{formatINR(p.amount)}</Td><Td><StatusBadge status={p.status} /></Td>
                <Td className="whitespace-nowrap text-right">
                  <Link href={`/admin/receipts/${p.id}`} target="_blank" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"><FileText className="size-3.5" /> PDF</Link>
                  {p.status === "received" && can(s.role, "payments.reverse") && <ReversePayment paymentId={p.id} receiptNo={p.receiptNo} />}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {live && b.status !== "completed" && can(s.role, "payments.write") && outstanding > 0 && (
        <div className="mb-8"><RecordPayment bookingId={b.id} outstanding={outstanding} today={today} installments={open.map((i) => ({ id: i.id, label: i.label, due: i.amount - i.paidAmount }))} /></div>
      )}
      {live && can(s.role, "bookings.cancel") && <CancelBooking bookingId={b.id} paid={paid} />}
    </>
  );
}
