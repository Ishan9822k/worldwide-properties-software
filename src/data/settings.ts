import { eq } from "drizzle-orm";
import { getDb, schema, type Executor } from "@/db";
import { DEFAULT_TEMPLATES, type Template, type TemplateKey } from "@/lib/templates";
import { audit, type Actor } from "./common";

export type Company = { name: string; address: string; phone: string; email: string; gstin: string; receiptFooter: string };
export type Numbering = { receipt: string; booking: string; voucher: string };
export type Lists = { leadSources: string[] };
/** Which extra channels are switched on (email is always on). Each also needs its gateway env vars. */
export type Channels = { sms: boolean; whatsapp: boolean };

export const DEFAULTS = {
  company: { name: "PropertyHub Realty", address: "Pune, Maharashtra", phone: "", email: "", gstin: "", receiptFooter: "This is a computer-generated receipt. Subject to realisation of cheque/instrument." } as Company,
  numbering: { receipt: "RCP", booking: "BK", voucher: "PAY" } as Numbering,
  lists: { leadSources: ["Referral", "Walk-in", "Facebook", "Hoarding", "Website", "Other"] } as Lists,
  channels: { sms: false, whatsapp: false } as Channels,
  templates: {} as Partial<Record<TemplateKey, Template>>,
};
export type SettingKey = keyof typeof DEFAULTS;

export async function getSetting<K extends SettingKey>(db: Executor, key: K): Promise<(typeof DEFAULTS)[K]> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
  return { ...DEFAULTS[key], ...((row?.value as object) ?? {}) } as (typeof DEFAULTS)[K];
}

export async function saveSetting<K extends SettingKey>(actor: Actor, key: K, value: (typeof DEFAULTS)[K]) {
  const db = await getDb();
  const before = await getSetting(db, key);
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  await audit(db, actor, `settings.${key}`, "settings", key, before, value);
}

export async function getTemplate(db: Executor, key: TemplateKey): Promise<Template> {
  const custom = (await getSetting(db, "templates"))[key];
  return { ...DEFAULT_TEMPLATES[key], ...(custom ?? {}) };
}
