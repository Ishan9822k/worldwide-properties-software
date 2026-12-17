import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { assertBookingVisible } from "@/data/scope";
import { DomainError } from "@/data/common";
import { buildReceiptResponse } from "@/lib/receipt-pdf";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s || !can(s.role, "payments.read")) return new Response("Forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [p] = await db.select().from(schema.payments).where(eq(schema.payments.id, id));
  if (!p) return new Response("Not found", { status: 404 });
  try {
    await assertBookingVisible(db, { id: s.userId, role: s.role, name: s.name }, p.bookingId);
  } catch (e) {
    if (e instanceof DomainError) return new Response("Not found", { status: 404 });
    throw e;
  }
  return buildReceiptResponse(id);
}
