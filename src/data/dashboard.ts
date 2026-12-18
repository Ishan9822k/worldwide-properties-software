import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { todayIST } from "@/lib/format";

type Rows<T> = T[];
async function rows<T>(db: Awaited<ReturnType<typeof getDb>>, q: ReturnType<typeof sql>): Promise<Rows<T>> {
  const res = await db.execute(q);
  return (Array.isArray(res) ? res : (res as { rows: T[] }).rows) as T[];
}
const n = (v: unknown) => Number(v ?? 0);

/** Every number here is computed from the underlying tables on request, so it always reconciles. */
export async function getDashboard() {
  const today = todayIST();
  const monthStart = `${today.slice(0, 7)}-01`;
  const db = await getDb();

  const [
    [u],
    [pc],
    [coll],
    [due],
    [leads],
    [sales],
    [expiring],
    months,
    sold,
    col,
    dues,
    perProject,
    topAssociates,
    recent,
  ] = await Promise.all([
    rows<Record<string, unknown>>(db, sql`
      select count(*) filter (where deleted_at is null) as total,
        count(*) filter (where status='available' and deleted_at is null) as available,
        count(*) filter (where status='hold' and deleted_at is null) as hold,
        count(*) filter (where status='booked' and deleted_at is null) as booked,
        count(*) filter (where status='sold' and deleted_at is null) as sold
      from units`),
    rows<{ c: number }>(db, sql`select count(*) c from projects where deleted_at is null`),
    rows<{ s: number }>(db, sql`select coalesce(sum(amount),0) s from payments where status='received' and paid_on >= ${monthStart}`),
    rows<{ outstanding: number; overdue: number; overdue_count: number }>(db, sql`
      select coalesce(sum(i.amount - i.paid_amount),0) outstanding,
        coalesce(sum(i.amount - i.paid_amount) filter (where i.due_date < ${today}),0) overdue,
        count(*) filter (where i.due_date < ${today}) overdue_count
      from installments i join bookings b on b.id = i.booking_id
      where i.status in ('pending','partial') and b.status = 'active'`),
    rows<{ c: number }>(db, sql`select count(*) c from leads where deleted_at is null and created_at > now() - interval '30 days'`),
    rows<{ s: number; c: number }>(db, sql`select coalesce(sum(total_price),0) s, count(*) c from bookings where status <> 'cancelled'`),
    rows<{ c: number }>(db, sql`select count(*) c from units where status='hold' and hold_until < now() + interval '24 hours'`),
    rows<{ m: string; label: string }>(db, sql`
      select to_char(d,'YYYY-MM') m, to_char(d,'Mon') label from generate_series(date_trunc('month', ${today}::date) - interval '5 months', date_trunc('month', ${today}::date), interval '1 month') d`),
    rows<{ m: string; v: number; c: number }>(db, sql`
      select to_char(booking_date,'YYYY-MM') m, sum(total_price) v, count(*) c from bookings where status <> 'cancelled' group by 1`),
    rows<{ m: string; v: number }>(db, sql`select to_char(paid_on,'YYYY-MM') m, sum(amount) v from payments where status='received' group by 1`),
    rows<{ m: string; v: number }>(db, sql`
      select to_char(i.due_date,'YYYY-MM') m, sum(i.amount) v from installments i join bookings b on b.id=i.booking_id where i.status <> 'cancelled' and b.status <> 'cancelled' group by 1`),
    rows<{ name: string; total: number; sold: number; booked: number }>(db, sql`
      select p.name, count(u.id) total, count(*) filter (where u.status='sold') sold, count(*) filter (where u.status='booked') booked
      from projects p join units u on u.project_id = p.id and u.deleted_at is null
      where p.deleted_at is null group by p.id, p.name order by p.name`),
    rows<{ name: string; code: string; deals: number; value: number }>(db, sql`
      select us.name, a.associate_code code, count(b.id) deals, coalesce(sum(b.total_price),0) value
      from bookings b join associates a on a.user_id = b.associate_id join users us on us.id = a.user_id
      where b.status <> 'cancelled' group by us.name, a.associate_code order by value desc limit 5`),
    rows<{ action: string; actor_name: string; entity: string; at: string }>(db, sql`
      select action, actor_name, entity, at from audit_logs order by at desc limit 8`),
  ]);
  const idx = <T extends { m: string; v?: number; c?: number }>(a: T[]) => new Map(a.map((r) => [r.m, r]));
  const sm = idx(sold), cm = idx(col), dm = idx(dues);
  const trend = months.map((x) => ({
    month: x.label,
    sales: n(sm.get(x.m)?.c),
    collected: n(cm.get(x.m)?.v) / 100,
    due: n(dm.get(x.m)?.v) / 100,
  }));

  return {
    projects: n(pc.c),
    units: { total: n(u.total), available: n(u.available), hold: n(u.hold), booked: n(u.booked), sold: n(u.sold) },
    collectionThisMonth: n(coll.s),
    outstanding: n(due.outstanding),
    overdue: n(due.overdue),
    overdueCount: n(due.overdue_count),
    newLeads: n(leads.c),
    salesValue: n(sales.s),
    salesCount: n(sales.c),
    expiringHolds: n(expiring.c),
    trend,
    perProject: perProject.map((p) => ({ name: p.name, total: n(p.total), sold: n(p.sold), booked: n(p.booked), pct: n(p.total) ? Math.round(((n(p.sold) + n(p.booked)) / n(p.total)) * 100) : 0 })),
    topAssociates: topAssociates.map((a) => ({ name: a.name, code: a.code, deals: n(a.deals), value: n(a.value) })),
    recent,
  };
}
