"use server";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { createSession, getSession, hashPassword, ForbiddenError } from "@/lib/auth";
import { safely, type ActionResult } from "@/lib/action";
import { audit, DomainError } from "@/data/common";

async function customerSession() {
  const s = await getSession();
  if (!s || s.role !== "customer") throw new ForbiddenError("Customers only");
  return s;
}

export async function changeCustomerPasswordAction(_: unknown, form: FormData): Promise<ActionResult> {
  return safely(async () => {
    const s = await customerSession();
    const v = z.object({ current: z.string().min(1), next: z.string().min(8, "At least 8 characters").max(100) }).parse({ current: form.get("current"), next: form.get("next") });
    const db = await getDb();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.userId));
    if (!(await bcrypt.compare(v.current, u.passwordHash))) throw new DomainError("Current password is incorrect");
    const [n] = await db.update(schema.users).set({ passwordHash: await hashPassword(v.next), sessionVersion: sql`${schema.users.sessionVersion} + 1` }).where(eq(schema.users.id, s.userId)).returning();
    await audit(db, { id: s.userId, role: "customer", name: s.name }, "user.change_password", "user", s.userId, null, null);
    await createSession({ userId: n.id, role: n.role, name: n.name, email: n.email, language: n.language, sv: n.sessionVersion });
  });
}

export async function setCustomerLanguageAction(lang: "en" | "mr"): Promise<ActionResult> {
  const res = await safely(async () => {
    const s = await customerSession();
    await (await getDb()).update(schema.users).set({ language: z.enum(["en", "mr"]).parse(lang) }).where(eq(schema.users.id, s.userId));
  });
  revalidatePath("/customer", "layout");
  return res;
}
