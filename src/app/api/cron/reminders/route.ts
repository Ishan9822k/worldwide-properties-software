import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { sql } from "drizzle-orm";
import { notify } from "@/lib/notify";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // disabled unless configured
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Row = Record<string, string | number | null>;
async function q(query: ReturnType<typeof sql>): Promise<Row[]> {
  const db = await getDb();
  const r = (await db.execute(query)) as unknown as { rows?: Row[] } | Row[];
  return Array.isArray(r) ? r : (r.rows ?? []);
}

/**
 * Daily job (schedule it with any cron / Vercel Schedules): POST with `Authorization: Bearer $CRON_SECRET`.
 * Sends overdue-instalment reminders to customers and follow-up digests to associates.
 * Each recipient is emailed at most once per 20 hours, so re-running is safe.
 */
export async function POST(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  let overdue = 0, followUps = 0;
  const dues = await q(sql`
    select c.email, c.phone, c.name as customer, b.booking_no, min(i.due_date)::text as due, sum(i.amount - i.paid_amount)::bigint as amt
    from installments i join bookings b on b.id = i.booking_id and b.status='active' join customers c on c.id = b.customer_id
    where i.status in ('pending','partial') and i.due_date < current_date and c.email is not null group by c.id, c.email, c.phone, c.name, b.id, b.booking_no`);
  for (const d of dues) {
    const r = await notify({ key: "overdue_reminder", to: String(d.email), phone: d.phone ? String(d.phone) : null, vars: { customer: String(d.customer), amount: formatINR(Number(d.amt), { decimals: true }), dueDate: formatDate(String(d.due)), bookingNo: String(d.booking_no) }, dedupeHours: 20, dedupeSubject: `Payment reminder — booking ${d.booking_no}` });
    if (r === "sent" || r === "logged") overdue++;
  }
  const fu = await q(sql`
    select u.id, u.email, u.phone, u.name, count(*)::int as n, string_agg(l.name, ', ') as leads
    from leads l join users u on u.id = l.associate_id
    where l.deleted_at is null and l.status not in ('booked','lost') and l.next_follow_up <= now() + interval '1 day' group by u.id, u.email, u.phone, u.name`);
  for (const f of fu) {
    const r = await notify({ key: "follow_up_reminder", to: String(f.email), phone: f.phone ? String(f.phone) : null, userId: String(f.id), vars: { associate: String(f.name), count: Number(f.n), leads: String(f.leads) }, dedupeHours: 20 });
    if (r === "sent" || r === "logged") followUps++;
  }
  return Response.json({ overdueReminders: overdue, followUpDigests: followUps });
}
