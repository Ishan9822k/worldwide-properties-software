import * as schema from "./schema";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { AsyncLocalStorage } from "node:async_hooks";

export type DB = PgliteDatabase<typeof schema>;

const g = globalThis as unknown as { __db?: DB; __pg?: unknown };

/**
 * Dev: embedded Postgres (PGlite) persisted in .data/pglite — zero setup.
 * Prod: set DATABASE_URL to Postgres/Supabase. Both speak the same Postgres dialect.
 * (Typed as PgliteDatabase; the postgres-js driver exposes the identical query API.)
 */
export async function getDb(): Promise<DB> {
  const scoped = scope.getStore(); // inside runAs(): every query runs as the restricted role with RLS in force
  if (scoped) return scoped as unknown as DB;
  return getRootDb();
}

/** Request-scoped executor installed by runAs() (see src/db/rls.ts). */
export const scope = new AsyncLocalStorage<Executor>();

/** The privileged (table-owner) connection. RLS does not apply to it — use only for staff and system work. */
export async function getRootDb(): Promise<DB> {
  if (g.__db) return g.__db;
  const url = process.env.DATABASE_URL;
  if (url) {
    const postgres = (await import("postgres")).default;
    const client = postgres(url, { max: 10, prepare: false });
    g.__db = drizzlePg(client, { schema }) as unknown as DB;
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR ?? ".data/pglite";
    if (dir !== "memory") (await import("node:fs")).mkdirSync(dir, { recursive: true });
    // Hosted demo (e.g. Netlify): load the pre-seeded snapshot into memory. Data resets whenever the server instance restarts.
    const fs = await import("node:fs");
    const snap = dir === "memory" ? ["demo-snapshot/pg.tgz", "/var/task/demo-snapshot/pg.tgz"].find((p) => fs.existsSync(p)) : undefined;
    const client = snap && process.env.DEMO_SNAPSHOT === "1"
      ? new PGlite({ loadDataDir: new Blob([fs.readFileSync(snap)]) })
      : dir === "memory" ? new PGlite() : new PGlite(dir);
    g.__db = drizzlePglite(client, { schema });
  }
  return g.__db!;
}

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Executor = DB | Tx;
export { schema };
export type { PgDatabase };
