"use server";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { associateActor, safely, type ActionResult } from "@/lib/action";
import { createSession, hashPassword } from "@/lib/auth";
import { DomainError, audit } from "@/data/common";
import { addLead, addMyCustomer, logLeadActivity, setLeadStatus } from "@/data/portal";

const fd = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const phone = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number");
const when = z.string().optional().transform((s) => (s ? new Date(`${s}T09:00:00+05:30`) : null));

const leadSchema = z.object({ name: z.string().trim().min(2).max(120), phone, interest: z.string().max(200).optional(), source: z.string().max(40).optional(), nextFollowUp: when, notes: z.string().max(1000).optional() });
export async function addLeadAction(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => { await addLead(await associateActor(), leadSchema.parse(fd(form))); });
  revalidatePath("/associate/leads"); revalidatePath("/associate"); return res;
}

export async function leadStatusAction(leadId: string, status: "new" | "contacted" | "site_visit" | "negotiation" | "lost"): Promise<ActionResult> {
  const res = await safely(async () => setLeadStatus(await associateActor(), z.string().uuid().parse(leadId), status));
  revalidatePath("/associate/leads"); return res;
}

const actSchema = z.object({ leadId: z.string().uuid(), kind: z.enum(["call", "visit", "note", "follow_up"]), outcome: z.string().max(500).optional(), nextFollowUp: when });
export async function logActivityAction(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => { const v = actSchema.parse(fd(form)); await logLeadActivity(await associateActor(), v.leadId, { kind: v.kind, outcome: v.outcome, nextFollowUp: v.nextFollowUp }); });
  revalidatePath("/associate/leads"); revalidatePath("/associate"); return res;
}

const custSchema = z.object({ name: z.string().trim().min(2).max(120), phone, email: z.string().email().optional().or(z.literal("")), address: z.string().max(300).optional(), pan: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/i).optional().or(z.literal("")), notes: z.string().max(1000).optional() });
export async function addCustomerAction(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => {
    const v = custSchema.parse(fd(form));
    await addMyCustomer(await associateActor(), { ...v, email: v.email || undefined, pan: v.pan?.toUpperCase() || undefined });
  });
  if (res.ok) { revalidatePath("/associate/customers"); revalidatePath("/associate"); }
  return res;
}

const pwSchema = z.object({ current: z.string().min(1), next: z.string().min(8, "At least 8 characters").max(100) });
export async function changePasswordAction(_: unknown, form: FormData): Promise<ActionResult> {
  return safely(async () => {
    const actor = await associateActor();
    const v = pwSchema.parse(fd(form));
    const db = await getDb();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, actor.id));
    if (!(await bcrypt.compare(v.current, u.passwordHash))) throw new DomainError("Current password is incorrect");
    const [n] = await db.update(schema.users).set({ passwordHash: await hashPassword(v.next), sessionVersion: sql`${schema.users.sessionVersion} + 1` }).where(eq(schema.users.id, actor.id)).returning();
    await audit(db, actor, "user.change_password", "user", actor.id, null, null);
    await createSession({ userId: n.id, role: n.role, name: n.name, email: n.email, language: n.language, sv: n.sessionVersion }); // other devices are signed out, this one stays
  });
}

export async function setLanguageAction(lang: "en" | "mr"): Promise<ActionResult> {
  const res = await safely(async () => { const a = await associateActor(); await (await getDb()).update(schema.users).set({ language: lang }).where(eq(schema.users.id, a.id)); });
  revalidatePath("/associate", "layout"); return res;
}
