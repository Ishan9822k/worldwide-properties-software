"use client";
import { useActionState } from "react";
import { Button, Card } from "./ui";
import { importUnitsAction } from "@/app/admin/actions";
import type { ActionResult } from "@/lib/action";

type R = ActionResult<{ created: number; skipped: string[] }> | null;

export function ImportUnits({ projectId }: { projectId: string }) {
  const [state, run, pending] = useActionState<R, FormData>((_p, f) => importUnitsAction(projectId, null, f), null);
  return (
    <Card className="p-5">
      <h3 className="font-display text-lg">Bulk import units</h3>
      <p className="mb-3 mt-1 text-xs text-muted">CSV with columns <code>unit_no, area, base_price</code> (required) and <code>type, area_unit, facing, extra_charges</code>. Prices in ₹.</p>
      <form action={run} className="flex flex-wrap items-center gap-3">
        <input type="file" name="file" accept=".csv,text/csv" required aria-label="CSV file" className="text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5" />
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Importing…" : "Import"}</Button>
      </form>
      {state?.ok && <p role="status" className="mt-3 text-sm text-success">Imported {state.data?.created} units{state.data?.skipped.length ? `; skipped ${state.data.skipped.length} (${state.data.skipped.slice(0, 5).join(", ")}${state.data.skipped.length > 5 ? "…" : ""})` : ""}.</p>}
      {state && !state.ok && <p role="alert" className="mt-3 text-sm text-danger">{state.error}</p>}
    </Card>
  );
}
