"use client";
import { Card, Field, Input, Select } from "./ui";
import { ActionForm } from "./action-form";
import { addLeadStaffAction } from "@/app/admin/crm-actions";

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
