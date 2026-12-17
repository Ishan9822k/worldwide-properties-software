import { redirect } from "next/navigation";
import { listAudit } from "@/data/queries";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { Pagination, SearchBar, pageParam } from "@/components/list-controls";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession({ staff: true });
  if (!can(s.role, "audit.read")) redirect("/admin");
  const page = pageParam(sp.page);
  const { rows, total } = await listAudit({ q: sp.q, page });
  return (
    <>
      <PageHeader title="Audit log" subtitle="An immutable record of every change to money, status and records." />
      <div className="mb-4"><SearchBar q={sp.q} placeholder="Filter by action or user" /></div>
      {rows.length === 0 ? <EmptyState title="No entries" /> : (
        <Table>
          <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Entity</Th><Th>Details</Th><Th>IP</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap">{formatDateTime(r.at)}</Td><Td>{r.actorName ?? "System"}</Td>
                <Td className="font-medium">{r.action}</Td><Td className="text-muted">{r.entity}</Td>
                <Td className="max-w-sm"><details><summary className="cursor-pointer text-xs text-accent">View change</summary><pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-surface-2 p-2 text-[11px]">{JSON.stringify({ before: r.before, after: r.after }, null, 1)}</pre></details></Td>
                <Td className="text-xs text-muted">{r.ip ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} total={total} basePath="/admin/audit" params={{ q: sp.q }} />
    </>
  );
}
