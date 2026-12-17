import { and, asc, eq, isNull, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { getDb, schema } from "@/db";
import { decryptField, encryptField, maskAadhaar } from "@/lib/crypto";
import { audit, DomainError, type Actor } from "./common";

export type NewAssociate = {
  name: string; email: string; phone: string; password?: string; parentAssociateId?: string | null;
  pan?: string; aadhaar?: string; address?: string; notes?: string;
  bank?: { bank?: string; accountName?: string; accountNo?: string; ifsc?: string };
};

export function generatePassword(): string {
  return crypto.randomBytes(9).toString("base64url"); // 12 chars, shown once to the admin
}

export async function createAssociate(actor: Actor, v: NewAssociate): Promise<{ userId: string; code: string; password: string }> {
  const password = v.password || generatePassword();
  if (password.length < 8) throw new DomainError("Password must be at least 8 characters");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const email = v.email.trim().toLowerCase();
    const [dupe] = await tx.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
    if (dupe) throw new DomainError("An account with this email already exists", "conflict");
    if (v.parentAssociateId) {
      const [p] = await tx.select().from(schema.associates).where(eq(schema.associates.userId, v.parentAssociateId));
      if (!p) throw new DomainError("Parent associate not found", "not_found");
    }
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.associates);
    let code = `ASC${String(n + 1).padStart(3, "0")}`;
    while ((await tx.select().from(schema.associates).where(eq(schema.associates.associateCode, code))).length) code = `ASC${String(Number(code.slice(3)) + 1).padStart(3, "0")}`;
    const [u] = await tx.insert(schema.users).values({ role: "associate", name: v.name, email, phone: v.phone, passwordHash: await bcrypt.hash(password, 11) }).returning();
    await tx.insert(schema.associates).values({
      userId: u.id, associateCode: code, parentAssociateId: v.parentAssociateId || null, pan: v.pan?.toUpperCase() || null,
      aadhaarMasked: v.aadhaar ? maskAadhaar(v.aadhaar) || null : null, address: v.address || null, notes: v.notes || null,
      bankDetailsEnc: v.bank && Object.values(v.bank).some(Boolean) ? encryptField(JSON.stringify(v.bank)) : null,
    });
    await audit(tx, actor, "associate.create", "associate", u.id, null, { name: v.name, email, code }); // never log the password
    return { userId: u.id, code, password };
  });
}

export async function listAssociates() {
  const db = await getDb();
  const r = await db.execute(sql`
    select a.user_id id, a.parent_associate_id parent_id, a.associate_code code, u.name, u.email, u.phone, u.status, u.last_login, pu.name parent_name,
      (select count(*) from customers c where c.associate_id = a.user_id and c.deleted_at is null)::int customers,
      (select count(*) from bookings b where b.associate_id = a.user_id and b.status <> 'cancelled')::int deals,
      (select coalesce(sum(b.total_price),0) from bookings b where b.associate_id = a.user_id and b.status <> 'cancelled') sales,
      (select coalesce(sum(e.amount),0) from commission_entries e where e.associate_id = a.user_id and e.status in ('earned','payable','held')) pending,
      (select coalesce(sum(e.amount),0) from commission_entries e where e.associate_id = a.user_id and e.status = 'paid') paid
    from associates a join users u on u.id = a.user_id left join associates pa on pa.user_id = a.parent_associate_id left join users pu on pu.id = pa.user_id
    where u.deleted_at is null order by a.associate_code`);
  const rows = (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { id: string; parent_id: string | null; code: string; name: string; email: string; phone: string; status: string; last_login: string | null; parent_name: string | null; customers: number; deals: number; sales: string; pending: string; paid: string }[];
  return rows.map((x) => ({ ...x, sales: Number(x.sales), pending: Number(x.pending), paid: Number(x.paid) }));
}

export async function getAssociate(id: string, opts: { includeBank?: boolean } = {}) {
  const db = await getDb();
  const [row] = await db.select({ u: schema.users, a: schema.associates }).from(schema.associates).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId)).where(and(eq(schema.associates.userId, id), isNull(schema.users.deletedAt)));
  if (!row) return null;
  let bank: { bank?: string; accountName?: string; accountNo?: string; ifsc?: string } | null = null;
  if (opts.includeBank && row.a.bankDetailsEnc) { try { bank = JSON.parse(decryptField(row.a.bankDetailsEnc)); } catch { bank = null; } }
  const { passwordHash: _p, ...user } = row.u;
  const { bankDetailsEnc: _b, ...assoc } = row.a;
  return { user, assoc, bank };
}

export async function downline(rootId: string): Promise<{ id: string; name: string; code: string; depth: number }[]> {
  const db = await getDb();
  const r = await db.execute(sql`
    with recursive t as (
      select a.user_id, a.associate_code, 1 depth, array[a.user_id] path from associates a where a.parent_associate_id = ${rootId}
      union all
      select a.user_id, a.associate_code, t.depth + 1, t.path || a.user_id from associates a join t on a.parent_associate_id = t.user_id where not a.user_id = any(t.path))
    select t.user_id id, u.name, t.associate_code code, t.depth from t join users u on u.id = t.user_id order by depth, code`);
  return (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { id: string; name: string; code: string; depth: number }[];
}

export async function setAssociateStatus(actor: Actor, id: string, status: "active" | "suspended") {
  const db = await getDb();
  await db.update(schema.users).set({ status, sessionVersion: sql`${schema.users.sessionVersion} + 1` }).where(and(eq(schema.users.id, id), eq(schema.users.role, "associate")));
  await audit(db, actor, `associate.${status}`, "associate", id, null, { status });
}

export async function forceLogout(actor: Actor, id: string) {
  const db = await getDb();
  await db.update(schema.users).set({ sessionVersion: sql`${schema.users.sessionVersion} + 1` }).where(eq(schema.users.id, id));
  await audit(db, actor, "user.force_logout", "user", id, null, null);
}

export async function resetPassword(actor: Actor, id: string, password?: string): Promise<string> {
  const pw = password || generatePassword();
  if (pw.length < 8) throw new DomainError("Password must be at least 8 characters");
  const db = await getDb();
  await db.update(schema.users).set({ passwordHash: await bcrypt.hash(pw, 11), sessionVersion: sql`${schema.users.sessionVersion} + 1`, failedLogins: 0, lockedUntil: null }).where(eq(schema.users.id, id));
  await audit(db, actor, "user.reset_password", "user", id, null, null);
  return pw;
}

export async function setParent(actor: Actor, id: string, parentId: string | null) {
  if (parentId === id) throw new DomainError("An associate cannot be their own parent");
  if (parentId && (await downline(id)).some((d) => d.id === parentId)) throw new DomainError("That would create a loop in the hierarchy");
  const db = await getDb();
  await db.update(schema.associates).set({ parentAssociateId: parentId }).where(eq(schema.associates.userId, id));
  await audit(db, actor, "associate.set_parent", "associate", id, null, { parentId });
}

export const associateSelect = async () => {
  const db = await getDb();
  return db.select({ id: schema.associates.userId, name: schema.users.name, code: schema.associates.associateCode }).from(schema.associates).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId)).orderBy(asc(schema.associates.associateCode));
};
