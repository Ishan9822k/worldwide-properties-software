import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { buildStatementXlsx } from "@/lib/statement";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s || !can(s.role, "payouts.manage")) return new Response("Forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const f = await buildStatementXlsx(id);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.buffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${f.filename}"`, "Cache-Control": "private, no-store" } });
}
