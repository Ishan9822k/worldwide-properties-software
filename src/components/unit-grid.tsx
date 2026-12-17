"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { cn, Button, StatusBadge } from "./ui";
import { formatINR } from "@/lib/money";
import { formatArea, formatDateTime } from "@/lib/format";
import { holdUnitAction, releaseUnitAction } from "@/app/admin/actions";

export type GridUnit = {
  id: string; unit_no: string; type: string; area: number; area_unit: string; facing: string | null; total_price: number; status: string;
  hold_until: string | null; booking_id: string | null; customer_name: string | null; customer_id: string | null; associate_name: string | null; paid: number; booking_total: number | null;
};

const colour: Record<string, string> = {
  available: "border-success/40 bg-success-soft text-success hover:border-success",
  hold: "border-warning/40 bg-warning-soft text-warning hover:border-warning",
  booked: "border-info/40 bg-info-soft text-info hover:border-info",
  sold: "border-accent/50 bg-accent-soft text-accent hover:border-accent",
  cancelled: "border-danger/40 bg-danger-soft text-danger",
};

export function UnitGrid({ units, projectId, canWrite }: { units: GridUnit[]; projectId: string; canWrite: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const u = units.find((x) => x.id === sel) ?? null;
  const shown = units.filter((x) => filter === "all" || x.status === filter);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setErr(null);
    start(async () => { const r = await fn(); if (!r.ok) setErr(r.error ?? "Failed"); });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div>
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter units by status">
          {["all", "available", "hold", "booked", "sold"].map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={cn("rounded-full border px-3 py-1 text-xs font-medium capitalize", filter === f ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2")}>
              {f} {f === "all" ? `(${units.length})` : `(${units.filter((x) => x.status === f).length})`}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
          {shown.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} aria-label={`Unit ${x.unit_no}, ${x.status}`} aria-pressed={sel === x.id}
              className={cn("rounded-xl border-2 p-2 text-left transition-all", colour[x.status], sel === x.id && "ring-2 ring-primary ring-offset-2 ring-offset-background")}>
              <span className="block text-sm font-semibold">{x.unit_no}</span>
              <span className="block text-[10px] opacity-80">{(x.area / 100).toLocaleString("en-IN")} {x.area_unit}</span>
            </button>
          ))}
        </div>
      </div>

      <aside aria-live="polite" className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-card lg:sticky lg:top-6 lg:self-start">
        {!u ? <p className="text-sm text-muted">Select a unit to see its price, buyer and payments.</p> : (
          <div className="space-y-3 text-sm">
            <div className="flex items-start justify-between"><h3 className="font-display text-2xl">Unit {u.unit_no}</h3><StatusBadge status={u.status} /></div>
            <dl className="grid grid-cols-2 gap-y-2">
              <dt className="text-muted">Area</dt><dd>{formatArea(u.area, u.area_unit)}</dd>
              <dt className="text-muted">Facing</dt><dd>{u.facing ?? "—"}</dd>
              <dt className="text-muted">Price</dt><dd className="font-medium">{formatINR(u.total_price)}</dd>
            </dl>
            {u.status === "hold" && <p className="rounded-lg bg-warning-soft p-2 text-xs text-warning">Held until {formatDateTime(u.hold_until)}</p>}
            {u.booking_id && (
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-xs uppercase tracking-wide text-muted">Buyer</p>
                <Link href={`/admin/customers/${u.customer_id}`} className="font-medium hover:underline">{u.customer_name}</Link>
                <p className="text-xs text-muted">via {u.associate_name ?? "Direct"}</p>
                <p className="mt-2 text-xs">Paid {formatINR(u.paid)} of {formatINR(u.booking_total ?? 0)}</p>
                <Link href={`/admin/bookings/${u.booking_id}`} className="mt-1 inline-block text-xs font-medium text-accent hover:underline">View booking →</Link>
              </div>
            )}
            {err && <p role="alert" className="text-xs text-danger">{err}</p>}
            {canWrite && (u.status === "available" || u.status === "hold") && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Link href={`/admin/bookings/new?unit=${u.id}`} className="inline-flex h-8 items-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg">Book unit</Link>
                {u.status === "available"
                  ? <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => holdUnitAction(u.id, projectId, 48))}>Hold 48h</Button>
                  : <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => releaseUnitAction(u.id, projectId))}>Release hold</Button>}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
