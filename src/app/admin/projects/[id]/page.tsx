import { notFound } from "next/navigation";
import { getProjectWithUnits } from "@/data/queries";
import { Card, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { UnitGrid } from "@/components/unit-grid";
import { ImportUnits } from "@/components/import-units";
import { ProjectImage } from "@/components/project-image";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINRCompact } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession({ staff: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getProjectWithUnits(id);
  if (!data) notFound();
  const { project, units } = data;
  const count = (st: string) => units.filter((u) => u.status === st).length;
  const sold = units.filter((u) => u.status === "sold" || u.status === "booked");
  const collected = units.reduce((a, u) => a + u.paid, 0);
  const canWrite = can(s.role, "inventory.write");
  return (
    <>
      <PageHeader title={project.name} subtitle={[project.location, project.city].filter(Boolean).join(", ")} actions={<StatusBadge status={project.status} />} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total units" value={String(units.length)} />
        <StatCard label="Available" value={String(count("available"))} sub={`${count("hold")} on hold`} tone="success" />
        <StatCard label="Booked / Sold" value={`${count("booked")} / ${count("sold")}`} />
        <StatCard label="Collected" value={formatINRCompact(collected)} sub={`of ${formatINRCompact(sold.reduce((a, u) => a + (u.booking_total ?? 0), 0))} booked value`} />
      </div>
      <ProjectImage projectId={project.id} name={project.name} url={project.bannerUrl} canWrite={canWrite} />
      {project.description && <p className="mb-6 max-w-3xl text-sm text-muted">{project.description}</p>}
      <Card className="mb-6 p-5">
        <h2 className="mb-4 text-xl">Inventory map</h2>
        {units.length === 0
          ? <p className="text-sm text-muted">No units yet — import a CSV below.</p>
          : <UnitGrid units={units} projectId={project.id} canWrite={canWrite} />}
      </Card>
      {canWrite && <ImportUnits projectId={project.id} />}
    </>
  );
}
