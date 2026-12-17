"use client";
import { useState, useTransition } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { Badge, Button, Card, Field, Input, Select, Textarea } from "./ui";
import { ActionForm } from "./action-form";
import { addCustomerAction, addLeadAction, changePasswordAction, leadStatusAction, logActivityAction, setLanguageAction } from "@/app/associate/actions";
import { formatDate } from "@/lib/format";
import { changeCustomerPasswordAction, setCustomerLanguageAction } from "@/app/customer/actions";
import { tr } from "@/lib/i18n";

export function AddLeadForm() {
  return (
    <Card className="p-5">
      <h3 className="mb-3 font-display text-xl">Add lead</h3>
      <ActionForm action={addLeadAction} submitLabel="Save lead" onSuccess="Lead added.">
        {(e) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" error={e.name}><Input name="name" required /></Field>
            <Field label="Mobile" error={e.phone}><Input name="phone" inputMode="numeric" maxLength={10} required /></Field>
            <Field label="Interested in" error={e.interest}><Input name="interest" placeholder="2 BHK Baner / plots" /></Field>
            <Field label="Source" error={e.source}><Select name="source" defaultValue="Referral"><option>Referral</option><option>Walk-in</option><option>Facebook</option><option>Hoarding</option><option>Other</option></Select></Field>
            <Field label="Follow up on" error={e.nextFollowUp}><Input type="date" name="nextFollowUp" /></Field>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

const STAGES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["site_visit", "Site visit"], ["negotiation", "Negotiation"], ["lost", "Lost"]];
export type LeadRow = { id: string; name: string; phone: string; interest: string | null; status: string; nextFollowUp: string | null };

export function LeadCard({ lead }: { lead: LeadRow }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const overdue = lead.nextFollowUp && new Date(lead.nextFollowUp) < new Date() && !["booked", "lost"].includes(lead.status);
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><p className="truncate font-medium">{lead.name}</p><p className="truncate text-xs text-muted">{lead.interest ?? "—"}</p></div>
        <a href={`tel:${lead.phone}`} aria-label={`Call ${lead.name}`} className="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success"><Phone className="size-4" /></a>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {lead.status === "booked" ? <Badge tone="success">booked</Badge> : (
          <Select aria-label="Pipeline stage" className="h-8 w-auto text-xs" value={lead.status} disabled={pending} onChange={(e) => start(async () => { const r = await leadStatusAction(lead.id, e.target.value as never); setErr(r.ok ? null : r.error); })}>
            {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        )}
        {lead.nextFollowUp && <Badge tone={overdue ? "danger" : "info"}>follow-up {formatDate(lead.nextFollowUp)}</Badge>}
        <button className="ml-auto text-xs font-medium text-accent" onClick={() => setOpen(!open)}>{open ? "Close" : "Log activity"}</button>
      </div>
      {err && <p role="alert" className="mt-2 text-xs text-danger">{err}</p>}
      {open && (
        <div className="mt-3 border-t border-border pt-3">
          <ActionForm action={logActivityAction} submitLabel="Save" onSuccess="Logged.">
            <input type="hidden" name="leadId" value={lead.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type"><Select name="kind" defaultValue="call"><option value="call">Call</option><option value="visit">Site visit</option><option value="note">Note</option><option value="follow_up">Follow-up</option></Select></Field>
              <Field label="Next follow-up"><Input type="date" name="nextFollowUp" /></Field>
              <div className="sm:col-span-2"><Field label="Outcome"><Textarea name="outcome" /></Field></div>
            </div>
          </ActionForm>
        </div>
      )}
    </Card>
  );
}

export function AddCustomerForm() {
  return (
    <Card className="p-5">
      <ActionForm action={addCustomerAction} submitLabel="Save customer" onSuccess="Customer added — the admin team can now book a unit for them.">
        {(e) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" error={e.name}><Input name="name" required /></Field>
            <Field label="Mobile" error={e.phone}><Input name="phone" inputMode="numeric" maxLength={10} required /></Field>
            <Field label="Email" error={e.email}><Input name="email" type="email" /></Field>
            <Field label="PAN" error={e.pan}><Input name="pan" maxLength={10} className="uppercase" /></Field>
            <div className="sm:col-span-2"><Field label="Address" error={e.address}><Input name="address" /></Field></div>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

export function ShareButton({ text }: { text: string }) {
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  return <Button size="sm" variant="outline" onClick={share}><MessageCircle className="size-4" /> Share</Button>;
}

export function ProfileForms({ language, kind = "associate" }: { language: string; kind?: "associate" | "customer" }) {
  const setLang = kind === "customer" ? setCustomerLanguageAction : setLanguageAction;
  const changePw = kind === "customer" ? changeCustomerPasswordAction : changePasswordAction;
  const [pending, start] = useTransition();
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <h3 className="mb-3 font-display text-xl">{tr(language, "profile.language")}</h3>
        <div className="flex gap-2">{[["en", "English"], ["mr", "मराठी"]].map(([v, l]) => <Button key={v} size="sm" aria-pressed={language === v} lang={v} variant={language === v ? "primary" : "outline"} disabled={pending} onClick={() => start(async () => { await setLang(v as "en" | "mr"); })}>{l}</Button>)}</div>
        <p className="mt-2 text-xs text-muted">Applies to the portal screens. Admin screens are English only.</p>
      </Card>
      <Card className="p-5">
        <h3 className="mb-3 font-display text-xl">{tr(language, "profile.password")}</h3>
        <ActionForm action={changePw} submitLabel="Update password" onSuccess="Password updated. Other devices were signed out.">
          {(e) => (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="Current password" error={e.current}><Input type="password" name="current" autoComplete="current-password" required /></Field>
            <Field label="New password" error={e.next}><Input type="password" name="next" autoComplete="new-password" required /></Field>
          </div>)}
        </ActionForm>
      </Card>
    </div>
  );
}
