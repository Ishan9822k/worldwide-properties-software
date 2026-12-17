import Link from "next/link";
import { redirect } from "next/navigation";
import { listAssociates } from "@/data/associates";
import { getDb } from "@/db";
import { getCommissionSettings } from "@/data/commission";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINRCompact } from "@/lib/money";

export const metadata = { title: "Associate hierarchy" };
export const dynamic = "force-dynamic";

type Row = Awaited<ReturnType<typeof listAssociates>>[number];

function Node({ a, kids, byParent, depth, seen }: { a: Row; kids: Row[]; byParent: Map<string, Row[]>; depth: number; seen: Set<string> }) {
  seen.add(a.id);
  return (
    <li>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm">
        <Link href={`/admin/associates/${a.id}`} className="font-medium hover:underline">{a.name}</Link><span className="text-xs text-muted">{a.code}</span>
        {a.status !== "active" && <Badge tone="warning">{a.status}</Badge>}
        <span className="ml-auto text-xs text-muted">{a.deals} deals · {formatINRCompact(a.sales)}</span>
      </div>
      {kids.length > 0 && depth < 10 && <ul className="ml-5 mt-2 space-y-2 border-l border-border pl-4">{kids.map((k) => <Node key={k.id} a={k} kids={byParent.get(k.id) ?? []} byParent={byParent} depth={depth + 1} seen={seen} />)}</ul>}
    </li>
  );
}

export default async function TreePage() {
  const s = await requireSession({ staff: true });
  if (!can(s.role, "associates.manage")) redirect("/admin");
  const [rows, cs] = await Promise.all([listAssociates(), getDb().then(getCommissionSettings)]);
  const byParent = new Map<string, Row[]>();
  for (const r of rows) if (r.parent_id) byParent.set(r.parent_id, [...(byParent.get(r.parent_id) ?? []), r]);
  const roots = rows.filter((r) => !r.parent_id);
  const seen = new Set<string>();
  return (
    <>
      <PageHeader title="Associate hierarchy" subtitle={cs.multiLevel ? `Multi-level commission is ON (up to ${cs.maxLevels} levels).` : "Multi-level commission is OFF — the structure is recorded but no override commission is paid. Enable it under Commission → Settings."}
        actions={<Link href="/admin/associates" className="text-sm text-accent">← List view</Link>} />
      {roots.length === 0 ? <EmptyState title="No associates yet" /> : <ul className="space-y-3">{roots.map((r) => <Node key={r.id} a={r} kids={byParent.get(r.id) ?? []} byParent={byParent} depth={0} seen={seen} />)}</ul>}
    </>
  );
}
