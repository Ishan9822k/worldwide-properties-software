import { Card, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ActionForm, FormField } from "@/components/action-form";
import { associateOptions } from "@/data/queries";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { createCustomerAction } from "../../actions";

export const metadata = { title: "Add customer" };
export const dynamic = "force-dynamic";

export default async function NewCustomer() {
  const s = await requireSession({ staff: true });
  if (!can(s.role, "customers.write")) redirect("/admin/customers");
  const associates = await associateOptions();
  return (
    <>
      <PageHeader title="Add customer" subtitle="Record who brought this customer so commission is attributed correctly." />
      <Card className="max-w-2xl p-6">
        <ActionForm action={createCustomerAction} submitLabel="Save customer">
                      <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full name" name="name"><Input name="name" required autoComplete="off" /></FormField>
              <FormField label="Mobile" name="phone"><Input name="phone" inputMode="numeric" maxLength={10} required placeholder="9XXXXXXXXX" /></FormField>
              <FormField label="Email" name="email"><Input name="email" type="email" /></FormField>
              <FormField label="PAN" name="pan"><Input name="pan" maxLength={10} className="uppercase" placeholder="ABCDE1234F" /></FormField>
              <div className="sm:col-span-2"><FormField label="Address" name="address"><Input name="address" /></FormField></div>
              <div className="sm:col-span-2">
                <FormField label="Brought by" hint="Leave as Direct if the owner sourced this customer." name="associateId">
                  <Select name="associateId" defaultValue="">
                    <option value="">Direct (owner)</option>
                    {associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}
                  </Select>
                </FormField>
              </div>
              <div className="sm:col-span-2"><FormField label="Notes" name="notes"><Textarea name="notes" /></FormField></div>
            </div>
        </ActionForm>
      </Card>
    </>
  );
}
