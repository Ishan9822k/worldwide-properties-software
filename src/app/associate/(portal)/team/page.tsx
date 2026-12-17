import { myTeam } from "@/data/portal";
import { Card, EmptyState, StatCard } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR, formatINRCompact } from "@/lib/money";
import { translator } from "@/lib/i18n";

export const metadata = { title: "My team" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const s = await requireSession({ role: "associate" });
  const t = translator(s.language);
  const team = await myTeam({ id: s.userId, role: "associate", name: s.name });
  return (
    <>
      <h1 className="mb-1 text-3xl font-semibold">{t("team.title")}</h1>
      <p className="mb-6 text-sm text-muted">{t("team.intro")}</p>
      {!team.enabled ? <EmptyState title={t("team.off")} /> : team.members.length === 0 ? <EmptyState title={t("team.empty")} /> : (<>
        <div className="mb-6"><StatCard label={t("team.myOverride")} value={formatINR(team.overrideTotal)} tone="success" /></div>
        <ul className="space-y-2">{team.members.map((m) => (
          <li key={m.id}><Card className="p-3" style={{ marginLeft: `${(m.level - 1) * 16}px` }}>
            <div className="flex items-start justify-between gap-3"><div><p className="font-medium">{m.name} <span className="text-xs font-normal text-muted">· {m.code}</span></p><p className="text-xs text-muted">{t("team.level")} {m.level} · {m.deals} {t("team.bookings")}</p></div>
              <div className="text-right text-sm"><p className="tabular-nums">{formatINRCompact(m.sales)}</p><p className="text-xs text-success tabular-nums">{formatINR(m.override)}</p></div></div></Card></li>))}</ul></>)}
    </>
  );
}
