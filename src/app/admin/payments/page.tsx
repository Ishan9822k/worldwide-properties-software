import Link from "next/link";
import { FileText } from "lucide-react";
import { listOverdue, listPayments } from "@/data/queries";
import { Badge, EmptyState, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";
import { Pagination, pageParam } from "@/components/list-controls";
import { staffActor } from "@/lib/page-actor";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const sp = await searchParams;
  const actor = await staffActor();
  const overdueTab = sp.tab === "overdue";
  const page = pageParam(sp.page);
  const tabs = (
    <div className="mb-4 flex gap-2" role="tablist">
      {[["", "All payments"], ["overdue", "Overdue instalments"]].map(([v, l]) => (
        <Link key={v} href={v ? `/admin/payments?tab=${v}` : "/admin/payments"} role="tab" aria-selected={(sp.tab ?? "") === v}
          className={`rounded-full border px-3 py-1 text-xs font-medium ${(sp.tab ?? "") === v ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2"}`}>{l}</Link>
      ))}
    </div>
  );

  if (overdueTab) {
    const rows = await listOverdue(actor);
    const today = Date.now();
    return (
      <>
        <PageHeader title="Payments" subtitle="Instalments past their due date — oldest first." />
        {tabs}
        {rows.length === 0 ? <EmptyState title="Nothing overdue" hint="Every instalment is on time." /> : (
          <Table>
            <thead><tr><Th>Customer</Th><Th>Booking</Th><Th>Milestone</Th><Th>Due date</Th><Th>Days late</Th><Th className="text-right">Amount due</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td><span className="font-medium">{r.customer}</span><div className="text-xs text-muted">{r.phone}</div></Td>
                  <Td><Link className="hover:underline" href={`/admin/bookings/${r.bookingId}`}>{r.bookingNo}</Link></Td>
                  <Td>{r.label}</Td><Td>{formatDate(r.dueDate)}</Td>
                  <Td><Badge tone="danger">{Math.max(1, Math.floor((today - new Date(`${r.dueDate}T00:00:00+05:30`).getTime()) / 86400000))} days</Badge></Td>
                  <Td className="text-right tabular-nums font-medium">{formatINR(r.due)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </>
    );
  }

  const { rows, total } = await listPayments(actor, { page });
  return (
    <>
      <PageHeader title="Payments" subtitle="Every receipt issued, newest first." />
      {tabs}
      {rows.length === 0 ? <EmptyState title="No payments yet" /> : (
        <Table>
          <thead><tr><Th>Receipt</Th><Th>Date</Th><Th>Customer</Th><Th>Booking</Th><Th>Mode</Th><Th className="text-right">Amount</Th><Th>Status</Th><Th><span className="sr-only">Receipt</span></Th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.status === "reversed" ? "opacity-60" : ""}>
                <Td className="font-medium">{p.receiptNo}</Td><Td>{formatDate(p.paidOn)}</Td><Td>{p.customer}</Td>
                <Td><Link className="hover:underline" href={`/admin/bookings/${p.bookingId}`}>{p.bookingNo}</Link></Td>
                <Td className="uppercase">{p.mode.replace("_", " ")}</Td>
                <Td className="text-right tabular-nums">{formatINR(p.amount)}</Td><Td><StatusBadge status={p.status} /></Td>
                <Td><Link href={`/admin/receipts/${p.id}`} target="_blank" aria-label={`Open receipt ${p.receiptNo}`} className="text-accent"><FileText className="size-4" /></Link></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} total={total} basePath="/admin/payments" />
    </>
  );
}
