"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Badge, Card, Select } from "./ui";
import { assignLeadAction, convertLeadAction, moveLeadAction } from "@/app/admin/crm-actions";
import { formatDate } from "@/lib/format";

export type BoardLead = { id: string; name: string; phone: string; interest: string | null; status: string; nextFollowUp: string | null; associateId: string | null; associateName: string | null; convertedCustomerId: string | null; canEdit: boolean };
const COLS: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["site_visit", "Site visit"], ["negotiation", "Negotiation"], ["booked", "Booked"], ["lost", "Lost"]];

function LeadTile({ l, associates }: { l: BoardLead; associates: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); setErr(r.ok ? null : (r.error ?? "Failed")); });
  const overdue = l.nextFollowUp && new Date(l.nextFollowUp) < new Date() && !["booked", "lost"].includes(l.status);
  return (
    <Card className={`p-3 text-sm ${pending ? "opacity-60" : ""}`}>
      <p className="font-medium">{l.name}</p>
      <p className="text-xs text-muted">{l.phone}{l.interest ? ` · ${l.interest}` : ""}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {l.nextFollowUp && <Badge tone={overdue ? "danger" : "info"}>{formatDate(l.nextFollowUp)}</Badge>}
        <Badge>{l.associateName ?? "Unassigned"}</Badge>
      </div>
      {l.canEdit && l.status !== "booked" && (
        <div className="mt-2 grid gap-1.5">
          <Select aria-label="Move to stage" className="h-8 text-xs" value={l.status} disabled={pending} onChange={(e) => run(() => moveLeadAction(l.id, e.target.value))}>
            {COLS.filter(([v]) => v !== "booked").map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </Select>
          <Select aria-label="Assign to associate" className="h-8 text-xs" value={l.associateId ?? ""} disabled={pending} onChange={(e) => run(() => assignLeadAction(l.id, e.target.value))}>
            <option value="">Unassigned</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          <button className="rounded-lg bg-primary px-2 py-1.5 text-xs font-medium text-primary-fg" disabled={pending} onClick={() => run(() => convertLeadAction(l.id))}>Convert to customer</button>
        </div>
      )}
      {l.convertedCustomerId && <Link className="mt-2 block text-xs text-accent" href={`/admin/customers/${l.convertedCustomerId}`}>View customer →</Link>}
      {err && <p role="alert" className="mt-1 text-xs text-danger">{err}</p>}
    </Card>
  );
}

export function LeadBoard({ leads, associates }: { leads: BoardLead[]; associates: { id: string; name: string }[] }) {
  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
      {COLS.map(([st, label]) => {
        const col = leads.filter((l) => l.status === st);
        return (
          <section key={st} aria-label={label} className="w-64 shrink-0">
            <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">{label}<span className="rounded-full bg-surface-2 px-2 text-xs text-muted">{col.length}</span></h2>
            <div className="space-y-2">{col.map((l) => <LeadTile key={l.id} l={l} associates={associates} />)}</div>
          </section>
        );
      })}
    </div>
  );
}
