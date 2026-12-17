"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorFor, safely } from "@/lib/action";
import { saveSetting, getSetting } from "@/data/settings";
import { getDb } from "@/db";
import { TEMPLATE_META, type TemplateKey } from "@/lib/templates";
import { notify } from "@/lib/notify";

const fd = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function saveCompanyAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("settings.manage");
    const v = z.object({ name: z.string().trim().min(2).max(120), address: z.string().max(300), phone: z.string().max(20), email: z.string().email().or(z.literal("")), gstin: z.string().max(20), receiptFooter: z.string().max(300) }).parse(fd(form));
    await saveSetting(actor, "company", v);
    revalidatePath("/admin/settings");
  });
}

export async function saveNumberingAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("settings.manage");
    const p = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,8}$/, "1–8 letters or digits");
    const v = z.object({ receipt: p, booking: p, voucher: p }).parse(fd(form));
    await saveSetting(actor, "numbering", v); // sequence continues; only the prefix of NEW numbers changes
    revalidatePath("/admin/settings");
  });
}

export async function saveListsAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("settings.manage");
    const raw = z.object({ leadSources: z.string().max(1000) }).parse(fd(form));
    const leadSources = [...new Set(raw.leadSources.split(/\r?\n|,/).map((x) => x.trim()).filter(Boolean))].slice(0, 30);
    if (leadSources.length === 0) throw new z.ZodError([{ code: "custom", path: ["leadSources"], message: "Add at least one source", input: raw }]);
    await saveSetting(actor, "lists", { leadSources });
    revalidatePath("/admin/settings");
  });
}

export async function saveChannelsAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("settings.manage");
    await saveSetting(actor, "channels", { sms: form.get("sms") === "on", whatsapp: form.get("whatsapp") === "on" });
    revalidatePath("/admin/settings");
  });
}

export async function saveTemplateAction(_: unknown, form: FormData) {
  return safely(async () => {
    const actor = await actorFor("settings.manage");
    const v = z.object({ key: z.enum(Object.keys(TEMPLATE_META) as [TemplateKey, ...TemplateKey[]]), subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(3000) }).parse(fd(form));
    const db = await getDb();
    const cur = await getSetting(db, "templates");
    await saveSetting(actor, "templates", { ...cur, [v.key]: { subject: v.subject, body: v.body } });
    revalidatePath("/admin/settings");
  });
}

export async function sendTestEmailAction(_: unknown, form: FormData) {
  return safely(async () => {
    await actorFor("settings.manage");
    const to = z.string().email("Enter a valid email").parse(form.get("to"));
    const r = await notify({ key: "payment_received", to, vars: { customer: "Test Customer", amount: "₹1,00,000.00", receiptNo: "RCP/TEST/000001", bookingNo: "BK/TEST/00001" } });
    if (r === "failed") throw new (await import("@/data/common")).DomainError("Sending failed — check the notification log below.");
    return r;
  });
}
