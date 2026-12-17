import Link from "next/link";
import { homeStats } from "@/data/portal";
import { Card, StatCard } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { formatINR, formatINRCompact } from "@/lib/money";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function AssociateHome() {
  const s = await requireSession({ role: "associate" });
  const t = translator(s.language);
  const h = await homeStats({ id: s.userId, role: "associate", name: s.name });
  return (
    <>
      <h1 className="text-3xl font-semibold">{t("home.hello")}, {s.name.split(" ")[0]}</h1>
      <p className="mb-6 mt-1 text-sm text-muted">{t("home.howYouDo")}</p>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard label={t("home.mySales")} value={formatINRCompact(h.value)} sub={`${h.deals} ${t("home.bookings")}`} />
        <StatCard label={t("home.myCustomers")} value={String(h.customers)} />
        <StatCard label={t("home.payable")} value={formatINR(h.balance.payable)} tone="success" sub={h.balance.earned ? `${formatINR(h.balance.earned)} ${t("home.awaiting")}` : undefined} />
        <StatCard label={t("home.paid")} value={formatINR(h.balance.paid)} />
      </div>
      {h.followUps > 0 && <Link href="/associate/leads" className="mb-3 block rounded-2xl bg-warning-soft p-4 text-sm text-warning"><b>{h.followUps}</b> follow-up{h.followUps > 1 ? "s" : ""} due today or overdue →</Link>}
      {h.overdueCount > 0 && <Link href="/associate/customers" className="mb-3 block rounded-2xl bg-danger-soft p-4 text-sm text-danger"><b>{h.overdueCount}</b> of your customers&apos; instalments are overdue ({formatINR(h.overdueAmount)})</Link>}
      <Card className="mt-4 p-4"><p className="mb-3 text-sm font-medium">{t("home.quick")}</p>
        <div className="grid grid-cols-2 gap-3 text-center text-sm font-medium"><Link href="/associate/leads" className="rounded-xl bg-primary px-3 py-3 text-primary-fg">{t("home.addLead")}</Link><Link href="/associate/customers/new" className="rounded-xl border border-border px-3 py-3">{t("home.addCustomer")}</Link></div></Card>
    </>
  );
}
