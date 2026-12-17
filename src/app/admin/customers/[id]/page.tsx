import Link from "next/link";
import { notFound } from "next/navigation";
import { getCustomer } from "@/data/queries";
import { Badge, Card, PageHeader, StatCard, StatusBadge, Table, Td, Th } from "@/components/ui";
import { CustomerAccess } from "@/components/crm-forms";
import { can } from "@/lib/rbac";
import { staffActor } from "@/lib/page-actor";
import { formatINR } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await staffActor();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await getCustomer(actor, id);
  if (!d) notFound();
  const invested = d.bookings.filter((b) => b.status !== "cancelled").reduce((a, b) => a + b.total_price, 0);
  const paid = d.bookings.filter((b) => b.status !== "cancelled").reduce((a, b) => a + b.paid, 0);
  const c = d.customer;
  return (
    <>
      <PageHeader title={c.name} subtitle={`${c.phone}${c.email ? ` · ${c.email}` : ""}`}
        actions={d.associate ? <Badge tone="gold">Brought by {d.associate.name} · {d.associate.code}</Badge> : <Badge>Direct customer</Badge>} />
      {can(actor.role, "users.manage") && <CustomerAccess customerId={c.id} hasAccess={!!c.userId} hasEmail={!!c.email} />}
      <div className="mb-6 grid grid-cols-3 gap-4">
        <StatCard label="Invested" value={formatINR(invested)} />
        <StatCard label="Paid" value={formatINR(paid)} tone="success" />
        <StatCard label="Pending" value={formatINR(Math.max(0, invested - paid))} tone={invested > paid ? "danger" : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="mb-3 text-xl">Bookings</h2>
          {d.bookings.length === 0 ? <p className="text-sm text-muted">No bookings yet.</p> : (
            <Table>
              <thead><tr><Th>Booking</Th><Th>Unit</Th><Th className="text-right">Price</Th><Th className="text-right">Paid</Th><Th>Status</Th></tr></thead>
              <tbody>
                {d.bookings.map((b) => (
                  <tr key={b.id}>
                    <Td><Link className="font-medium hover:underline" href={`/admin/bookings/${b.id}`}>{b.booking_no}</Link><div className="text-xs text-muted">{formatDate(b.booking_date)}</div></Td>
                    <Td>{b.project_name} · {b.unit_no}</Td>
                    <Td className="text-right tabular-nums">{formatINR(b.total_price)}</Td>
                    <Td className="text-right tabular-nums">{formatINR(b.paid)}</Td>
                    <Td><StatusBadge status={b.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
        <Card className="p-5">
          <h2 className="mb-4 text-xl">Timeline</h2>
          <ol className="relative space-y-4 border-l border-border pl-5">
            {d.timeline.map((t, i) => (
              <li key={i} className="text-sm">
                <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-accent" />
                <p>{t.label}</p>
                <p className="text-xs text-muted">{formatDateTime(t.at)}{t.amount !== null ? ` · ${formatINR(t.amount)}` : ""}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
