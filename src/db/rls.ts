import { sql } from "drizzle-orm";
import { getRootDb, scope } from "./index";
import type { Actor } from "@/data/common";

/**
 * Runs `fn` so that every getDb() call inside it executes under Postgres Row Level Security.
 * For associates and customers: opens ONE transaction, sets app.user_id / app.role, and does SET LOCAL ROLE app_restricted
 * (a role with no BYPASSRLS, least-privilege grants and the policies from drizzle/0003_rls.sql). Even a buggy query here
 * cannot read another user's rows, because the database filters them. Staff actors pass straight through.
 */
export async function runAs<T>(actor: Pick<Actor, "id" | "role">, fn: () => Promise<T>): Promise<T> {
  if (actor.role !== "associate" && actor.role !== "customer") return fn();
  if (scope.getStore()) return fn(); // already inside a scoped transaction
  const root = await getRootDb();
  return root.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${actor.id}, true), set_config('app.role', ${actor.role}, true)`);
    await tx.execute(sql`set local role app_restricted`);
    return scope.run(tx, fn);
  });
}

/** Wraps a data function whose first argument is the Actor so it always runs under RLS (for associate/customer actors). */
export function scoped<A extends [Actor, ...never[]] | [Actor, ...unknown[]], R>(fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return (...a: A) => runAs(a[0], () => fn(...a));
}
