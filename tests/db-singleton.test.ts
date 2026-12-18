import { describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;

const { getRootDb } = await import("@/db");
const { runMigrations } = await import("@/db/migrate");
const { getDashboard } = await import("@/data/dashboard");

describe("database singleton and dashboard aggregation", () => {
  it("deduplicates concurrent getRootDb calls to a single instance", async () => {
    const dbs = await Promise.all([getRootDb(), getRootDb(), getRootDb(), getRootDb()]);
    for (const db of dbs) expect(db).toBe(dbs[0]);
  });

  it("loads dashboard stats cleanly via batched queries", async () => {
    await runMigrations();
    const d = await getDashboard();
    expect(d.projects).toBe(0);
    expect(d.units.total).toBe(0);
    expect(d.trend).toHaveLength(6);
  });
});
