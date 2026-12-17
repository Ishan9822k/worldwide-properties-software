"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorFor, safely } from "@/lib/action";
import { assignLead, convertLead, createLeadStaff, LEAD_STATUSES, moveLead, type LeadStatus } from "@/data/crm";

const phone = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");
const fd = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function addLeadStaffAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("customers.write");
    const v = z.object({ name: z.string().trim().min(2).max(120), phone, interest: z.string().max(200).optional(), source: z.string().max(40).optional(), associateId: z.string().uuid().optional().or(z.literal("")), nextFollowUp: z.string().optional() }).parse(fd(form));
    await createLeadStaff(actor, { ...v, associateId: v.associateId || null, nextFollowUp: v.nextFollowUp ? new Date(v.nextFollowUp) : null });
    revalidatePath("/admin/leads");
  });
}
export async function moveLeadAction(id: string, status: string) {
  return safely(async () => {
    const actor = await actorFor("customers.write");
    await moveLead(actor, z.string().uuid().parse(id), z.enum(LEAD_STATUSES).parse(status) as LeadStatus);
    revalidatePath("/admin/leads");
  });
}
export async function assignLeadAction(id: string, associateId: string) {
  return safely(async () => {
    const actor = await actorFor("customers.write");
    await assignLead(actor, z.string().uuid().parse(id), associateId ? z.string().uuid().parse(associateId) : null);
    revalidatePath("/admin/leads");
  });
}
export async function convertLeadAction(id: string) {
  return safely(async () => {
    const actor = await actorFor("customers.write");
    const r = await convertLead(actor, z.string().uuid().parse(id));
    revalidatePath("/admin/leads"); revalidatePath("/admin/customers");
    return r;
  });
}

export async function enableCustomerAccessAction(customerId: string) {
  return safely(async () => {
    const actor = await actorFor("users.manage");
    const { enableCustomerAccess } = await import("@/data/customer-portal");
    const r = await enableCustomerAccess(actor, z.string().uuid().parse(customerId));
    revalidatePath(`/admin/customers/${customerId}`);
    return r;
  });
}
