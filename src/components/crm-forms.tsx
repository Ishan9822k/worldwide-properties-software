"use client";
import { useState, useTransition } from "react";
import { Button, Card, Field, Input, Select } from "./ui";
import { ActionForm } from "./action-form";
import { addLeadStaffAction, enableCustomerAccessAction } from "@/app/admin/crm-actions";

export function AddLeadStaffForm({ associates }: { associates: { id: string; name: string }[] }) {
  return (
    <Card className="p-5"><details><summary className="cursor-pointer font-medium">+ Add a lead</summary>
      <div className="mt-4"><ActionForm action={addLeadStaffAction} submitLabel="Save lead" onSuccess="Lead added.">
        {(e) => (<div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name" error={e.name}><Input name="name" required /></Field>
          <Field label="Mobile" error={e.phone}><Input name="phone" inputMode="numeric" maxLength={10} required /></Field>
          <Field label="Interested in" error={e.interest}><Input name="interest" /></Field>
          <Field label="Source" error={e.source}><Select name="source" defaultValue="Walk-in"><option>Walk-in</option><option>Referral</option><option>Facebook</option><option>Hoarding</option><option>Website</option><option>Other</option></Select></Field>
          <Field label="Assign to" error={e.associateId}><Select name="associateId" defaultValue=""><option value="">Unassigned</option>{associates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field label="Follow up on" error={e.nextFollowUp}><Input type="date" name="nextFollowUp" /></Field>
        </div>)}
      </ActionForm></div></details></Card>
  );
}

export function CustomerAccess({ customerId, hasAccess, hasEmail }: { customerId: string; hasAccess: boolean; hasEmail: boolean }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ email: string; password: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card className="mb-6 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-medium">Customer portal access</p><p className="text-xs text-muted">{hasAccess ? "Enabled — the customer can sign in at /customer/login." : hasEmail ? "Not enabled. Their email address will be the login." : "Add an email address to this customer to enable portal access."}</p></div>
        <Button size="sm" variant="outline" disabled={pending || !hasEmail} onClick={() => start(async () => { const r = await enableCustomerAccessAction(customerId); if (r.ok && r.data) { setRes(r.data); setErr(null); } else if (!r.ok) setErr(r.error); })}>{hasAccess ? "Reset password" : "Enable access"}</Button>
      </div>
      {err && <p role="alert" className="mt-2 text-danger">{err}</p>}
      {res && <div role="status" className="mt-3 rounded-xl bg-success-soft p-3 text-success">Share these once — the password cannot be shown again.<br /><b>{res.email}</b> / <code className="select-all font-mono">{res.password}</code></div>}
    </Card>
  );
}
