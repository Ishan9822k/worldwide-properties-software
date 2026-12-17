import fs from "node:fs";
import { seed } from "./seed";

if (process.env.DATABASE_URL) {
  console.error("Refusing to reset: DATABASE_URL is set (this would target a real database).");
  process.exit(1);
}
fs.rmSync(".data/pglite", { recursive: true, force: true });
seed().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
