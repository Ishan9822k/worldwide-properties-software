import "server-only";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { can, isStaff, type Permission, type Role } from "./rbac";

const COOKIE = "ph_session";
const MAX_AGE = 60 * 60 * 12; // 12h
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

export type Session = { userId: string; role: Role; name: string; email: string; language: string; sv: number };

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(s);
}

export const hashPassword = (p: string) => bcrypt.hash(p, 11);

export async function createSession(s: Session) {
  const token = await new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/** Verifies the cookie AND that the user is still active with the same sessionVersion (force-logout support). */
export const getSession = cache(async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const s = payload as unknown as Session;
    const db = await getDb();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.userId)).limit(1);
    if (!u || u.deletedAt || u.status !== "active" || u.sessionVersion !== s.sv) return null;
    return { userId: u.id, role: u.role, name: u.name, email: u.email, language: u.language, sv: u.sessionVersion };
  } catch {
    return null;
  }
});

export async function requireSession(opts: { staff?: boolean; role?: Role } = {}): Promise<Session> {
  const s = await getSession();
  const home = opts.role === "customer" ? "/customer/login" : opts.role === "associate" ? "/associate/login" : "/login";
  if (!s) redirect(home);
  if (opts.staff && !isStaff(s.role)) redirect(s.role === "associate" ? "/associate" : s.role === "customer" ? "/customer" : "/login");
  if (opts.role && s.role !== opts.role) redirect(home);
  return s;
}

export class ForbiddenError extends Error {}

/** Server-action guard: throws unless the session holds the permission. */
export async function requirePermission(p: Permission): Promise<Session> {
  const s = await getSession();
  if (!s) throw new ForbiddenError("Not signed in");
  if (!can(s.role, p)) throw new ForbiddenError(`Missing permission: ${p}`);
  return s;
}

export async function attemptLogin(email: string, password: string, allowed: Role[]): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email.trim().toLowerCase())).limit(1);
  const generic = { ok: false as const, error: "Invalid email or password" };
  if (!u || u.deletedAt || !allowed.includes(u.role)) {
    await bcrypt.compare(password, "$2a$11$invalidinvalidinvalidinvaliduFm6x1dZ5Kq3Yw0m1o2m3m4m5m6m7m"); // timing equalisation
    return generic;
  }
  if (u.lockedUntil && u.lockedUntil > new Date()) return { ok: false, error: "Too many attempts. Try again in a few minutes." };
  if (u.status !== "active") return { ok: false, error: "This account is not active. Contact your administrator." };
  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) {
    const fails = u.failedLogins + 1;
    await db.update(schema.users).set({
      failedLogins: fails >= MAX_FAILS ? 0 : fails,
      lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
    }).where(eq(schema.users.id, u.id));
    return generic;
  }
  await db.update(schema.users).set({ failedLogins: 0, lockedUntil: null, lastLogin: new Date() }).where(eq(schema.users.id, u.id));
  return { ok: true, session: { userId: u.id, role: u.role, name: u.name, email: u.email, language: u.language, sv: u.sessionVersion } };
}
