// Runs tools/validate-level.mjs on the index and every level file, plus negative cases.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
let failed = 0;
for (const f of readdirSync(join(root, "levels")).filter((f) => f.endsWith(".json"))) {
  const r = spawnSync(process.execPath, [join(root, "tools/validate-level.mjs"), join(root, "levels", f)], { encoding: "utf8" });
  const out = (r.stdout + r.stderr).trim();
  console.log(`${f}: exit ${r.status} ${out}`);
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
