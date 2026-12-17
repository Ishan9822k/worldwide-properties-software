import Link from "next/link";
import { Plus } from "lucide-react";
import { listAssociates } from "@/data/associates";
import { Badge, buttonClass, EmptyState, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR, formatINRCompact } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";

export const metadata = { title: "Associates" };
export const dynamic = "force-dynamic";

export default async function AssociatesPage() {
  const s = await requireSession({ staff: true });
  if (!can(s.role, "associates.manage")) redirect("/admin");
  const rows = await listAssociates();
  return (
    <>
      <PageHeader title="Associates" subtitle="Your sales partners, their customers and commission." actions={<span className="flex gap-2"><Link href="/admin/associates/tree" className={buttonClass({ variant: "outline" })}>Hierarchy</Link><Link href="/admin/associates/new" className={buttonClass()}><Plus className="size-4" /> Add associate</Link></span>} />
      {rows.length === 0 ? <EmptyState title="No associates yet" /> : (
        <Table>
          <thead><tr><Th>Associate</Th><Th>Upline</Th><Th className="text-right">Customers</Th><Th className="text-right">Deals</Th><Th className="text-right">Sales</Th><Th className="text-right">Pending</Th><Th className="text-right">Paid</Th><Th>Status</Th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="hover:bg-surface-2/60">
                <Td><Link href={`/admin/associates/${a.id}`} className="font-medium hover:underline">{a.name}</Link><div className="text-xs text-muted"><Badge tone="gold">{a.code}</Badge> {a.phone} · last login {formatDate(a.last_login)}</div></Td>
                <Td className="text-muted">{a.parent_name ?? "—"}</Td>
                <Td className="text-right tabular-nums">{a.customers}</Td><Td className="text-right tabular-nums">{a.deals}</Td>
                <Td className="text-right tabular-nums">{formatINRCompact(a.sales)}</Td>
                <Td className="text-right tabular-nums">{formatINR(a.pending)}</Td><Td className="text-right tabular-nums">{formatINR(a.paid)}</Td>
                <Td><StatusBadge status={a.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
