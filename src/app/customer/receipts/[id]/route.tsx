import { getSession } from "@/lib/auth";
import { customerOwnsPayment } from "@/data/customer-portal";
import { buildReceiptResponse } from "@/lib/receipt-pdf";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s || s.role !== "customer") return new Response("Forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await customerOwnsPayment(s.userId, id))) return new Response("Not found", { status: 404 });
  return buildReceiptResponse(id);
}
