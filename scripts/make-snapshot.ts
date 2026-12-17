// Builds demo-snapshot/pg.tgz: a seeded Postgres data directory the Netlify deployment loads into memory on start.
import fs from "node:fs";
process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
const { seed } = await import("../src/db/seed");
const { getRootDb } = await import("../src/db");
await seed();
const client = (await getRootDb()) as unknown as { $client: { dumpDataDir: (c?: "gzip" | "none" | "auto") => Promise<Blob | File> } };
const blob = await client.$client.dumpDataDir("gzip");
fs.mkdirSync("demo-snapshot", { recursive: true });
fs.writeFileSync("demo-snapshot/pg.tgz", Buffer.from(await blob.arrayBuffer()));
console.log("Snapshot written:", fs.statSync("demo-snapshot/pg.tgz").size, "bytes");
process.exit(0);
