import * as schema from "./schema";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { AsyncLocalStorage } from "node:async_hooks";

export type DB = PgliteDatabase<typeof schema>;

const g = globalThis as unknown as { __db?: DB; __dbPromise?: Promise<DB>; __pg?: unknown };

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

async function initRootDb(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const postgres = (await import("postgres")).default;
    const client = postgres(url, { max: 10, prepare: false });
    g.__db = drizzlePg(client, { schema }) as unknown as DB;
    return g.__db;
  }

  const { PGlite } = await import("@electric-sql/pglite");
  // Vercel's filesystem is read-only: with no DATABASE_URL, run the bundled demo snapshot in memory automatically.
  const onVercel = !!process.env.VERCEL;
  const dir = process.env.PGLITE_DIR ?? (onVercel ? "memory" : ".data/pglite");
  const useSnapshot = process.env.DEMO_SNAPSHOT === "1" || onVercel;
  const fs = await import("node:fs");
  if (dir !== "memory") fs.mkdirSync(dir, { recursive: true });
  // Hosted demo (e.g. Netlify): load the pre-seeded snapshot into memory. Data resets whenever the server instance restarts.
  const snap = dir === "memory" ? ["demo-snapshot/pg.tgz", "/var/task/demo-snapshot/pg.tgz"].find((p) => fs.existsSync(p)) : undefined;
  // Cap Postgres buffer allocations in serverless memory mode (default shared_buffers is 128 MB, tight in 1024 MB Lambdas).
  const memStartParams = dir === "memory"
    ? [...PGlite.defaultStartParams, "-c", "shared_buffers=2MB", "-c", "work_mem=1MB", "-c", "maintenance_work_mem=4MB", "-c", "wal_buffers=512kB", "-c", "temp_buffers=1MB"]
    : undefined;
  let client: InstanceType<typeof PGlite>;
  if (snap && useSnapshot) {
    const loadDataDir = new Blob([fs.readFileSync(snap)]);
    client = new PGlite({ loadDataDir, startParams: memStartParams });
  } else {
    client = dir === "memory" ? new PGlite({ startParams: memStartParams }) : new PGlite(dir);
  }
  await client.waitReady;
  g.__db = drizzlePglite(client, { schema });
  return g.__db;
}

/** The privileged (table-owner) connection. RLS does not apply to it — use only for staff and system work. */
export function getRootDb(): Promise<DB> {
  if (g.__db) return Promise.resolve(g.__db);
  // Deduplicate concurrent cold-start calls so SSR never spins up multiple PGlite WASM instances.
  if (!g.__dbPromise) {
    g.__dbPromise = initRootDb().catch((err) => {
      g.__dbPromise = undefined;
      throw err;
    });
  }
  return g.__dbPromise;
}

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Executor = DB | Tx;
export { schema };
export type { PgDatabase };
