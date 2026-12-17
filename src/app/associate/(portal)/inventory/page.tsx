import { inventoryFor } from "@/data/portal";
import { Card, EmptyState } from "@/components/ui";
import { ShareButton } from "@/components/portal-ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { formatArea } from "@/lib/format";

export const metadata = { title: "Inventory" };
export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const s = await requireSession({ role: "associate" });
  const units = await inventoryFor({ id: s.userId, role: "associate", name: s.name });
  const groups = Object.entries(Object.groupBy(units, (u) => u.project));
  return (
    <>
      <h1 className="mb-1 text-3xl font-semibold">Available inventory</h1>
      <p className="mb-6 text-sm text-muted">Share a unit with your customer on WhatsApp.</p>
      {groups.length === 0 ? <EmptyState title="Nothing available right now" /> : groups.map(([project, us]) => (
        <section key={project} className="mb-8">
          <h2 className="mb-1 text-xl">{project}</h2><p className="mb-3 text-xs text-muted">{[us![0].location, us![0].city].filter(Boolean).join(", ")} · {us!.length} available</p>
          <div className="space-y-2">{us!.map((u) => (
            <Card key={u.id} className="flex items-center justify-between gap-3 p-3">
              <div><p className="font-medium">Unit {u.unit_no} <span className="text-xs font-normal text-muted capitalize">· {u.type}{u.facing ? ` · ${u.facing} facing` : ""}</span></p><p className="text-sm text-muted">{formatArea(u.area, u.area_unit)} · <span className="font-medium text-foreground">{formatINR(u.total_price)}</span></p></div>
              <ShareButton text={`${project} — Unit ${u.unit_no}\n${formatArea(u.area, u.area_unit)}${u.facing ? `, ${u.facing} facing` : ""}\nPrice: ${formatINR(u.total_price)}\n${[u.location, u.city].filter(Boolean).join(", ")}`} />
            </Card>))}</div>
        </section>))}
    </>
  );
}
