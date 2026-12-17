import { listAllLeads, funnel } from "@/data/crm";
import { associateSelect } from "@/data/associates";
import { PageHeader, StatCard } from "@/components/ui";
import { LeadBoard, type BoardLead } from "@/components/lead-board";
import { AddLeadStaffForm } from "@/components/crm-forms";
import { SearchBar } from "@/components/list-controls";
import { staffActor } from "@/lib/page-actor";
import { can } from "@/lib/rbac";

export const metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; associate?: string }> }) {
  const sp = await searchParams;
  const actor = await staffActor();
  const [leads, f, assocs] = await Promise.all([listAllLeads(actor, { q: sp.q, associateId: sp.associate }), funnel(actor), associateSelect()]);
  const canEdit = can(actor.role, "customers.write");
  const rows: BoardLead[] = leads.map((l) => ({ id: l.id, name: l.name, phone: l.phone, interest: l.interest, status: l.status, nextFollowUp: l.nextFollowUp?.toISOString() ?? null, associateId: l.associateId, associateName: l.associateName, convertedCustomerId: l.convertedCustomerId, canEdit }));
  const due = leads.filter((l) => l.nextFollowUp && l.nextFollowUp < new Date(Date.now() + 86400000) && !["booked", "lost"].includes(l.status)).length;
  return (
    <>
      <PageHeader title="Leads" subtitle="Track enquiries from first contact to booking." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total leads" value={String(f.total)} /><StatCard label="Converted" value={String(f.by.booked ?? 0)} sub={`${f.conversionPct}% conversion`} tone="success" />
        <StatCard label="In negotiation" value={String(f.by.negotiation ?? 0)} /><StatCard label="Follow-ups due" value={String(due)} tone={due ? "warning" : undefined} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3"><SearchBar q={sp.q} placeholder="Search name or mobile" /></div>
      {canEdit && <div className="mb-6"><AddLeadStaffForm associates={assocs.map((a) => ({ id: a.id, name: a.name }))} /></div>}
      <LeadBoard leads={rows} associates={assocs.map((a) => ({ id: a.id, name: a.name }))} />
    </>
  );
}
