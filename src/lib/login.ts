import "server-only";
import { z } from "zod";
import { attemptLogin, createSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/data/common";
import { getDb } from "@/db";

export type Audience = "staff" | "associate" | "customer";
export type SignInResult = { ok: true; redirectTo: string } | { ok: false; error: string; status: number };

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
  audience: z.enum(["staff", "associate", "customer"]),
});

export function homeForAudience(audience: Audience): string {
  return audience === "staff" ? "/admin" : audience === "customer" ? "/customer" : "/associate";
}

export async function signInWithCredentials(input: Record<string, unknown>, ip: string): Promise<SignInResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a valid email and password.", status: 400 };
  const { email, password, audience } = parsed.data;

  if (!rateLimit(`login:${ip}`, 20, 10 * 60_000) || !rateLimit(`login:${email.toLowerCase()}`, 8, 10 * 60_000)) {
    return { ok: false, error: "Too many sign-in attempts. Please wait a few minutes.", status: 429 };
  }

  const allowed = audience === "staff" ? (["admin", "accounts"] as const) : audience === "customer" ? (["customer"] as const) : (["associate"] as const);
  const res = await attemptLogin(email, password, [...allowed]);
  if (!res.ok) return { ok: false, error: res.error, status: 401 };

  await createSession(res.session);
  await audit(await getDb(), { id: res.session.userId, role: res.session.role, name: res.session.name, ip }, "auth.login", "user", res.session.userId, null, null);
  return { ok: true, redirectTo: homeForAudience(audience) };
}
