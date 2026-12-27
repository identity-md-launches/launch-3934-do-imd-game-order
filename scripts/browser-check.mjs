// Plays the built game in headless Chromium over the DevTools protocol. No npm dependencies.
// Usage: CHROME=/path/to/chrome node scripts/browser-check.mjs [outDir] [--cover]
// Serves dist/ under /preview/ from this process, drives the game with real key, mouse and
// touch events, and writes screenshots to outDir (default test/scratch/browser-check).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, extname } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");
const out = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : join(root, "test/scratch/browser-check");
const makeCover = process.argv.includes("--cover");
mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME || "chromium";

const results = [];
const check = (ok, msg) => { results.push({ ok, msg }); console.log(`${ok ? "pass" : "FAIL"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- static server, with an alternate level list under /alt/ to test skipping and losing ----
const quick = { ...JSON.parse(readFileSync(join(dist, "levels/harbor-town.json"), "utf8")), id: "quick-test", name: "Quick test", startTime: 30, traffic: 0, trafficGrowth: 0 };
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let path = url.pathname;
  const alt = path.startsWith("/alt/");
  if (alt) {
    if (path === "/alt/levels/index.json") return res.end(JSON.stringify({ levels: ["broken-level", "quick-test"] }));
    if (path === "/alt/levels/broken-level.json") return res.end('{"id":"broken-level","coins":999}');
    if (path === "/alt/levels/quick-test.json") return res.end(JSON.stringify(quick));
    path = path.replace("/alt/", "/preview/");
  }
  if (!path.startsWith("/preview/")) { res.statusCode = 404; return res.end(); }
  let file = join(dist, path.slice("/preview/".length) || "index.html");
  if (file.endsWith("/")) file += "index.html";
  if (!existsSync(file)) { res.statusCode = 404; return res.end("missing"); }
  res.setHeader("content-type", types[extname(file)] || "application/octet-stream");
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---- browser ----
const profile = `/dev/shm/kc-check-${process.pid}`;
const port = 9300 + (process.pid % 500);
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--disk-cache-size=1",
  "--autoplay-policy=no-user-gesture-required", "about:blank",
], { stdio: "ignore" });
let wsUrl = "";
for (let i = 0; i < 100 && !wsUrl; i++) {
  await sleep(150);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    wsUrl = list.find((t) => t.type === "page")?.webSocketDebuggerUrl || "";
  } catch {}
}
if (!wsUrl) { console.error("Chromium did not start"); process.exit(2); }

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0;
const pending = new Map();
const events = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  else events.push(m);
});
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
const state = () => evalJs("window.__kc.state()");
const shot = async (name, format = "png") => {
  const r = await send("Page.captureScreenshot", { format, quality: format === "png" ? undefined : 88 });
  const file = join(out, `${name}.${format}`);
  writeFileSync(file, Buffer.from(r.data, "base64"));
  return file;
};
const KEYS = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Space: 32, KeyP: 80, KeyR: 82, Escape: 27, KeyM: 77 };
const keyName = (code) => (code === "Space" ? " " : code.startsWith("Key") ? code.slice(3).toLowerCase() : code);
const key = (type, code) => send("Input.dispatchKeyEvent", { type, code, key: keyName(code), windowsVirtualKeyCode: KEYS[code] });
const tap = async (code) => { await key("keyDown", code); await key("keyUp", code); };
const centerOf = (sel) => evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, bottom: r.bottom, right: r.right }; })()`);
const click = async (sel) => {
  const c = await centerOf(sel);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: 1 });
};
const viewport = (width, height, mobile = false) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: "window.__calls = []; window.PlayToEarn = { start(){__calls.push('start')}, coin(){__calls.push('coin')}, task(){__calls.push('task')}, end(){__calls.push('end')} };",
});
const calls = async () => {
  const list = await evalJs("window.__calls");
  const count = (n) => list.filter((c) => c === n).length;
  return { start: count("start"), coin: count("coin"), task: count("task"), end: count("end"), list };
};
const load = async (path) => {
  await send("Page.navigate", { url: base + path });
  for (let i = 0; i < 60; i++) {
    await sleep(100);
    if (await evalJs("!!window.__kc && window.__kc.state().levels.length > 0").catch(() => false)) break;
  }
  await sleep(300);
};

// ---- 1. first screen at several widths ----
for (const [w, h, mobile] of [[320, 568, true], [390, 844, true], [844, 390, true], [1440, 900, false]]) {
  await viewport(w, h, mobile);
  await load("/preview/");
  const m = await evalJs(`({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, levels: document.querySelectorAll('.level').length })`);
  const start = await centerOf("#btn-start");
  const title = await centerOf("h1");
  check(m.sw <= m.iw && m.sh <= m.ih, `${w}x${h}: no page scroll (scroll ${m.sw}x${m.sh}, view ${m.iw}x${m.ih})`);
  check(m.levels === 3, `${w}x${h}: menu lists ${m.levels} levels from levels/index.json`);
  check(start.bottom <= h && title.y > 0, `${w}x${h}: title and Start button on the first screen (Start bottom ${Math.round(start.bottom)})`);
  check(start.h >= 44, `${w}x${h}: Start button is ${Math.round(start.h)}px tall`);
  await shot(`menu-${w}x${h}`);
}
check((await calls()).list.length === 0, "nothing reported to PlayToEarn before Start");

// ---- 2. keyboard round on a desktop screen ----
await viewport(1280, 800, false);
await load("/preview/");
await click("#btn-start");
await sleep(200);
let s = await state();
check(s.mode === "play", `Start begins a round with one click (mode ${s.mode})`);
check((await calls()).start === 1, "PlayToEarn.start() called once");
const p0 = { x: s.car.x, y: s.car.y };
await key("keyDown", "ArrowUp");
await sleep(900);
await key("keyUp", "ArrowUp");
s = await state();
check(Math.hypot(s.car.x - p0.x, s.car.y - p0.y) > 60, `ArrowUp drives the car (moved ${Math.round(Math.hypot(s.car.x - p0.x, s.car.y - p0.y))}px)`);
await sleep(1200);

// Autopilot: follow the road grid with arrow keys to the parcel markers.
const held = new Set();
const setKey = async (code, on) => { if (on && !held.has(code)) { held.add(code); await key("keyDown", code); } else if (!on && held.has(code)) { held.delete(code); await key("keyUp", code); } };
const planPath = (st) => {
  const { C, R, N } = st.grid;
  const node = (i, j) => ({ x: i * C + R / 2, y: j * C + R / 2 });
  const clamp = (v) => Math.max(0, Math.min(N, v));
  const ci = clamp(Math.round((st.car.x - R / 2) / C));
  const cj = clamp(Math.round((st.car.y - R / 2) / C));
  const t = st.round.target;
  const ti = (t.x - R / 2) / C;
  const tj = (t.y - R / 2) / C;
  let ei, ej;
  if (Math.abs(ti - Math.round(ti)) < 0.05) { ei = Math.round(ti); ej = Math.abs(Math.floor(tj) - cj) < Math.abs(Math.ceil(tj) - cj) ? Math.floor(tj) : Math.ceil(tj); }
  else { ej = Math.round(tj); ei = Math.abs(Math.floor(ti) - ci) < Math.abs(Math.ceil(ti) - ci) ? Math.floor(ti) : Math.ceil(ti); }
  const path = [node(ci, cj)];
  let i = ci, j = cj;
  while (i !== ei) { i += Math.sign(ei - i); path.push(node(i, j)); }
  while (j !== ej) { j += Math.sign(ej - j); path.push(node(i, j)); }
  path.push({ x: t.x, y: t.y, final: true });
  return path;
};
let coverDone = false;
const autopilot = async (goalTasks, maxMs, onTask) => {
  let st = await state();
  let path = planPath(st);
  let carrying = st.round.carrying;
  let tasks = st.round.tasks;
  let stuck = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    st = await state();
    if (st.mode !== "play") break;
    if (st.round.carrying !== carrying || st.round.tasks !== tasks) {
      if (st.round.tasks !== tasks && onTask) await onTask(st);
      carrying = st.round.carrying; tasks = st.round.tasks;
      if (tasks >= goalTasks) break;
      path = planPath(st);
    }
    if (makeCover && !coverDone && st.round.tasks >= 1) {
      const size = st.grid.N * st.grid.C + st.grid.R;
      const sp = Math.hypot(st.car.vx, st.car.vy);
      if (sp > 160 && Math.min(st.car.x, st.car.y, size - st.car.x, size - st.car.y) > 700) {
        await setKey("ArrowLeft", false); await setKey("ArrowRight", false);
        const f = await shot("cover", "webp");
        writeFileSync(join(root, "cover.webp"), readFileSync(f));
        coverDone = true;
      }
    }
    while (path.length > 1 && Math.hypot(path[0].x - st.car.x, path[0].y - st.car.y) < 42) path.shift();
    const wp = path[0];
    const dx = wp.x - st.car.x, dy = wp.y - st.car.y;
    const dist = Math.hypot(dx, dy);
    let err = Math.atan2(dy, dx) - st.car.a;
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;
    const speed = Math.hypot(st.car.vx, st.car.vy);
    let want = Math.abs(err) > 0.5 ? 90 : dist < 170 ? 150 : 320;
    if (wp.final && dist < 170) want = 50;
    if (speed < 15 && Math.abs(err) < 2) stuck++; else stuck = 0;
    if (stuck > 25) {
      await setKey("ArrowUp", false); await setKey("ArrowLeft", false); await setKey("ArrowRight", false);
      await setKey("ArrowDown", true); await sleep(700); await setKey("ArrowDown", false);
      stuck = 0; path = planPath(st); continue;
    }
    await setKey("ArrowUp", speed < want - 15);
    await setKey("ArrowDown", speed > want + 50);
    await setKey("ArrowLeft", err < -0.07);
    await setKey("ArrowRight", err > 0.07);
    await sleep(30);
  }
  for (const k of [...held]) await setKey(k, false);
  return state();
};
s = await autopilot(3, 150000);
if (makeCover) check(coverDone, "cover.webp captured at 1280x800 during play");
let c = await calls();
check(s.round.tasks >= 3, `autopilot delivered ${s.round.tasks} parcels by driving the roads (mode ${s.mode}, damage ${Math.round(s.round.damage)}%, ${Math.round(s.round.time)}s left, car at ${Math.round(s.car.x)},${Math.round(s.car.y)}, target ${Math.round(s.round.target.x)},${Math.round(s.round.target.y)})`);
check(c.task === s.round.tasks, `PlayToEarn.task() calls (${c.task}) match deliveries`);
check(c.coin === s.round.coins && c.coin > 0, `PlayToEarn.coin() calls (${c.coin}) match coins collected (${s.round.coins})`);
check(s.round.time > 0, `clock still running after deliveries (${Math.round(s.round.time)}s left)`);
await shot("play-1280x800");
const hudText = await evalJs("document.getElementById('hud-tasks').textContent + ' ' + document.getElementById('hud-coins').textContent");
check(hudText.startsWith(`${s.round.tasks}/`), `HUD shows parcels and coins (${hudText})`);

// ---- 3. pause, restart, menu ----
await tap("KeyP");
await sleep(150);
check((await state()).mode === "pause", "P pauses");
await shot("pause-1280x800");
await tap("KeyR");
await sleep(200);
c = await calls();
s = await state();
check(s.mode === "play" && c.end === 1 && c.start === 2 && s.round.coins === 0, `R restarts: end ${c.end}, start ${c.start}, coins reset to ${s.round.coins}`);
await click("#btn-pause");
await sleep(100);
await click("#btn-menu");
await sleep(150);
c = await calls();
check((await state()).mode === "menu" && c.end === 2, `Leaving for the menu ends the round (end ${c.end})`);
const muteBefore = await evalJs("document.getElementById('btn-mute').getAttribute('aria-pressed')");
await click("#btn-mute");
const muteAfter = await evalJs("document.getElementById('btn-mute').getAttribute('aria-pressed')");
check(muteBefore !== muteAfter, `mute button toggles (${muteBefore} to ${muteAfter})`);
await click("#btn-mute");

// ---- 4. mouse driving ----
await click("#btn-start");
await sleep(200);
s = await state();
const m0 = { x: s.car.x, y: s.car.y };
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 150 });
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 640, y: 150, button: "left", clickCount: 1 });
await sleep(1000);
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 640, y: 150, button: "left", clickCount: 1 });
s = await state();
check(Math.hypot(s.car.x - m0.x, s.car.y - m0.y) > 60, `holding the mouse drives toward it (moved ${Math.round(Math.hypot(s.car.x - m0.x, s.car.y - m0.y))}px)`);
await tap("Escape");
await sleep(100);
await click("#btn-menu");

// ---- 5. touch on a phone held sideways ----
await viewport(844, 390, true);
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await load("/preview/");
const st5 = await centerOf("#btn-start");
await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: st5.x, y: st5.y }] });
await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await sleep(300);
s = await state();
check(s.mode === "play", `tap on Start begins a round on touch (mode ${s.mode})`);
const padVisible = await evalJs("!document.getElementById('touch').hidden");
check(padVisible, "touch pedals shown on a touch screen");
const gas = await centerOf('[data-key="up"]');
const right = await centerOf('[data-key="right"]');
const t0 = { x: s.car.x, y: s.car.y, a: s.car.a };
await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: gas.x, y: gas.y, id: 1 }, { x: right.x, y: right.y, id: 2 }] });
await sleep(1000);
await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
s = await state();
check(Math.hypot(s.car.x - t0.x, s.car.y - t0.y) > 40 && Math.abs(s.car.a - t0.a) > 0.1, `Gas and Steer right pedals drive and turn with two fingers (moved ${Math.round(Math.hypot(s.car.x - t0.x, s.car.y - t0.y))}px, turned ${(s.car.a - t0.a).toFixed(2)} rad)`);
const m5 = await evalJs(`({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight })`);
check(m5.sw <= 844 && m5.sh <= 390, `no page scroll in play at 844x390 (${m5.sw}x${m5.sh})`);
await shot("play-touch-844x390");
await viewport(390, 844, true);
await sleep(300);
await shot("play-touch-390x844");
const rot = await evalJs("!document.getElementById('rotate').hidden");
check(rot, "portrait phone in play shows the turn-sideways hint");
await send("Emulation.setTouchEmulationEnabled", { enabled: false });

// ---- 6. bad level skipped, waiting loses on time and earns nothing ----
await viewport(1280, 800, false);
await load("/alt/");
s = await state();
check(s.levels.length === 1 && s.levels[0] === "quick-test", `invalid level file is skipped (menu has ${s.levels.join(", ")})`);
const before = await calls();
await click("#btn-start");
await sleep(31500);
s = await state();
c = await calls();
check(s.mode === "end", `waiting runs the clock out and ends the round (mode ${s.mode})`);
check(c.end - before.end === 1 && c.coin === before.coin && c.task === before.task, "a waiting round reports start and end only");
const endTitle = await evalJs("document.getElementById('end-title').textContent + ' | ' + document.getElementById('end-coins').textContent + ' | ' + document.getElementById('end-tasks').textContent");
check(endTitle.startsWith("Out of time"), `end screen: ${endTitle}`);
await shot("end-1280x800");
await tap("KeyR");
await sleep(200);
check((await state()).mode === "play", "R on the end screen starts a new round");

// ---- errors ----
const errors = events.filter((e) => e.method === "Runtime.exceptionThrown" || (e.method === "Runtime.consoleAPICalled" && e.params.type === "error"));
const failed = events.filter((e) => e.method === "Network.loadingFailed" || (e.method === "Network.responseReceived" && e.params.response.status >= 400));
check(errors.length === 0, `no script errors (${errors.length})`);
check(failed.length === 0, `no failed requests (${failed.map((e) => e.params.response?.url || e.params.errorText).join(", ")})`);
const external = events.filter((e) => e.method === "Network.requestWillBeSent" && !e.params.request.url.startsWith(base) && !e.params.request.url.startsWith("data:"));
check(external.length === 0, `no requests leave the site (${external.length})`);

ws.close();
chrome.kill();
server.close();
await sleep(300);
rmSync(profile, { recursive: true, force: true });
const failedCount = results.filter((r) => !r.ok).length;
console.log(`${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount ? 1 : 0);
