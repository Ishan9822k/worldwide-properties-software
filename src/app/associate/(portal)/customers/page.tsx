import Link from "next/link";
import { listCustomers } from "@/data/queries";
import { Badge, buttonClass, Card, EmptyState } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/money";

export const metadata = { title: "My customers" };
export const dynamic = "force-dynamic";

export default async function MyCustomers() {
  const s = await requireSession({ role: "associate" });
  const { rows } = await listCustomers({ id: s.userId, role: "associate", name: s.name }, {}); // scoped to my customers by the data layer
  return (
    <>
      <div className="mb-6 flex items-center justify-between"><h1 className="text-3xl font-semibold">My customers</h1><Link href="/associate/customers/new" className={buttonClass({ size: "sm" })}>+ Add</Link></div>
      {rows.length === 0 ? <EmptyState title="No customers yet" /> : <div className="space-y-3">{rows.map((c) => (
        <Link key={c.id} href={`/associate/customers/${c.id}`}><Card className="mb-3 p-4">
          <div className="flex justify-between"><p className="font-medium">{c.name}</p>{c.invested > c.paid ? <Badge tone="warning">due {formatINR(c.invested - c.paid)}</Badge> : c.invested ? <Badge tone="success">settled</Badge> : <Badge>no booking</Badge>}</div>
          <p className="text-xs text-muted">{c.phone}</p>
          {c.invested > 0 && <p className="mt-2 text-xs">Invested {formatINR(c.invested)} · Paid {formatINR(c.paid)}</p>}</Card></Link>))}</div>}
    </>
  );
}
