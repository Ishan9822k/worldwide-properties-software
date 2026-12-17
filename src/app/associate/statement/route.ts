import { getSession } from "@/lib/auth";
import { buildStatementXlsx } from "@/lib/statement";

export const dynamic = "force-dynamic";

/** The associate id comes from the SESSION — there is no id in the URL to tamper with. */
export async function GET() {
  const s = await getSession();
  if (!s || s.role !== "associate") return new Response("Forbidden", { status: 403 });
  const f = await buildStatementXlsx(s.userId);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.buffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${f.filename}"`, "Cache-Control": "private, no-store" } });
}
