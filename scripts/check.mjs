// Static checks without dependencies: JS syntax, level rules (good and bad cases), export paths.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { checkLevel } from "../src/level-check.js";

const root = new URL("..", import.meta.url).pathname;
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? "pass" : "FAIL"} ${msg}`); if (!cond) fail++; };

for (const f of [...readdirSync(join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => join("src", f)), "tools/validate-level.mjs", "scripts/build.mjs"]) {
  const r = spawnSync(process.execPath, ["--check", join(root, f)], { encoding: "utf8" });
  ok(r.status === 0, `node --check ${f}${r.status ? " " + r.stderr : ""}`);
}

const good = JSON.parse(readFileSync(join(root, "levels/harbor-town.json"), "utf8"));
ok(checkLevel(good, "harbor-town") === null, "harbor-town passes");
const cases = [
  [{ ...good, coins: 60 }, "coins above 50"],
  [{ ...good, deliveries: 10, coins: 51 }, "pay above 1000"],
  [{ ...good, theme: "moon" }, "unknown theme"],
  [{ ...good, extra: 1 }, "unknown field"],
  [{ ...good, gridSize: 3.5 }, "fractional grid"],
  [{ ...good, id: "Bad Id" }, "bad id"],
  [{ ...good, roadWidth: 112, blockSize: 240 }, "road too wide"],
  [{ ...good, name: "" }, "empty name"],
];
for (const [lvl, label] of cases) ok(checkLevel(lvl, lvl.id) !== null, `rejects ${label}: ${checkLevel(lvl, lvl.id)}`);
ok(checkLevel(good, "other") !== null, "rejects id that does not match file name");

const html = readFileSync(join(root, "dist/index.html"), "utf8");
for (const m of html.matchAll(/(?:src|href|content)="([^"]+\.(?:js|css|svg|webp))"/g)) {
  ok(!m[1].startsWith("/") && !/^https?:/.test(m[1]), `relative asset ${m[1]}`);
  ok(existsSync(join(root, "dist", m[1])), `dist has ${m[1]}`);
}
for (const tag of ["<title>", 'name="description"', 'property="og:title"', 'property="og:image"', 'rel="icon"']) ok(html.includes(tag), `index.html has ${tag}`);
const js = readdirSync(join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(root, "src", f), "utf8")).join("\n");
ok(!/https?:\/\//.test(js), "no absolute URLs in game code");
ok(!/XMLHttpRequest|sendBeacon|WebSocket/.test(js), "no tracking or socket calls in game code");
process.exit(fail ? 1 : 0);
