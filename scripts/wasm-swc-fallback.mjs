// Windows machines with Application Control (WDAC/AppLocker) block Next's native SWC .node binary.
// Next then falls back to the WASM build, looking for it in node_modules/next/wasm. This copies it there.
// Harmless elsewhere: if the wasm package isn't installed it silently does nothing.
import fs from "node:fs";
import path from "node:path";
const src = path.resolve("node_modules/@next/swc-wasm-nodejs");
const dst = path.resolve("node_modules/next/wasm/@next/swc-wasm-nodejs");
if (fs.existsSync(src) && fs.existsSync("node_modules/next")) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
  console.log("Installed WASM SWC fallback for Next.js");
}
