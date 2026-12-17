"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { headers } from "next/headers";
import { attemptLogin, createSession, destroySession, getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/data/common";
import { getDb } from "@/db";

export type LoginState = { error?: string };

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
  audience: z.enum(["staff", "associate", "customer"]),
});

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const { email, password, audience } = parsed.data;

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`login:${ip}`, 20, 10 * 60_000) || !rateLimit(`login:${email.toLowerCase()}`, 8, 10 * 60_000)) {
    return { error: "Too many sign-in attempts. Please wait a few minutes." };
  }

  const res = await attemptLogin(email, password, audience === "staff" ? ["admin", "accounts"] : audience === "customer" ? ["customer"] : ["associate"]);
  if (!res.ok) return { error: res.error };
  await createSession(res.session);
  await audit(await getDb(), { id: res.session.userId, role: res.session.role, name: res.session.name, ip }, "auth.login", "user", res.session.userId, null, null);
  redirect(audience === "staff" ? "/admin" : audience === "customer" ? "/customer" : "/associate");
}

export async function logoutAction() {
  const s = await getSession();
  await destroySession();
  redirect(s?.role === "associate" ? "/associate/login" : s?.role === "customer" ? "/customer/login" : "/login");
}
