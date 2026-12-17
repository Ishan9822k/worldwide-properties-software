import { myLeads } from "@/data/portal";
import { EmptyState } from "@/components/ui";
import { AddLeadForm, LeadCard } from "@/components/portal-ui";
import { requireSession } from "@/lib/auth";

export const metadata = { title: "My leads" };
export const dynamic = "force-dynamic";
const STAGES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["site_visit", "Site visit"], ["negotiation", "Negotiation"], ["booked", "Booked"], ["lost", "Lost"]];

export default async function LeadsPage() {
  const s = await requireSession({ role: "associate" });
  const leads = await myLeads({ id: s.userId, role: "associate", name: s.name });
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">My leads</h1>
      <div className="mb-8"><AddLeadForm /></div>
      {leads.length === 0 ? <EmptyState title="No leads yet" hint="Add someone you've spoken to and set a follow-up date." /> : STAGES.map(([st, label]) => {
        const rows = leads.filter((l) => l.status === st);
        if (!rows.length) return null;
        return (<section key={st} className="mb-6"><h2 className="mb-2 text-lg">{label} <span className="text-sm text-muted">({rows.length})</span></h2>
          <div className="space-y-2">{rows.map((l) => <LeadCard key={l.id} lead={{ id: l.id, name: l.name, phone: l.phone, interest: l.interest, status: l.status, nextFollowUp: l.nextFollowUp?.toISOString() ?? null }} />)}</div></section>);
      })}
    </>
  );
}
