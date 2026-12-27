#!/usr/bin/env node
// Check one level file with plain Node.
// Usage: node tools/validate-level.mjs levels/<id>.json
// Prints "ok" and exits 0, or names the problem and exits 1.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { checkLevel, checkIndex } from "../src/level-check.js";

const file = process.argv[2];
if (!file) {
  console.error("usage: node tools/validate-level.mjs levels/<id>.json");
  process.exit(1);
}
let data;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (err) {
  console.error(`${file}: cannot read JSON: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
const name = basename(file, ".json");
const problem = name === "index" ? checkIndex(data) : checkLevel(data, name);
if (problem) {
  console.error(`${file}: ${problem}`);
  process.exit(1);
}
console.log("ok");
