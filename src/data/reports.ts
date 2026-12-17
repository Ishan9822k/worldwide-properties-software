import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import type { Actor } from "./common";
import { DomainError } from "./common";

export type ColType = "text" | "int" | "money" | "date" | "pct";
export type Col = { key: string; label: string; type: ColType };
export type Report = { key: ReportKey; title: string; description: string; columns: Col[]; rows: Record<string, string | number | null>[]; totals?: Record<string, number> };
export type Range = { from: string; to: string };

export const REPORTS = {
  sales_by_project: "Sales by project",
  sales_by_associate: "Sales by associate",
  collections: "Collections by month",
  dues_ageing: "Overdue dues ageing",
  inventory: "Inventory status",
  commission_summary: "Commission summary",
  lead_funnel: "Lead funnel by associate",
} as const;
export type ReportKey = keyof typeof REPORTS;
export const isReportKey = (k: string): k is ReportKey => k in REPORTS;

async function run(q: SQL): Promise<Record<string, string | number | null>[]> {
  const db = await getDb();
  const r = (await db.execute(q)) as unknown as { rows?: Record<string, string | number | null>[] } | Record<string, string | number | null>[];
  return Array.isArray(r) ? r : (r.rows ?? []);
}
const num = (v: unknown) => Number(v ?? 0);

/** Staff-only (admin/accounts): reports span all associates. The caller still needs the reports.read permission. */
export async function buildReport(actor: Actor, key: ReportKey, range: Range): Promise<Report> {
  if (actor.role !== "admin" && actor.role !== "accounts") throw new DomainError("Staff only", "forbidden");
  const { from, to } = range;
  const title = REPORTS[key];
  const money = (k: string, label: string): Col => ({ key: k, label, type: "money" });
  switch (key) {
    case "sales_by_project": {
      const rows = await run(sql`
        select p.name as project, count(b.id)::int as bookings, coalesce(sum(b.total_price),0)::bigint as value,
          coalesce(sum(pa.paid),0)::bigint as collected
        from projects p
        join units u on u.project_id = p.id
        join bookings b on b.unit_id = u.id and b.status <> 'cancelled' and b.booking_date between ${from}::date and ${to}::date
        left join (select booking_id, sum(amount) paid from payments where status='received' group by booking_id) pa on pa.booking_id = b.id
        group by p.id, p.name order by value desc`);
      const out = rows.map((r) => ({ project: r.project, bookings: num(r.bookings), value: num(r.value), collected: num(r.collected), outstanding: num(r.value) - num(r.collected) }));
      return fin(key, title, "Bookings created in the period, with money collected so far against them.", [{ key: "project", label: "Project", type: "text" }, { key: "bookings", label: "Bookings", type: "int" }, money("value", "Sales value"), money("collected", "Collected"), money("outstanding", "Outstanding")], out, ["bookings", "value", "collected", "outstanding"]);
    }
    case "sales_by_associate": {
      const rows = await run(sql`
        select coalesce(a.associate_code,'DIRECT') as code, coalesce(u.name,'Direct (no associate)') as name, count(b.id)::int as bookings,
          coalesce(sum(b.total_price),0)::bigint as value,
          coalesce((select sum(ce.amount) from commission_entries ce where ce.associate_id = b.associate_id and ce.status <> 'reversed' and ce.created_at::date between ${from}::date and ${to}::date),0)::bigint as commission
        from bookings b left join associates a on a.user_id = b.associate_id left join users u on u.id = b.associate_id
        where b.status <> 'cancelled' and b.booking_date between ${from}::date and ${to}::date
        group by b.associate_id, a.associate_code, u.name order by value desc`);
      return fin(key, title, "Direct sales are listed separately and earn no commission.", [{ key: "code", label: "Code", type: "text" }, { key: "name", label: "Associate", type: "text" }, { key: "bookings", label: "Bookings", type: "int" }, money("value", "Sales value"), money("commission", "Commission accrued")],
        rows.map((r) => ({ code: r.code, name: r.name, bookings: num(r.bookings), value: num(r.value), commission: num(r.commission) })), ["bookings", "value", "commission"]);
    }
    case "collections": {
      const rows = await run(sql`
        select to_char(paid_on,'YYYY-MM') as month, count(*)::int as receipts, coalesce(sum(amount),0)::bigint as amount
        from payments where status='received' and paid_on between ${from}::date and ${to}::date group by 1 order by 1`);
      return fin(key, title, "Reversed payments are excluded.", [{ key: "month", label: "Month", type: "text" }, { key: "receipts", label: "Receipts", type: "int" }, money("amount", "Collected")], rows.map((r) => ({ month: r.month, receipts: num(r.receipts), amount: num(r.amount) })), ["receipts", "amount"]);
    }
    case "dues_ageing": {
      const rows = await run(sql`
        select b.booking_no as booking, c.name as customer, coalesce(au.name,'Direct') as associate,
          coalesce(sum(case when current_date - i.due_date between 1 and 30 then i.amount - i.paid_amount end),0)::bigint as d30,
          coalesce(sum(case when current_date - i.due_date between 31 and 60 then i.amount - i.paid_amount end),0)::bigint as d60,
          coalesce(sum(case when current_date - i.due_date between 61 and 90 then i.amount - i.paid_amount end),0)::bigint as d90,
          coalesce(sum(case when current_date - i.due_date > 90 then i.amount - i.paid_amount end),0)::bigint as d90p
        from installments i join bookings b on b.id = i.booking_id and b.status='active' join customers c on c.id = b.customer_id left join users au on au.id = b.associate_id
        where i.status in ('pending','partial') and i.due_date < current_date
        group by b.id, b.booking_no, c.name, au.name order by (sum(i.amount - i.paid_amount)) desc`);
      const out = rows.map((r) => ({ booking: r.booking, customer: r.customer, associate: r.associate, d30: num(r.d30), d60: num(r.d60), d90: num(r.d90), d90p: num(r.d90p), total: num(r.d30) + num(r.d60) + num(r.d90) + num(r.d90p) }));
      return fin(key, title, "As of today (the date range does not apply). Outstanding amounts on overdue instalments.", [{ key: "booking", label: "Booking", type: "text" }, { key: "customer", label: "Customer", type: "text" }, { key: "associate", label: "Associate", type: "text" }, money("d30", "1–30 days"), money("d60", "31–60"), money("d90", "61–90"), money("d90p", "90+"), money("total", "Total")], out, ["d30", "d60", "d90", "d90p", "total"]);
    }
    case "inventory": {
      const rows = await run(sql`
        select p.name as project, count(u.id)::int as total,
          count(*) filter (where u.status='available')::int as available, count(*) filter (where u.status='hold')::int as hold,
          count(*) filter (where u.status='booked')::int as booked, count(*) filter (where u.status='sold')::int as sold,
          coalesce(sum(u.total_price) filter (where u.status='available'),0)::bigint as unsold_value
        from projects p join units u on u.project_id = p.id group by p.id, p.name order by p.name`);
      return fin(key, title, "Live snapshot (the date range does not apply).", [{ key: "project", label: "Project", type: "text" }, { key: "total", label: "Total", type: "int" }, { key: "available", label: "Available", type: "int" }, { key: "hold", label: "On hold", type: "int" }, { key: "booked", label: "Booked", type: "int" }, { key: "sold", label: "Sold", type: "int" }, money("unsold_value", "Unsold value")],
        rows.map((r) => ({ project: r.project, total: num(r.total), available: num(r.available), hold: num(r.hold), booked: num(r.booked), sold: num(r.sold), unsold_value: num(r.unsold_value) })), ["total", "available", "hold", "booked", "sold", "unsold_value"]);
    }
    case "commission_summary": {
      const rows = await run(sql`
        select a.associate_code as code, u.name as name,
          coalesce(sum(ce.amount) filter (where ce.status='earned'),0)::bigint as earned, coalesce(sum(ce.amount) filter (where ce.status='payable'),0)::bigint as payable,
          coalesce(sum(ce.amount) filter (where ce.status='held'),0)::bigint as held, coalesce(sum(ce.amount) filter (where ce.status='paid'),0)::bigint as paid
        from associates a join users u on u.id = a.user_id left join commission_entries ce on ce.associate_id = a.user_id group by a.user_id, a.associate_code, u.name order by a.associate_code`);
      return fin(key, title, "Current balances by status (the date range does not apply). Negative amounts are clawbacks.", [{ key: "code", label: "Code", type: "text" }, { key: "name", label: "Associate", type: "text" }, money("earned", "Awaiting approval"), money("payable", "Payable"), money("held", "On hold"), money("paid", "Paid")],
        rows.map((r) => ({ code: r.code, name: r.name, earned: num(r.earned), payable: num(r.payable), held: num(r.held), paid: num(r.paid) })), ["earned", "payable", "held", "paid"]);
    }
    case "lead_funnel": {
      const rows = await run(sql`
        select coalesce(u.name,'Unassigned') as name, count(l.id)::int as total,
          count(*) filter (where l.status='contacted')::int as contacted, count(*) filter (where l.status='site_visit')::int as site_visit,
          count(*) filter (where l.status='negotiation')::int as negotiation, count(*) filter (where l.status='booked')::int as booked, count(*) filter (where l.status='lost')::int as lost
        from leads l left join users u on u.id = l.associate_id where l.deleted_at is null and l.created_at::date between ${from}::date and ${to}::date group by u.name order by total desc`);
      const out = rows.map((r) => ({ name: r.name, total: num(r.total), contacted: num(r.contacted), site_visit: num(r.site_visit), negotiation: num(r.negotiation), booked: num(r.booked), lost: num(r.lost), conv: num(r.total) ? Math.round((num(r.booked) / num(r.total)) * 1000) / 10 : 0 }));
      return fin(key, title, "Leads created in the period, by their current stage.", [{ key: "name", label: "Associate", type: "text" }, { key: "total", label: "Leads", type: "int" }, { key: "contacted", label: "Contacted", type: "int" }, { key: "site_visit", label: "Site visit", type: "int" }, { key: "negotiation", label: "Negotiation", type: "int" }, { key: "booked", label: "Booked", type: "int" }, { key: "lost", label: "Lost", type: "int" }, { key: "conv", label: "Conversion", type: "pct" }], out, ["total", "contacted", "site_visit", "negotiation", "booked", "lost"]);
    }
  }
}

function fin(key: ReportKey, title: string, description: string, columns: Col[], rows: Report["rows"], sumKeys: string[]): Report {
  const totals: Record<string, number> = {};
  for (const k of sumKeys) totals[k] = rows.reduce((a, r) => a + num(r[k]), 0);
  return { key, title, description, columns, rows, totals };
}
