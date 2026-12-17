import nodemailer from "nodemailer";
import { eq, and, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSetting, getTemplate } from "@/data/settings";
import { render, type TemplateKey } from "./templates";

/**
 * Notification layer. Channels plug in behind `Provider`; email is implemented now.
 * Add WhatsApp/SMS later by registering another provider (Phase 4) — callers don't change.
 */
export interface Provider {
  channel: "email" | "sms" | "whatsapp";
  /** Returns "sent" when delivered to a real provider, "logged" when no provider is configured (dev). */
  send(msg: { to: string; subject: string; body: string }): Promise<"sent" | "logged">;
}

const emailProvider: Provider = {
  channel: "email",
  async send({ to, subject, body }) {
    const url = process.env.SMTP_URL; // e.g. smtps://user:pass@smtp.example.com
    if (!url) return "logged";
    const tx = nodemailer.createTransport(url);
    await tx.sendMail({ from: process.env.MAIL_FROM ?? "PropertyHub <no-reply@localhost>", to, subject, text: body });
    return "sent";
  },
};
/**
 * SMS / WhatsApp go through a generic HTTPS gateway so any provider (Twilio, Gupshup, MSG91, a WhatsApp Business BSP…)
 * can be fronted by a tiny adapter: we POST {channel, to, message} as JSON with a bearer token.
 * Env: SMS_GATEWAY_URL / SMS_GATEWAY_TOKEN, WHATSAPP_GATEWAY_URL / WHATSAPP_GATEWAY_TOKEN. Not set → "logged" only.
 */
function gatewayProvider(channel: "sms" | "whatsapp"): Provider {
  const P = channel.toUpperCase();
  return {
    channel,
    async send({ to, body }) {
      const url = process.env[`${P}_GATEWAY_URL`];
      if (!url) return "logged";
      if (!/^https:\/\//.test(url) && !/^http:\/\/localhost/.test(url)) throw new Error("Gateway URL must be https");
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(process.env[`${P}_GATEWAY_TOKEN`] ? { authorization: `Bearer ${process.env[`${P}_GATEWAY_TOKEN`]}` } : {}) }, body: JSON.stringify({ channel, to, message: body }), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`Gateway responded ${res.status}`);
      return "sent";
    },
  };
}
const providers: Record<string, Provider> = { email: emailProvider, sms: gatewayProvider("sms"), whatsapp: gatewayProvider("whatsapp") };
/** Indian mobile → E.164 (+91…); null when it doesn't look like one. */
export const toE164 = (p: string | null | undefined): string | null => { const d = (p ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null; };

export type NotifyInput = { key: TemplateKey; to: string | null | undefined; phone?: string | null; userId?: string | null; vars: Record<string, string | number>; dedupeHours?: number; dedupeSubject?: string };

/** Best-effort: never throws into the caller's business flow. Every attempt is recorded in `notifications`. */
export async function notify(input: NotifyInput): Promise<"sent" | "logged" | "failed" | "skipped"> {
  try {
    if (!input.to) return "skipped";
    const db = await getDb();
    if (input.dedupeHours) {
      const [dupe] = await db.select({ id: schema.notifications.id }).from(schema.notifications)
        .where(and(eq(schema.notifications.templateKey, input.key), eq(schema.notifications.toAddress, input.to), ...(input.dedupeSubject ? [eq(schema.notifications.title, input.dedupeSubject)] : []), gt(schema.notifications.createdAt, new Date(Date.now() - input.dedupeHours * 3600_000)))).limit(1);
      if (dupe) return "skipped";
    }
    const company = await getSetting(db, "company");
    const t = render(await getTemplate(db, input.key), { company: company.name, ...input.vars });
    const [row] = await db.insert(schema.notifications).values({ userId: input.userId ?? null, channel: "email", toAddress: input.to, templateKey: input.key, title: t.subject, body: t.body, status: "queued" }).returning();
    const extras = async () => {
      const ch = await getSetting(db, "channels");
      const phone = toE164(input.phone);
      if (!phone) return;
      for (const c of ["sms", "whatsapp"] as const) {
        if (!ch[c]) continue;
        const [r2] = await db.insert(schema.notifications).values({ userId: input.userId ?? null, channel: c, toAddress: phone, templateKey: input.key, title: t.subject, body: t.body, status: "queued" }).returning();
        try { const st = await providers[c].send({ to: phone, subject: t.subject, body: t.body.slice(0, 600) }); await db.update(schema.notifications).set({ status: st }).where(eq(schema.notifications.id, r2.id)); }
        catch (e) { await db.update(schema.notifications).set({ status: "failed", error: String((e as Error).message).slice(0, 300) }).where(eq(schema.notifications.id, r2.id)); }
      }
    };
    try {
      const status = await providers.email.send({ to: input.to, subject: t.subject, body: t.body });
      await db.update(schema.notifications).set({ status }).where(eq(schema.notifications.id, row.id));
      await extras();
      return status;
    } catch (e) {
      await db.update(schema.notifications).set({ status: "failed", error: String((e as Error).message).slice(0, 300) }).where(eq(schema.notifications.id, row.id));
      await extras();
      return "failed";
    }
  } catch (e) {
    console.error("[notify]", e);
    return "failed";
  }
}
