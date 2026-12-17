// Copies the precomputed word data (data/out, see data/precompute.py) into the
// static-assets directory so it is served at /codenames/data/*.
import { cpSync, existsSync } from "node:fs";

if (!existsSync("data/out/deck/meta.json")) {
  console.error("data/out is missing: run data/precompute.py (see README)");
  process.exit(1);
}
cpSync("data/out", "dist/codenames/data", { recursive: true });
console.log("copied data/out -> dist/codenames/data");
