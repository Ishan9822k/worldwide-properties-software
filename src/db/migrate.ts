import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePg } from "drizzle-orm/postgres-js/migrator";
import { getDb } from "./index";

export async function runMigrations() {
  const db = await getDb();
  if (process.env.DATABASE_URL) await migratePg(db as never, { migrationsFolder: "./drizzle" });
  else await migratePglite(db, { migrationsFolder: "./drizzle" });
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  runMigrations().then(() => { console.log("Migrations applied."); process.exit(0); }, (e) => { console.error(e); process.exit(1); });
}
