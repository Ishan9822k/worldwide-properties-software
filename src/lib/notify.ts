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
const providers: Record<string, Provider> = { email: emailProvider };

export type NotifyInput = { key: TemplateKey; to: string | null | undefined; userId?: string | null; vars: Record<string, string | number>; dedupeHours?: number; dedupeSubject?: string };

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
    try {
      const status = await providers.email.send({ to: input.to, subject: t.subject, body: t.body });
      await db.update(schema.notifications).set({ status }).where(eq(schema.notifications.id, row.id));
      return status;
    } catch (e) {
      await db.update(schema.notifications).set({ status: "failed", error: String((e as Error).message).slice(0, 300) }).where(eq(schema.notifications.id, row.id));
      return "failed";
    }
  } catch (e) {
    console.error("[notify]", e);
    return "failed";
  }
}
