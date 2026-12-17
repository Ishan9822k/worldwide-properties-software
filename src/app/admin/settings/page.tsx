import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSetting, getTemplate } from "@/data/settings";
import { EmptyState, PageHeader, Table, Td, Th, Badge, cn } from "@/components/ui";
import { ChannelsForm, CompanyForm, ListsForm, NumberingForm, TemplateForm, TestEmailForm } from "@/components/settings-forms";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatDateTime } from "@/lib/format";
import { TEMPLATE_META, type TemplateKey } from "@/lib/templates";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";
const TABS = [["company", "Company"], ["numbering", "Numbering"], ["lists", "Lists"], ["templates", "Templates"], ["channels", "SMS / WhatsApp"], ["notifications", "Notifications"]] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession({ staff: true });
  if (!can(s.role, "settings.manage")) redirect("/admin");
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "company";
  const db = await getDb();
  return (
    <>
      <PageHeader title="Settings" subtitle="Company details, numbering, lists, message templates and delivery log." />
      <nav aria-label="Settings sections" className="mb-6 flex flex-wrap gap-2">{TABS.map(([k, l]) => <Link key={k} href={`/admin/settings?tab=${k}`} className={cn("rounded-full border px-3 py-1.5 text-sm", k === tab ? "border-accent bg-accent text-primary" : "border-border")}>{l}</Link>)}
        <Link href="/admin/commission?tab=settings" className="rounded-full border border-border px-3 py-1.5 text-sm">Commission &amp; TDS →</Link></nav>
      {tab === "company" && <CompanyForm v={await getSetting(db, "company")} />}
      {tab === "numbering" && <NumberingForm v={await getSetting(db, "numbering")} />}
      {tab === "lists" && <ListsForm sources={(await getSetting(db, "lists")).leadSources} />}
      {tab === "templates" && <Templates />}
      {tab === "channels" && <ChannelsForm v={await getSetting(db, "channels")} />}
      {tab === "notifications" && <Notifications />}
    </>
  );
}

async function Templates() {
  const db = await getDb();
  const custom = await getSetting(db, "templates");
  const keys = Object.keys(TEMPLATE_META) as TemplateKey[];
  const ts = await Promise.all(keys.map((k) => getTemplate(db, k)));
  return <div className="max-w-3xl space-y-3">{keys.map((k, i) => <TemplateForm key={k} k={k} t={ts[i]} custom={!!custom[k]} />)}</div>;
}

async function Notifications() {
  const db = await getDb();
  const rows = await db.select().from(schema.notifications).orderBy(desc(schema.notifications.createdAt)).limit(50);
  return (
    <div className="space-y-6"><TestEmailForm />
      <p className="text-sm text-muted">Email is sent through the SMTP server in the <code>SMTP_URL</code> environment variable. Without it, messages are recorded here as “logged” only.</p>
      {rows.length === 0 ? <EmptyState title="No notifications yet" /> : <Table><thead><tr><Th>When</Th><Th>Channel</Th><Th>To</Th><Th>Subject</Th><Th>Status</Th></tr></thead><tbody>{rows.map((r) => (
        <tr key={r.id}><Td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</Td><Td>{r.channel}</Td><Td>{r.toAddress}</Td><Td>{r.title}</Td><Td><Badge tone={r.status === "sent" ? "success" : r.status === "failed" ? "danger" : "neutral"}>{r.status}</Badge>{r.error && <span className="ml-2 text-xs text-danger">{r.error}</span>}</Td></tr>))}</tbody></Table>}
    </div>
  );
}
