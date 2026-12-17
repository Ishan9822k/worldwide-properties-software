import * as schema from "./schema";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase } from "drizzle-orm/pg-core";

export type DB = PgliteDatabase<typeof schema>;

const g = globalThis as unknown as { __db?: DB; __pg?: unknown };

/**
 * Dev: embedded Postgres (PGlite) persisted in .data/pglite — zero setup.
 * Prod: set DATABASE_URL to Postgres/Supabase. Both speak the same Postgres dialect.
 * (Typed as PgliteDatabase; the postgres-js driver exposes the identical query API.)
 */
export async function getDb(): Promise<DB> {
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
    const client = dir === "memory" ? new PGlite() : new PGlite(dir);
    g.__db = drizzlePglite(client, { schema });
  }
  return g.__db!;
}

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Executor = DB | Tx;
export { schema };
export type { PgDatabase };
