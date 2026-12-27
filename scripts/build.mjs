// Production export: copies the static site into dist/ with relative paths. No dependencies.
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkLevel, checkIndex } from "../src/level-check.js";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");

// refuse to ship a broken level list
const index = JSON.parse(readFileSync(join(root, "levels/index.json"), "utf8"));
const bad = checkIndex(index);
if (bad) throw new Error(`levels/index.json: ${bad}`);
for (const id of index.levels) {
  const problem = checkLevel(JSON.parse(readFileSync(join(root, `levels/${id}.json`), "utf8")), id);
  if (problem) throw new Error(`levels/${id}.json: ${problem}`);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const f of ["index.html", "favicon.svg", "cover.webp"]) {
  if (existsSync(join(root, f))) cpSync(join(root, f), join(dist, f));
  else console.warn(`missing ${f}`);
}
cpSync(join(root, "src"), join(dist, "src"), { recursive: true });
mkdirSync(join(dist, "levels"));
for (const f of readdirSync(join(root, "levels"))) {
  if (f.endsWith(".json")) cpSync(join(root, "levels", f), join(dist, "levels", f));
}
console.log(`built dist/ (${readdirSync(dist).join(", ")})`);
