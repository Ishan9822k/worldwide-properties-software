import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { getDb } from "@/db";
import { buildReport, isReportKey } from "@/data/reports";
import { getSetting } from "@/data/settings";
import { reportPdf, reportXlsx } from "@/lib/report-export";
import { audit } from "@/data/common";

export const dynamic = "force-dynamic";
const iso = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || !can(s.role, "reports.read")) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url);
  const key = u.searchParams.get("report") ?? "", format = u.searchParams.get("format") ?? "xlsx";
  const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
  if (!isReportKey(key) || !iso.test(from) || !iso.test(to) || !["xlsx", "pdf"].includes(format)) return new Response("Bad request", { status: 400 });
  const actor = { id: s.userId, role: s.role, name: s.name };
  const r = await buildReport(actor, key, { from, to });
  const db = await getDb();
  await audit(db, actor, "report.export", "report", key, null, { format, from, to, rows: r.rows.length });
  const base = `${key}-${from}_${to}`;
  if (format === "pdf") {
    const buf = await reportPdf(r, { from, to }, (await getSetting(db, "company")).name);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"`, "Cache-Control": "private, no-store" } });
  }
  const buf = await reportXlsx(r, { from, to });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}.xlsx"`, "Cache-Control": "private, no-store" } });
}
