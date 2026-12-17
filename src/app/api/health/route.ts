import { sql } from "drizzle-orm";
import { getRootDb } from "@/db";

export const dynamic = "force-dynamic";

/** Liveness + database check. Error detail is only exposed on the hosted demo (DEMO_SNAPSHOT=1). */
export async function GET() {
  try {
    const r = (await (await getRootDb()).execute(sql`select count(*)::int as users from users`)) as unknown as { rows?: { users: number }[] } | { users: number }[];
    const rows = Array.isArray(r) ? r : (r.rows ?? []);
    return Response.json({ ok: true, users: rows[0]?.users ?? 0 });
  } catch (e) {
    return Response.json({ ok: false, error: process.env.DEMO_SNAPSHOT === "1" ? String((e as Error).message ?? e).slice(0, 300) : undefined, cwd: process.env.DEMO_SNAPSHOT === "1" ? process.cwd() : undefined }, { status: 500 });
  }
}
