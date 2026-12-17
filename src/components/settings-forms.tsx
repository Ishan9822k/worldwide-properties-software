"use client";
import { Card, Field, Input, Textarea } from "./ui";
import { ActionForm } from "./action-form";
import { saveChannelsAction, saveCompanyAction, saveListsAction, saveNumberingAction, saveTemplateAction, sendTestEmailAction } from "@/app/admin/settings-actions";
import type { Channels, Company, Numbering } from "@/data/settings";
import { TEMPLATE_META, type Template, type TemplateKey } from "@/lib/templates";

export function CompanyForm({ v }: { v: Company }) {
  return (<Card className="max-w-2xl p-6"><ActionForm action={saveCompanyAction} submitLabel="Save company details" onSuccess="Saved. New receipts and vouchers use these details.">
    {(e) => (<div className="grid gap-3 sm:grid-cols-2">
      <Field label="Company name" error={e.name}><Input name="name" defaultValue={v.name} required /></Field>
      <Field label="GSTIN" error={e.gstin}><Input name="gstin" defaultValue={v.gstin} /></Field>
      <div className="sm:col-span-2"><Field label="Address" error={e.address}><Input name="address" defaultValue={v.address} /></Field></div>
      <Field label="Phone" error={e.phone}><Input name="phone" defaultValue={v.phone} /></Field>
      <Field label="Email" error={e.email}><Input name="email" type="email" defaultValue={v.email} /></Field>
      <div className="sm:col-span-2"><Field label="Receipt footer" error={e.receiptFooter}><Textarea name="receiptFooter" defaultValue={v.receiptFooter} /></Field></div>
    </div>)}</ActionForm></Card>);
}

export function NumberingForm({ v }: { v: Numbering }) {
  return (<Card className="max-w-xl p-6"><ActionForm action={saveNumberingAction} submitLabel="Save prefixes" onSuccess="Saved. Existing numbers are unchanged; the running sequence continues with the new prefix.">
    {(e) => (<div className="grid gap-3 sm:grid-cols-3">
      <Field label="Receipt prefix" error={e.receipt} hint="e.g. RCP/2026-27/000042"><Input name="receipt" defaultValue={v.receipt} className="uppercase" /></Field>
      <Field label="Booking prefix" error={e.booking}><Input name="booking" defaultValue={v.booking} className="uppercase" /></Field>
      <Field label="Voucher prefix" error={e.voucher}><Input name="voucher" defaultValue={v.voucher} className="uppercase" /></Field>
    </div>)}</ActionForm></Card>);
}

export function ListsForm({ sources }: { sources: string[] }) {
  return (<Card className="max-w-xl p-6"><ActionForm action={saveListsAction} submitLabel="Save lists" onSuccess="Saved.">
    {(e) => (<Field label="Lead sources (one per line)" error={e.leadSources}><Textarea name="leadSources" rows={7} defaultValue={sources.join("\n")} /></Field>)}</ActionForm></Card>);
}

export function TemplateForm({ k, t, custom }: { k: TemplateKey; t: Template; custom: boolean }) {
  const m = TEMPLATE_META[k];
  return (<Card className="p-5"><details><summary className="cursor-pointer font-medium">{m.label} <span className="text-xs font-normal text-muted">· to {m.audience.toLowerCase()}{custom ? " · customised" : ""}</span></summary>
    <div className="mt-4"><ActionForm action={saveTemplateAction} submitLabel="Save template" onSuccess="Template saved.">
      {(e) => (<><input type="hidden" name="key" value={k} />
        <Field label="Subject" error={e.subject}><Input name="subject" defaultValue={t.subject} /></Field>
        <div className="mt-3"><Field label="Body" error={e.body} hint={`Variables: ${m.vars.map((v) => `{{${v}}}`).join("  ")}`}><Textarea name="body" rows={7} defaultValue={t.body} /></Field></div></>)}
    </ActionForm></div></details></Card>);
}

export function TestEmailForm() {
  return (<Card className="max-w-xl p-6"><ActionForm action={sendTestEmailAction} submitLabel="Send test" onSuccess="Done — see the log below (status “logged” means no SMTP_URL is configured, so nothing left the server).">
    {(e) => (<Field label="Send a test email to" error={e.to}><Input name="to" type="email" required /></Field>)}</ActionForm></Card>);
}

export function ChannelsForm({ v }: { v: Channels }) {
  return (<Card className="max-w-xl p-6"><ActionForm action={saveChannelsAction} submitLabel="Save channels" onSuccess="Saved.">
    <fieldset className="space-y-3"><legend className="mb-2 text-sm font-medium">Also send payment, payout and reminder messages by</legend>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sms" defaultChecked={v.sms} className="size-4" /> SMS</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="whatsapp" defaultChecked={v.whatsapp} className="size-4" /> WhatsApp</label></fieldset>
    <p className="mt-3 text-xs text-muted">Email is always on. SMS and WhatsApp are delivered through a gateway you configure with the SMS_GATEWAY_URL / WHATSAPP_GATEWAY_URL (+ _TOKEN) environment variables; until then messages are only recorded as “logged”. Check template wording and your provider&apos;s rules (e.g. India DLT registration for SMS, pre-approved templates for WhatsApp Business) before turning these on.</p></ActionForm></Card>);
}
