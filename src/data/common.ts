import { sql } from "drizzle-orm";
import { schema, type Executor } from "@/db";
import type { Role } from "@/lib/rbac";

export type Actor = { id: string; role: Role; name: string; ip?: string };

export class DomainError extends Error {
  constructor(message: string, public code: "invalid" | "conflict" | "not_found" | "forbidden" = "invalid") {
    super(message);
  }
}

/** Atomically allocates the next sequential number, e.g. RCP/2026-27/000042. Must run inside the caller's transaction. */
export async function nextNumber(tx: Executor, key: string, prefix: string, pad = 6): Promise<string> {
  const res = await tx.execute(sql`
    insert into counters (key, value) values (${key}, 1)
    on conflict (key) do update set value = counters.value + 1
    returning value`);
  const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as { value: number }[];
  return `${prefix}${String(rows[0].value).padStart(pad, "0")}`;
}

/** Indian financial year label, e.g. 2026-27. */
export function financialYear(d = new Date()): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}

export async function audit(
  tx: Executor,
  actor: Actor,
  action: string,
  entity: string,
  entityId: string | null,
  before: unknown,
  after: unknown,
) {
  await tx.insert(schema.auditLogs).values({
    actorId: actor.id,
    actorName: actor.name,
    action,
    entity,
    entityId,
    before: (before ?? null) as never,
    after: (after ?? null) as never,
    ip: actor.ip ?? null,
  });
}
