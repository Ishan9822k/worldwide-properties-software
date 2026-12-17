import Link from "next/link";
import { Plus } from "lucide-react";
import { listProjects } from "@/data/queries";
import { buttonClass, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";

export const metadata = { title: "Projects & Units" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const s = await requireSession({ staff: true });
  const projects = await listProjects();
  return (
    <>
      <PageHeader title="Projects & Units" subtitle="Your inventory, project by project."
        actions={can(s.role, "inventory.write") && <Link href="/admin/projects/new" className={buttonClass()}><Plus className="size-4" /> New project</Link>} />
      {projects.length === 0 ? <EmptyState title="No projects yet" hint="Create your first project, then add units one by one or import them from a CSV." /> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const done = p.total ? Math.round(((p.sold + p.booked) / p.total) * 100) : 0;
            return (
              <Link key={p.id} href={`/admin/projects/${p.id}`} className="group">
                <Card className="overflow-hidden transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg">
                  <div className="relative h-40 bg-gradient-to-br from-[#14213d] via-[#1d3157] to-[#b8893a]/70 p-4">
                    {p.banner_url ? (<>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.banner_url} alt={`${p.name} photo`} className="absolute inset-0 size-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/30" /></>) : <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 14px)" }} />}
                    <div className="relative flex items-start justify-between text-white"><span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs capitalize backdrop-blur">{p.type}</span><StatusBadge status={p.status} /></div>
                    <p className="absolute bottom-3 left-4 right-4 font-display text-xl text-white">{p.name}</p>
                  </div>
                  <div className="p-4">
                    <p className="text-sm text-muted">{[p.location, p.city].filter(Boolean).join(", ") || "—"}</p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${done}%` }} /></div>
                    <div className="mt-3 grid grid-cols-4 text-center text-xs">
                      {[["Total", p.total], ["Available", p.available], ["Booked", p.booked], ["Sold", p.sold]].map(([l, v]) => (
                        <div key={l as string}><p className="font-display text-lg tabular-nums">{v}</p><p className="text-muted">{l}</p></div>
                      ))}
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
