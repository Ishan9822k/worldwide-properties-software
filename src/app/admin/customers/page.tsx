import Link from "next/link";
import { Plus } from "lucide-react";
import { listCustomers } from "@/data/queries";
import { Badge, buttonClass, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { Pagination, SearchBar, pageParam } from "@/components/list-controls";
import { staffActor } from "@/lib/page-actor";
import { formatINR } from "@/lib/money";

export const metadata = { title: "Customers" };
export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; source?: string }> }) {
  const sp = await searchParams;
  const actor = await staffActor();
  const page = pageParam(sp.page);
  const { rows, total } = await listCustomers(actor, { q: sp.q, page, source: sp.source });
  return (
    <>
      <PageHeader title="Customers" subtitle="Everyone who has invested or enquired, and who brought them."
        actions={<Link href="/admin/customers/new" className={buttonClass()}><Plus className="size-4" /> Add customer</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBar q={sp.q} placeholder="Search name or phone" hidden={{ source: sp.source }} />
        {[["", "All"], ["associate", "Via associate"], ["direct", "Direct"]].map(([v, l]) => (
          <Link key={v} href={`/admin/customers?${new URLSearchParams({ ...(v ? { source: v } : {}), ...(sp.q ? { q: sp.q } : {}) })}`}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${(sp.source ?? "") === v ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2"}`}>{l}</Link>
        ))}
      </div>
      {rows.length === 0 ? <EmptyState title="No customers found" hint="Try a different search, or add your first customer." /> : (
        <Table>
          <thead><tr><Th>Customer</Th><Th>Source</Th><Th className="text-right">Invested</Th><Th className="text-right">Paid</Th><Th className="text-right">Pending</Th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-2/60">
                <Td><Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link><div className="text-xs text-muted">{c.phone}</div></Td>
                <Td>{c.source === "associate" ? <Badge tone="gold">{c.associateName}</Badge> : <Badge>Direct</Badge>}</Td>
                <Td className="text-right tabular-nums">{formatINR(c.invested)}</Td>
                <Td className="text-right tabular-nums">{formatINR(c.paid)}</Td>
                <Td className="text-right tabular-nums font-medium">{formatINR(Math.max(0, c.invested - c.paid))}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} total={total} basePath="/admin/customers" params={{ q: sp.q, source: sp.source }} />
    </>
  );
}
