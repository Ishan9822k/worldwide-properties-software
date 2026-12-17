import { redirect } from "next/navigation";
import { Card, Input, PageHeader, Select } from "@/components/ui";
import { ActionForm, FormField } from "@/components/action-form";
import { IdemKey } from "@/components/idem-key";
import { associateOptions, availableUnits, customerOptions, paymentPlanOptions } from "@/data/queries";
import { requireSession } from "@/lib/auth";
import { staffActor } from "@/lib/page-actor";
import { can } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { formatINR } from "@/lib/money";
import { createBookingAction } from "../../actions";

export const metadata = { title: "New booking" };
export const dynamic = "force-dynamic";

export default async function NewBooking({ searchParams }: { searchParams: Promise<{ unit?: string; customer?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession({ staff: true });
  if (!can(s.role, "bookings.write")) redirect("/admin/bookings");
  const actor = await staffActor();
  const [units, customers, associates, plans] = await Promise.all([availableUnits(), customerOptions(actor), associateOptions(), paymentPlanOptions()]);
  return (
    <>
      <PageHeader title="New booking" subtitle="Reserves the unit, creates the instalment schedule and records any token payment in one step." />
      <Card className="max-w-3xl p-6">
        <ActionForm action={createBookingAction} submitLabel="Create booking">
                      <div className="grid gap-4 sm:grid-cols-2">
              <IdemKey />
              <FormField label="Unit" name="unitId">
                <Select name="unitId" required defaultValue={sp.unit ?? ""}>
                  <option value="" disabled>Select a unit…</option>
                  {units.map((u) => <option key={u.id} value={u.id}>{u.project_name} · {u.unit_no} · {formatINR(u.total_price)}</option>)}
                </Select>
              </FormField>
              <FormField label="Customer" name="customerId">
                <Select name="customerId" required defaultValue={sp.customer ?? ""}>
                  <option value="" disabled>Select a customer…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
                </Select>
              </FormField>
              <FormField label="Associate" hint="Defaults to the customer's associate." name="associateId">
                <Select name="associateId" defaultValue="">
                  <option value="">Use customer&apos;s associate / direct</option>
                  {associates.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}
                </Select>
              </FormField>
              <FormField label="Booking date" name="bookingDate"><Input type="date" name="bookingDate" defaultValue={todayIST()} required /></FormField>
              <FormField label="Discount (₹)" name="discount"><Input type="number" name="discount" min={0} step="1" defaultValue={0} /></FormField>
              <FormField label="Payment plan" name="paymentPlanId">
                <Select name="paymentPlanId" defaultValue="">
                  <option value="">Single payment (30 days)</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Token amount (₹)" name="tokenAmount"><Input type="number" name="tokenAmount" min={0} step="1" defaultValue={0} /></FormField>
              <FormField label="Token mode" name="tokenMode">
                <Select name="tokenMode" defaultValue="upi"><option value="upi">UPI</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="dd">Demand draft</option></Select>
              </FormField>
              <div className="sm:col-span-2"><FormField label="Token reference (cheque / UTR)" name="tokenReference"><Input name="tokenReference" /></FormField></div>
            </div>
        </ActionForm>
      </Card>
    </>
  );
}
