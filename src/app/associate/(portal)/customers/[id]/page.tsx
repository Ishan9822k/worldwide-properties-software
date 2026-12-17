import { notFound } from "next/navigation";
import { getCustomer } from "@/data/queries";
import { Card, StatCard, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function MyCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession({ role: "associate" });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await getCustomer({ id: s.userId, role: "associate", name: s.name }, id); // someone else's customer → null → 404
  if (!d) notFound();
  const live = d.bookings.filter((b) => b.status !== "cancelled");
  const inv = live.reduce((a, b) => a + b.total_price, 0), paid = live.reduce((a, b) => a + b.paid, 0);
  return (
    <>
      <h1 className="text-3xl font-semibold">{d.customer.name}</h1><p className="mb-6 text-sm text-muted">{d.customer.phone}</p>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3"><StatCard label="Invested" value={formatINR(inv)} /><StatCard label="Paid" value={formatINR(paid)} tone="success" /><StatCard label="Pending" value={formatINR(Math.max(0, inv - paid))} /></div>
      <h2 className="mb-2 text-xl">Bookings</h2>
      {d.bookings.length === 0 ? <p className="text-sm text-muted">No bookings yet. Ask the admin team to book a unit for this customer.</p> : d.bookings.map((b) => (
        <Card key={b.id} className="mb-3 p-4 text-sm"><div className="flex justify-between"><b>{b.project_name} · {b.unit_no}</b><StatusBadge status={b.status} /></div><p className="text-xs text-muted">{b.booking_no} · {formatDate(b.booking_date)}</p><p className="mt-1">Paid {formatINR(b.paid)} of {formatINR(b.total_price)}</p></Card>))}
    </>
  );
}
