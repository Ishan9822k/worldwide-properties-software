import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Download } from "lucide-react";
import { associateSelect, downline, getAssociate } from "@/data/associates";
import { balances, ledger, payoutsFor } from "@/data/commission";
import { getDb } from "@/db";
import { Badge, Card, PageHeader, StatCard, StatusBadge, Table, Td, Th } from "@/components/ui";
import { AssociateControls } from "@/components/commission-ui";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AssociatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession({ staff: true });
  if (!can(s.role, "associates.manage")) redirect("/admin");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const a = await getAssociate(id, { includeBank: true });
  if (!a) notFound();
  const db = await getDb();
  const [bal, led, pays, team, options] = await Promise.all([balances(db, id), ledger(db, id), payoutsFor(db, id), downline(id), associateSelect()]);
  return (
    <>
      <PageHeader title={a.user.name} subtitle={`${a.assoc.associateCode} · ${a.user.email} · ${a.user.phone ?? ""}`} actions={<StatusBadge status={a.user.status} />} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Awaiting approval" value={formatINR(bal.earned)} />
        <StatCard label="Payable" value={formatINR(bal.payable)} tone={bal.payable < 0 ? "danger" : undefined} sub={bal.payable < 0 ? "negative — recovered from next payout" : undefined} />
        <StatCard label="Paid" value={formatINR(bal.paid)} tone="success" />
        <StatCard label="On hold" value={formatINR(bal.held)} />
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 font-display text-xl">Profile & KYC</h3>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted">PAN</dt><dd>{a.assoc.pan ?? "—"}</dd><dt className="text-muted">Aadhaar</dt><dd>{a.assoc.aadhaarMasked ?? "—"}</dd>
            <dt className="text-muted">Address</dt><dd>{a.assoc.address ?? "—"}</dd><dt className="text-muted">Joined</dt><dd>{formatDate(a.assoc.joinedOn)}</dd>
            <dt className="text-muted">Bank</dt><dd>{a.bank ? `${a.bank.bank ?? ""} · ${a.bank.accountName ?? ""} · ${a.bank.accountNo ? `••••${a.bank.accountNo.slice(-4)}` : ""} · ${a.bank.ifsc ?? ""}` : "—"}</dd>
          </dl>
          <h4 className="mb-2 mt-5 text-sm font-medium">Downline</h4>
          {team.length === 0 ? <p className="text-sm text-muted">No associates under them.</p> : <ul className="space-y-1 text-sm">{team.map((t) => <li key={t.id} style={{ paddingLeft: (t.depth - 1) * 16 }}><Link href={`/admin/associates/${t.id}`} className="hover:underline">{t.name}</Link> <Badge>{t.code}</Badge></li>)}</ul>}
        </Card>
        <AssociateControls id={id} status={a.user.status} parentId={a.assoc.parentAssociateId} options={options} />
      </div>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-xl">Commission ledger</h2><a href={`/admin/statements/${id}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"><Download className="size-4" /> Excel statement</a></div>
      {led.length === 0 ? <p className="mb-8 text-sm text-muted">No commission entries yet.</p> : (
        <Table className="mb-8">
          <thead><tr><Th>Date</Th><Th>Booking</Th><Th>Details</Th><Th>Status</Th><Th className="text-right">Amount</Th><Th className="text-right">Balance</Th></tr></thead>
          <tbody>{[...led].reverse().map((r) => (
            <tr key={r.id} className={r.status === "reversed" ? "opacity-50" : ""}>
              <Td className="whitespace-nowrap">{formatDate(r.at)}</Td><Td>{r.bookingNo}<div className="text-xs text-muted">{r.customer}</div></Td><Td className="max-w-xs text-xs text-muted">{r.explanation}</Td>
              <Td><StatusBadge status={r.status === "earned" ? "pending" : r.status} /></Td>
              <Td className={`text-right tabular-nums ${r.amount < 0 ? "text-danger" : ""}`}>{formatINR(r.amount, { decimals: true })}</Td><Td className="text-right tabular-nums">{formatINR(r.running, { decimals: true })}</Td>
            </tr>))}</tbody>
        </Table>
      )}
      <h2 className="mb-3 text-xl">Payouts</h2>
      {pays.length === 0 ? <p className="text-sm text-muted">No payouts yet.</p> : (
        <Table><thead><tr><Th>Voucher</Th><Th>Date</Th><Th className="text-right">Gross</Th><Th className="text-right">TDS</Th><Th className="text-right">Net</Th><Th><span className="sr-only">PDF</span></Th></tr></thead>
          <tbody>{pays.map(({ p }) => <tr key={p.id}><Td className="font-medium">{p.voucherNo}</Td><Td>{formatDate(p.paidOn)}</Td><Td className="text-right tabular-nums">{formatINR(p.grossAmount, { decimals: true })}</Td><Td className="text-right tabular-nums">{formatINR(p.tdsAmount, { decimals: true })}</Td><Td className="text-right tabular-nums font-medium">{formatINR(p.netAmount, { decimals: true })}</Td><Td><a className="text-xs text-accent hover:underline" target="_blank" href={`/admin/vouchers/${p.id}`}>Voucher PDF</a></Td></tr>)}</tbody></Table>
      )}
    </>
  );
}
