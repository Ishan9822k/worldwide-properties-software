import Link from "next/link";
import { Plus } from "lucide-react";
import { listBookings } from "@/data/queries";
import { buttonClass, EmptyState, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";
import { Pagination, SearchBar, pageParam } from "@/components/list-controls";
import { staffActor } from "@/lib/page-actor";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Bookings" };
export const dynamic = "force-dynamic";

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string }> }) {
  const sp = await searchParams;
  const actor = await staffActor();
  const s = await requireSession({ staff: true });
  const page = pageParam(sp.page);
  const { rows, total } = await listBookings(actor, { q: sp.q, page, status: sp.status });
  return (
    <>
      <PageHeader title="Bookings" subtitle="Every unit sold, with payment progress."
        actions={can(s.role, "bookings.write") && <Link href="/admin/bookings/new" className={buttonClass()}><Plus className="size-4" /> New booking</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBar q={sp.q} placeholder="Search customer, booking or unit" hidden={{ status: sp.status }} />
        {["", "active", "completed", "cancelled"].map((v) => (
          <Link key={v} href={`/admin/bookings?${new URLSearchParams({ ...(v ? { status: v } : {}), ...(sp.q ? { q: sp.q } : {}) })}`}
            className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${(sp.status ?? "") === v ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2"}`}>{v || "All"}</Link>
        ))}
      </div>
      {rows.length === 0 ? <EmptyState title="No bookings found" /> : (
        <Table>
          <thead><tr><Th>Booking</Th><Th>Customer</Th><Th>Unit</Th><Th className="text-right">Price</Th><Th>Progress</Th><Th>Status</Th></tr></thead>
          <tbody>
            {rows.map((b) => {
              const pct = b.total ? Math.min(100, Math.round((b.paid / b.total) * 100)) : 0;
              return (
                <tr key={b.id} className="hover:bg-surface-2/60">
                  <Td><Link href={`/admin/bookings/${b.id}`} className="font-medium hover:underline">{b.bookingNo}</Link><div className="text-xs text-muted">{formatDate(b.date)}</div></Td>
                  <Td>{b.customer}</Td>
                  <Td>{b.project} · {b.unitNo}</Td>
                  <Td className="text-right tabular-nums">{formatINR(b.total)}</Td>
                  <Td className="min-w-32"><div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div><span className="text-xs text-muted">{pct}% · {formatINR(b.paid)}</span></Td>
                  <Td><StatusBadge status={b.status} /></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <Pagination page={page} total={total} basePath="/admin/bookings" params={{ q: sp.q, status: sp.status }} />
    </>
  );
}
