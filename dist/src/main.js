// @ts-check
// Kerbside Courier: game state, input, physics, rendering and screens.
import { checkLevel, checkIndex } from "./level-check.js";
import { buildWorld } from "./world.js";
import { Sound } from "./audio.js";

/** @typedef {import("./world.js").Level} Level */
/** @typedef {import("./world.js").World} World */

/** The arcade's reporter. Missing everywhere except the arcade, so every call is optional. */
const p2e = () => /** @type {any} */ (window).PlayToEarn;

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const canvas = /** @type {HTMLCanvasElement} */ ($("game"));
const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { alpha: false }));
const sound = new Sound();
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- constants ----------
const CAR_LEN = 44;
const CAR_WID = 22;
const WHEELBASE = 28;
const MAX_SPEED = 470; // px/s, 10 px = 1 m
const PICKUP_RADIUS = 48;
const SLOW_ENOUGH = 110; // px/s, about 40 km/h
const COIN_RADIUS = 30;

// ---------- state ----------
/** @type {Level[]} */
let levels = [];
let levelIndex = 0;
/** @type {World | null} */
let world = null;
/** @type {"menu" | "play" | "pause" | "end"} */
let mode = "menu";
let roundOpen = false;

const car = { x: 0, y: 0, a: 0, vx: 0, vy: 0, steer: 0, slip: 0, throttle: 0 };
/** @type {{ x: number, y: number, a: number, speed: number, dir: number, from: [number, number], to: [number, number], t: number, color: string, wait: number }[]} */
let traffic = [];
/** @type {{ x1: number, y1: number, x2: number, y2: number, life: number }[]} */
let skids = [];
/** @type {{ x: number, y: number, vx: number, vy: number, life: number, max: number, color: string, size: number }[]} */
let particles = [];
const round = { time: 0, tasks: 0, coins: 0, damage: 0, carrying: false, target: { x: 0, y: 0 }, elapsed: 0, lastWarn: 0, hitCooldown: 0, score: 0 };
const cam = { x: 0, y: 0, zoom: 1, shake: 0 };
let attract = 0;

// ---------- input ----------
const keys = { up: false, down: false, left: false, right: false, drift: false };
const mouse = { down: false, x: 0, y: 0 };
/** @type {Record<string, Set<number>>} */
const padPointers = { up: new Set(), down: new Set(), left: new Set(), right: new Set(), drift: new Set() };

/** @type {Record<string, keyof typeof keys>} */
const KEYMAP = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "drift",
};

window.addEventListener("keydown", (e) => {
  const k = KEYMAP[e.code];
  if (k && mode === "play") {
    keys[k] = true;
    e.preventDefault();
    return;
  }
  if (e.code === "KeyM") toggleMute();
  if (mode === "play" && (e.code === "KeyP" || e.code === "Escape")) pause();
  else if (mode === "pause" && (e.code === "KeyP" || e.code === "Escape")) resume();
  else if ((mode === "end" || mode === "pause" || mode === "play") && e.code === "KeyR") restart();
  else if (mode === "end" && e.code === "Escape") toMenu();
});
window.addEventListener("keyup", (e) => {
  const k = KEYMAP[e.code];
  if (k) keys[k] = false;
});
window.addEventListener("blur", () => {
  for (const k of Object.keys(keys)) keys[/** @type {keyof typeof keys} */ (k)] = false;
  mouse.down = false;
  if (mode === "play") pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && mode === "play") pause();
});

canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") showTouch();
  if (mode !== "play" || e.pointerType !== "mouse") return;
  mouse.down = true;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});
const endMouse = () => { mouse.down = false; };
canvas.addEventListener("pointerup", endMouse);
canvas.addEventListener("pointercancel", endMouse);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

for (const btn of document.querySelectorAll(".pad-btn")) {
  const el = /** @type {HTMLElement} */ (btn);
  const key = /** @type {string} */ (el.dataset.key);
  const set = padPointers[key];
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    set.add(e.pointerId);
    el.setPointerCapture(e.pointerId);
    el.classList.add("on");
  });
  const release = (/** @type {PointerEvent} */ e) => {
    set.delete(e.pointerId);
    if (set.size === 0) el.classList.remove("on");
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("lostpointercapture", release);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

function showTouch() {
  if (mode === "play") $("touch").hidden = false;
  touchSeen = true;
  updateRotateHint();
}
let touchSeen = window.matchMedia("(pointer: coarse)").matches;
window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && !touchSeen) showTouch(); }, { capture: true });

function updateRotateHint() {
  const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
  $("rotate").hidden = !(mode === "play" && touchSeen && portrait);
}

// ---------- buttons ----------
const muteBtn = $("btn-mute");
function syncMute() {
  muteBtn.setAttribute("aria-pressed", String(sound.muted));
  muteBtn.setAttribute("aria-label", sound.muted ? "Turn sound on" : "Mute sound");
}
function toggleMute() {
  sound.unlock();
  sound.setMuted(!sound.muted);
  syncMute();
}
muteBtn.addEventListener("click", toggleMute);
syncMute();

$("btn-start").addEventListener("click", () => startRound());
$("btn-pause").addEventListener("click", () => pause());
$("btn-resume").addEventListener("click", () => resume());
$("btn-restart").addEventListener("click", () => restart());
$("btn-menu").addEventListener("click", () => toMenu());
$("btn-again").addEventListener("click", () => restart());
$("btn-end-menu").addEventListener("click", () => toMenu());
$("btn-next").addEventListener("click", () => {
  levelIndex = Math.min(levels.length - 1, levelIndex + 1);
  startRound();
});

// ---------- levels ----------
async function loadLevels() {
  const list = $("level-list");
  try {
    const res = await fetch("levels/index.json", { cache: "no-cache" });
    const index = await res.json();
    const problem = checkIndex(index);
    if (problem) throw new Error(problem);
    for (const id of index.levels) {
      try {
        const r = await fetch(`levels/${id}.json`, { cache: "no-cache" });
        const data = await r.json();
        const bad = checkLevel(data, id);
        if (bad) console.warn(`Skipping level ${id}: ${bad}`);
        else levels.push(/** @type {Level} */ (data));
      } catch (err) {
        console.warn(`Skipping level ${id}: cannot load it`, err);
      }
    }
  } catch (err) {
    console.warn("Cannot read levels/index.json", err);
  }
  if (levels.length === 0) {
    list.innerHTML = '<p class="muted">No towns could be loaded. Serve this folder from a web server and reload.</p>';
    return;
  }
  const saved = localStorage.getItem("kc.level");
  levelIndex = Math.max(0, levels.findIndex((l) => l.id === saved));
  renderLevelList();
  selectLevel(levelIndex);
  $("btn-start").removeAttribute("disabled");
}

function renderLevelList() {
  const list = $("level-list");
  list.textContent = "";
  levels.forEach((lvl, i) => {
    const label = document.createElement("label");
    label.className = "level";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "level";
    input.value = lvl.id;
    input.checked = i === levelIndex;
    input.addEventListener("change", () => selectLevel(i));
    const name = document.createElement("span");
    name.className = "level-name";
    name.textContent = lvl.name;
    const best = document.createElement("span");
    best.className = "level-best";
    const b = getBest(lvl.id);
    best.textContent = b > 0 ? `Best ${b.toLocaleString("en-US")}` : "New";
    label.append(input, name, best);
    list.append(label);
  });
}

/** @param {number} i */
function selectLevel(i) {
  levelIndex = i;
  localStorage.setItem("kc.level", levels[i].id);
  $("level-desc").textContent = levels[i].description;
  world = buildWorld(levels[i]);
  minimap = null;
  traffic = [];
  attract = 0;
}

/** @param {string} id */
function getBest(id) {
  return Number(localStorage.getItem(`kc.best.${id}`) || 0);
}

// ---------- round flow ----------
function startRound() {
  if (levels.length === 0) return;
  sound.unlock();
  sound.click();
  const lvl = levels[levelIndex];
  world = buildWorld(lvl);
  minimap = null;
  car.x = world.start.x;
  car.y = world.start.y;
  car.a = -Math.PI / 2;
  car.vx = car.vy = car.steer = car.slip = car.throttle = 0;
  round.time = lvl.startTime;
  round.tasks = 0;
  round.coins = 0;
  round.damage = 0;
  round.carrying = false;
  round.elapsed = 0;
  round.lastWarn = 0;
  round.hitCooldown = 0;
  round.score = 0;
  skids = [];
  particles = [];
  traffic = [];
  for (let i = 0; i < lvl.traffic; i++) spawnTraffic();
  newTarget();
  cam.x = car.x;
  cam.y = car.y;
  for (const k of Object.keys(keys)) keys[/** @type {keyof typeof keys} */ (k)] = false;
  showScreen(null);
  mode = "play";
  roundOpen = true;
  $("hud").hidden = false;
  $("btn-pause").hidden = false;
  $("touch").hidden = !touchSeen;
  updateRotateHint();
  sound.startEngine();
  updateHud(true);
  toast("Pick up the parcel at the blue marker");
  canvas.focus();
  p2e()?.start();
}

/** Close the round once, whatever the reason. */
function closeRound() {
  if (!roundOpen) return;
  roundOpen = false;
  p2e()?.end();
}

/** @param {boolean} won @param {string} reason */
function finish(won, reason) {
  if (mode !== "play") return;
  const lvl = levels[levelIndex];
  const bonus = won ? Math.round(round.time) * 20 : 0;
  round.score = round.coins * 100 + round.tasks * 500 + bonus;
  const prev = getBest(lvl.id);
  const best = Math.max(prev, round.score);
  localStorage.setItem(`kc.best.${lvl.id}`, String(best));
  mode = "end";
  sound.quietDrive();
  won ? sound.win() : sound.lose();
  closeRound();
  $("end-title").textContent = won ? "Shift complete" : reason === "time" ? "Out of time" : "Van wrecked";
  $("end-reason").textContent = won
    ? `Every parcel delivered with ${Math.round(round.time)} seconds to spare.`
    : reason === "time"
      ? "The clock ran out. Deliveries add time, so keep them moving."
      : "Too many crashes. Brake before corners and watch for traffic.";
  $("end-tasks").textContent = `${round.tasks} of ${lvl.deliveries}`;
  $("end-coins").textContent = `${round.coins} of ${lvl.coins}`;
  $("end-score").textContent = round.score.toLocaleString("en-US") + (round.score > prev && round.score > 0 ? " (new best)" : "");
  $("end-best").textContent = best.toLocaleString("en-US");
  $("btn-next").hidden = !(won && levelIndex < levels.length - 1);
  hideHud();
  showScreen("end");
  /** @type {HTMLElement} */ ($("btn-again")).focus();
}

function pause() {
  if (mode !== "play") return;
  mode = "pause";
  sound.quietDrive();
  hideHud(true);
  showScreen("pause");
  $("btn-resume").focus();
}

function resume() {
  if (mode !== "pause") return;
  showScreen(null);
  mode = "play";
  $("hud").hidden = false;
  $("btn-pause").hidden = false;
  $("touch").hidden = !touchSeen;
  updateRotateHint();
}

function restart() {
  closeRound();
  mode = "play";
  startRound();
}

function toMenu() {
  closeRound();
  mode = "menu";
  sound.quietDrive();
  hideHud();
  renderLevelList();
  showScreen("menu");
  $("btn-start").focus();
}

/** @param {boolean} [keepStats] */
function hideHud(keepStats) {
  if (!keepStats) $("hud").hidden = true;
  $("btn-pause").hidden = true;
  $("touch").hidden = true;
  $("rotate").hidden = true;
  for (const set of Object.values(padPointers)) set.clear();
  for (const el of document.querySelectorAll(".pad-btn.on")) el.classList.remove("on");
}

/** @param {"menu" | "pause" | "end" | null} name */
function showScreen(name) {
  for (const id of ["menu", "pause", "end"]) $(id).hidden = id !== name;
}

let toastTimer = 0;
/** @param {string} text */
function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 2200);
}

// ---------- targets ----------
function newTarget() {
  const w = /** @type {World} */ (world);
  const lvl = w.level;
  const need = round.carrying ? Math.min(w.N - 1, lvl.minDistance + Math.floor(round.tasks / 3)) : 1;
  const ci = Math.floor(car.x / w.C);
  const cj = Math.floor(car.y / w.C);
  let best = w.spots[0];
  for (let tries = 0; tries < 400; tries++) {
    const s = w.spots[Math.floor(Math.random() * w.spots.length)];
    const d = Math.abs(Math.floor(s.i) - ci) + Math.abs(Math.floor(s.j) - cj);
    best = s;
    if (d >= need) break;
  }
  round.target.x = best.x;
  round.target.y = best.y;
}

// ---------- traffic ----------
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const CAR_COLORS = ["#d94a3a", "#3a7bd9", "#e6e2d8", "#2f3338", "#e0b43a", "#5a9a5a", "#8a5ac8"];

function spawnTraffic() {
  const w = /** @type {World} */ (world);
  for (let tries = 0; tries < 30; tries++) {
    const i = Math.floor(Math.random() * (w.N + 1));
    const j = Math.floor(Math.random() * (w.N + 1));
    const nx = (i * w.C + w.R / 2);
    const ny = (j * w.C + w.R / 2);
    if (Math.hypot(nx - car.x, ny - car.y) < w.C * 1.2) continue;
    const dir = nextDir(i, j, -1);
    const t = {
      x: nx, y: ny, a: 0, speed: 110 + Math.random() * 80, dir,
      from: /** @type {[number, number]} */ ([i, j]),
      to: /** @type {[number, number]} */ ([i + DIRS[dir][0], j + DIRS[dir][1]]),
      t: Math.random() * 0.8, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], wait: 0,
    };
    traffic.push(t);
    placeTraffic(t);
    return;
  }
}

/** @param {number} i @param {number} j @param {number} prev */
function nextDir(i, j, prev) {
  const w = /** @type {World} */ (world);
  const options = [];
  for (let d = 0; d < 4; d++) {
    const ni = i + DIRS[d][0];
    const nj = j + DIRS[d][1];
    if (ni < 0 || nj < 0 || ni > w.N || nj > w.N) continue;
    if (prev >= 0 && d === (prev + 2) % 4) continue;
    options.push(d);
  }
  if (options.length === 0) return (prev + 2) % 4;
  return options[Math.floor(Math.random() * options.length)];
}

/** @param {(typeof traffic)[number]} t */
function placeTraffic(t) {
  const w = /** @type {World} */ (world);
  const [dx, dy] = DIRS[t.dir];
  const fx = t.from[0] * w.C + w.R / 2;
  const fy = t.from[1] * w.C + w.R / 2;
  const lane = w.R / 4;
  t.x = fx + dx * w.C * t.t - dy * lane;
  t.y = fy + dy * w.C * t.t + dx * lane;
  t.a = Math.atan2(dy, dx);
}

/** @param {number} dt */
function updateTraffic(dt) {
  const w = /** @type {World} */ (world);
  for (const t of traffic) {
    if (t.wait > 0) { t.wait -= dt; continue; }
    const [dx, dy] = DIRS[t.dir];
    // brake for anything just ahead
    const ax = t.x + dx * 46;
    const ay = t.y + dy * 46;
    let blocked = Math.hypot(ax - car.x, ay - car.y) < 34;
    if (!blocked) {
      for (const o of traffic) {
        if (o !== t && Math.hypot(ax - o.x, ay - o.y) < 26) { blocked = true; break; }
      }
    }
    if (blocked) continue;
    t.t += (t.speed * dt) / w.C;
    if (t.t >= 1) {
      t.from = t.to;
      t.t = 0;
      t.dir = nextDir(t.from[0], t.from[1], t.dir);
      t.to = [t.from[0] + DIRS[t.dir][0], t.from[1] + DIRS[t.dir][1]];
    }
    placeTraffic(t);
  }
}

// ---------- physics ----------
/** @param {number} dt */
function updateCar(dt) {
  const w = /** @type {World} */ (world);
  const lvl = w.level;
  let throttle = 0;
  let brake = 0;
  let steerIn = 0;
  const up = keys.up || padPointers.up.size > 0;
  const down = keys.down || padPointers.down.size > 0;
  const drift = keys.drift || padPointers.drift.size > 0;
  if (up) throttle = 1;
  if (down) brake = 1;
  if (keys.left || padPointers.left.size > 0) steerIn -= 1;
  if (keys.right || padPointers.right.size > 0) steerIn += 1;

  const fx = Math.cos(car.a);
  const fy = Math.sin(car.a);
  let vf = car.vx * fx + car.vy * fy;

  if (mouse.down) {
    // drive toward the pointer
    const sx = (car.x - cam.x) * cam.zoom + innerWidth / 2;
    const sy = (car.y - cam.y) * cam.zoom + innerHeight / 2;
    const want = Math.atan2(mouse.y - sy, mouse.x - sx);
    let diff = want - car.a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const far = Math.hypot(mouse.x - sx, mouse.y - sy) > 40;
    if (far) {
      steerIn = Math.max(-1, Math.min(1, diff * 2.2));
      if (Math.abs(diff) > 2.2 && vf < 60) { brake = 1; steerIn = -steerIn; } else throttle = Math.abs(diff) > 1.4 ? 0.4 : 1;
    }
  }

  // steering eases in and narrows with speed
  const maxSteer = 0.62 / (1 + Math.abs(vf) / 320);
  car.steer += (steerIn * maxSteer - car.steer) * Math.min(1, dt * 9);
  const yaw = (vf / WHEELBASE) * Math.tan(car.steer) * (drift ? 1.25 : 1);
  car.a += yaw * dt;

  // decompose velocity in the new heading: lost grip becomes sideways slide
  const nfx = Math.cos(car.a);
  const nfy = Math.sin(car.a);
  const rx = -nfy;
  const ry = nfx;
  vf = car.vx * nfx + car.vy * nfy;
  let vr = car.vx * rx + car.vy * ry;

  const grass = onGrass(car.x, car.y);
  const surfaceGrip = lvl.grip * (grass ? 0.75 : 1);
  if (throttle > 0) {
    if (vf < -20) vf += 620 * dt; // brake out of reverse
    else vf += 300 * throttle * (1 - Math.max(0, vf) / MAX_SPEED) * (grass ? 0.6 : 1) * dt;
  }
  if (brake > 0) {
    if (vf > 20) vf -= 640 * surfaceGrip * dt;
    else vf = Math.max(-150, vf - 220 * dt);
  }
  // rolling resistance and air drag
  const drag = (grass ? 1.2 : 0.35) + Math.abs(vf) * 0.0012;
  vf -= vf * drag * dt;
  if (throttle === 0 && brake === 0 && Math.abs(vf) < 8) vf = 0;
  if (drift) vf -= vf * 0.5 * dt;

  const gripK = (drift ? 1.6 : 9) * surfaceGrip;
  const slideBefore = vr;
  vr *= Math.exp(-gripK * dt);
  car.slip = Math.min(1, Math.abs(slideBefore) / 160);

  car.vx = nfx * vf + rx * vr;
  car.vy = nfy * vf + ry * vr;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.throttle = throttle;

  collide();

  // tyre marks when sliding
  if (car.slip > 0.35 && Math.hypot(car.vx, car.vy) > 80) {
    for (const side of [-1, 1]) {
      const bx = car.x - nfx * 14 + rx * side * 8;
      const by = car.y - nfy * 14 + ry * side * 8;
      skids.push({ x1: bx - car.vx * dt, y1: by - car.vy * dt, x2: bx, y2: by, life: 1 });
    }
    if (skids.length > 900) skids.splice(0, skids.length - 900);
  }
}

/** @param {number} x @param {number} y */
function onGrass(x, y) {
  const w = /** @type {World} */ (world);
  const i = Math.floor((x - w.R) / w.C);
  const j = Math.floor((y - w.R) / w.C);
  if (i < 0 || j < 0 || i >= w.N || j >= w.N) return false;
  const bx = x - (i * w.C + w.R);
  const by = y - (j * w.C + w.R);
  return bx > 0 && by > 0 && bx < w.B && by < w.B && bx > 14 && by > 14 && bx < w.B - 14 && by < w.B - 14;
}

function collide() {
  const w = /** @type {World} */ (world);
  const fx = Math.cos(car.a);
  const fy = Math.sin(car.a);
  const r = 11;
  // world edge
  const pad = 14;
  if (car.x < pad) bounce(1, 0, pad - car.x);
  if (car.y < pad) bounce(0, 1, pad - car.y);
  if (car.x > w.size - pad) bounce(-1, 0, car.x - (w.size - pad));
  if (car.y > w.size - pad) bounce(0, -1, car.y - (w.size - pad));

  const ci = Math.floor((car.x - w.R) / w.C);
  const cj = Math.floor((car.y - w.R) / w.C);
  for (let j = cj - 1; j <= cj + 1; j++) {
    for (let i = ci - 1; i <= ci + 1; i++) {
      if (i < 0 || j < 0 || i >= w.N || j >= w.N) continue;
      const block = w.blocks[j * w.N + i];
      for (const off of [-13, 13]) {
        const px = car.x + fx * off;
        const py = car.y + fy * off;
        for (const b of block.buildings) {
          const nx = Math.max(b.x, Math.min(px, b.x + b.w));
          const ny = Math.max(b.y, Math.min(py, b.y + b.h));
          const dx = px - nx;
          const dy = py - ny;
          const d = Math.hypot(dx, dy);
          if (d < r) {
            if (d > 0.001) bounce(dx / d, dy / d, r - d);
            else {
              // centre inside: push out the shortest way
              const l = px - b.x, rr = b.x + b.w - px, t = py - b.y, bb = b.y + b.h - py;
              const m = Math.min(l, rr, t, bb);
              if (m === l) bounce(-1, 0, l + r); else if (m === rr) bounce(1, 0, rr + r);
              else if (m === t) bounce(0, -1, t + r); else bounce(0, 1, bb + r);
            }
          }
        }
        for (const tr of block.trees) {
          const trunk = tr.r * 0.45;
          const dx = px - tr.x;
          const dy = py - tr.y;
          const d = Math.hypot(dx, dy);
          if (d < r + trunk && d > 0.001) bounce(dx / d, dy / d, r + trunk - d);
        }
      }
    }
  }
  // traffic
  for (const t of traffic) {
    const dx = car.x - t.x;
    const dy = car.y - t.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 && d > 0.001) {
      const tvx = Math.cos(t.a) * t.speed;
      const tvy = Math.sin(t.a) * t.speed;
      bounce(dx / d, dy / d, 30 - d, tvx, tvy);
      t.wait = 0.8;
    }
  }
}

/**
 * Push the car out along a normal and bounce what is left of the impact.
 * @param {number} nx @param {number} ny @param {number} depth @param {number} [ovx] @param {number} [ovy]
 */
function bounce(nx, ny, depth, ovx = 0, ovy = 0) {
  car.x += nx * depth;
  car.y += ny * depth;
  const rvx = car.vx - ovx;
  const rvy = car.vy - ovy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  car.vx -= 1.3 * vn * nx;
  car.vy -= 1.3 * vn * ny;
  car.vx *= 0.9;
  car.vy *= 0.9;
  const impact = -vn;
  if (impact > 70 && round.hitCooldown <= 0 && mode === "play") {
    const dmg = Math.min(30, (impact - 70) * 0.075);
    round.damage = Math.min(100, round.damage + dmg);
    round.hitCooldown = 0.25;
    cam.shake = reduceMotion ? 0 : Math.min(10, impact / 40);
    sound.crash(Math.min(1, impact / 400));
    burst(car.x - nx * 12, car.y - ny * 12, 8, "#d8d2c4", 120);
  }
}

// ---------- effects ----------
/** @param {number} x @param {number} y @param {number} n @param {string} color @param {number} speed */
function burst(x, y, n, color, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.6);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, color, size: 2 + Math.random() * 3 });
  }
}

// ---------- game rules ----------
/** @param {number} dt */
function updateRound(dt) {
  const w = /** @type {World} */ (world);
  const lvl = w.level;
  round.elapsed += dt;
  round.time -= dt;
  round.hitCooldown -= dt;
  if (round.time <= 10 && Math.ceil(round.time) !== round.lastWarn && round.time > 0) {
    round.lastWarn = Math.ceil(round.time);
    sound.warn();
  }

  // coins
  for (const c of w.coins) {
    if (c.taken) continue;
    if (Math.abs(c.x - car.x) < COIN_RADIUS && Math.abs(c.y - car.y) < COIN_RADIUS && Math.hypot(c.x - car.x, c.y - car.y) < COIN_RADIUS) {
      c.taken = true;
      round.coins++;
      sound.coin();
      burst(c.x, c.y, 14, "#ffd54a", 160);
      p2e()?.coin();
    }
  }

  // parcels
  const d = Math.hypot(round.target.x - car.x, round.target.y - car.y);
  const speed = Math.hypot(car.vx, car.vy);
  if (d < PICKUP_RADIUS) {
    if (speed < SLOW_ENOUGH) {
      if (!round.carrying) {
        round.carrying = true;
        sound.pickup();
        burst(round.target.x, round.target.y, 16, "#4aa8ff", 140);
        newTarget();
        toast("Parcel loaded. Drive to the green marker");
      } else {
        round.carrying = false;
        round.tasks++;
        const bonus = Math.max(8, Math.round(lvl.timePerDelivery - lvl.timeDecay * (round.tasks - 1)));
        round.time += bonus;
        sound.deliver();
        burst(round.target.x, round.target.y, 24, "#3ddc84", 180);
        p2e()?.task();
        if (round.tasks >= lvl.deliveries) {
          finish(true, "won");
          return;
        }
        for (let i = 0; i < lvl.trafficGrowth; i++) spawnTraffic();
        newTarget();
        toast(`Delivered! ${round.tasks} of ${lvl.deliveries}, plus ${bonus} seconds`);
      }
    } else if (!slowHintShown) {
      slowHintShown = true;
      toast("Slow down to stop at the marker");
    }
  } else slowHintShown = false;

  if (round.damage >= 100) finish(false, "wreck");
  else if (round.time <= 0) {
    round.time = 0;
    finish(false, "time");
  }
}
let slowHintShown = false;

// ---------- HUD ----------
const hudCache = /** @type {Record<string, string>} */ ({});
/** @param {string} id @param {string} text */
function setText(id, text) {
  if (hudCache[id] === text) return;
  hudCache[id] = text;
  $(id).textContent = text;
}
/** @param {boolean} [force] */
function updateHud(force) {
  const w = /** @type {World} */ (world);
  if (force) for (const k of Object.keys(hudCache)) delete hudCache[k];
  const t = Math.max(0, Math.ceil(round.time));
  setText("hud-time", `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`);
  $("stat-time").classList.toggle("warn", t <= 10);
  setText("hud-tasks", `${round.tasks}/${w.level.deliveries}`);
  setText("hud-coins", `${round.coins}/${w.level.coins}`);
  setText("hud-damage", `${Math.round(round.damage)}%`);
  setText("hud-speed", `${Math.round(Math.hypot(car.vx, car.vy) * 0.36)} km/h`);
  const dist = Math.round(Math.hypot(round.target.x - car.x, round.target.y - car.y) / 10);
  setText("objective", round.carrying ? `Deliver to the green marker, ${dist} m` : `Pick up at the blue marker, ${dist} m`);
}

// ---------- rendering ----------
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, innerWidth * innerHeight > 1.5e6 ? 1.25 : 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  updateRotateHint();
}
window.addEventListener("resize", resize);
resize();

/** @type {HTMLCanvasElement | null} */
let minimap = null;
function buildMinimap() {
  const w = /** @type {World} */ (world);
  const m = document.createElement("canvas");
  const size = 128;
  m.width = m.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (m.getContext("2d"));
  const s = size / w.size;
  g.fillStyle = w.pal.asphalt;
  g.fillRect(0, 0, size, size);
  for (const b of w.blocks) {
    g.fillStyle = b.park ? w.pal.grass : w.pal.walk;
    g.fillRect(b.x * s, b.y * s, b.w * s, b.h * s);
    g.fillStyle = w.pal.walls[0];
    for (const h of b.buildings) g.fillRect(h.x * s, h.y * s, h.w * s, h.h * s);
  }
  minimap = m;
}

function draw() {
  const w = world;
  const W = innerWidth;
  const H = innerHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!w) {
    ctx.fillStyle = "#14171c";
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const pal = w.pal;
  const base = Math.min(W, H) / 560;
  const speed = Math.hypot(car.vx, car.vy);
  let zoom = Math.max(0.55, Math.min(1.25, base)) * (mode === "menu" ? 0.9 : 1 - Math.min(speed, MAX_SPEED) / MAX_SPEED * 0.18);
  cam.zoom += (zoom - cam.zoom) * 0.08;
  zoom = cam.zoom;

  ctx.fillStyle = pal.edge;
  ctx.fillRect(0, 0, W, H);
  const sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
  const sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (W / 2 - cam.x * zoom + sx), dpr * (H / 2 - cam.y * zoom + sy));

  const vx0 = cam.x - W / 2 / zoom - 80;
  const vy0 = cam.y - H / 2 / zoom - 80;
  const vx1 = cam.x + W / 2 / zoom + 80;
  const vy1 = cam.y + H / 2 / zoom + 80;
  const see = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ ww, /** @type {number} */ hh) => x + ww > vx0 && y + hh > vy0 && x < vx1 && y < vy1;

  // roads
  ctx.fillStyle = pal.asphalt;
  ctx.fillRect(0, 0, w.size, w.size);
  // lane lines
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 16]);
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  for (let a = 0; a <= w.N; a++) {
    const c = a * w.C + w.R / 2;
    for (let b = 0; b < w.N; b++) {
      const s0 = b * w.C + w.R + 6;
      const s1 = (b + 1) * w.C - 6;
      if (see(c - 5, s0, 10, s1 - s0)) { ctx.moveTo(c, s0); ctx.lineTo(c, s1); }
      if (see(s0, c - 5, s1 - s0, 10)) { ctx.moveTo(s0, c); ctx.lineTo(s1, c); }
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // blocks: kerb, sidewalk, ground
  for (const b of w.blocks) {
    if (!see(b.x, b.y, b.w, b.h)) continue;
    ctx.fillStyle = pal.curb;
    ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
    ctx.fillStyle = pal.walk;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = b.park ? pal.grass : pal.lot;
    ctx.fillRect(b.x + 14, b.y + 14, b.w - 28, b.h - 28);
  }
  // crossings at intersections
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  for (let a = 0; a <= w.N; a++) {
    for (let b = 0; b <= w.N; b++) {
      const x = a * w.C;
      const y = b * w.C;
      if (!see(x, y, w.R, w.R)) continue;
      for (let k = 6; k < w.R - 6; k += 12) {
        if (b < w.N) ctx.fillRect(x + k, y + w.R + 2, 6, 10);
        if (a < w.N) ctx.fillRect(x + w.R + 2, y + k, 10, 6);
      }
    }
  }

  // tyre marks
  ctx.strokeStyle = "rgba(20,20,22,0.35)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of skids) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
  ctx.stroke();

  // delivery marker
  const time = performance.now() / 1000;
  if (mode !== "menu") {
    const color = round.carrying ? "#3ddc84" : "#4aa8ff";
    const pulse = reduceMotion ? 1 : 1 + Math.sin(time * 4) * 0.08;
    ctx.fillStyle = color + "33";
    ctx.beginPath();
    ctx.arc(round.target.x, round.target.y, PICKUP_RADIUS * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(round.target.x - 9, round.target.y - 9, 18, 18);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(round.target.x - 9, round.target.y - 9, 18, 18);
  }

  // coins
  for (const c of w.coins) {
    if (c.taken || !see(c.x - 12, c.y - 12, 24, 24)) continue;
    const spin = reduceMotion ? 1 : Math.abs(Math.cos(time * 3 + c.x * 0.01));
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(c.x + 3, c.y + 4, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c98f12";
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 11 * Math.max(0.25, spin), 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd54a";
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 8 * Math.max(0.2, spin), 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff4c2";
    ctx.fillRect(c.x - 1.5 * spin, c.y - 5, 3 * spin, 10);
  }

  // vehicles
  for (const t of traffic) {
    if (see(t.x - 30, t.y - 30, 60, 60)) drawCar(t.x, t.y, t.a, t.color, false, 0);
  }
  if (mode !== "menu") drawCar(car.x, car.y, car.a, "#ffb238", true, car.steer);

  // particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // trees and buildings with a little height, leaning away from the camera
  /** @type {{ d: number, fn: () => void }[]} */
  const tall = [];
  for (const b of w.blocks) {
    if (!see(b.x - 60, b.y - 60, b.w + 120, b.h + 120)) continue;
    for (const h of b.buildings) {
      const cx = h.x + h.w / 2;
      const cy = h.y + h.h / 2;
      tall.push({ d: -Math.hypot(cx - cam.x, cy - cam.y), fn: () => drawBuilding(h) });
    }
    for (const tr of b.trees) tall.push({ d: -Math.hypot(tr.x - cam.x, tr.y - cam.y), fn: () => drawTree(tr) });
  }
  tall.sort((p, q) => p.d - q.d);
  // shadows first, then bodies
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  for (const b of w.blocks) {
    if (!see(b.x - 60, b.y - 60, b.w + 120, b.h + 120)) continue;
    for (const h of b.buildings) {
      const s = h.height * 0.35;
      ctx.beginPath();
      ctx.moveTo(h.x + h.w, h.y);
      ctx.lineTo(h.x + h.w + s, h.y + s);
      ctx.lineTo(h.x + h.w + s, h.y + h.h + s);
      ctx.lineTo(h.x + s, h.y + h.h + s);
      ctx.lineTo(h.x, h.y + h.h);
      ctx.lineTo(h.x + h.w, h.y + h.h);
      ctx.closePath();
      ctx.fill();
    }
  }
  for (const item of tall) item.fn();

  // world edge fence
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, w.size, w.size);

  // screen space: arrow to target and minimap
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mode === "play" || mode === "pause") {
    drawArrow(W, H, zoom);
    drawMinimap(W, H);
  }

  /** @param {import("./world.js").Building} h */
  function drawBuilding(h) {
    const k = h.height * 0.0011;
    const ox = (h.x + h.w / 2 - cam.x) * k;
    const oy = (h.y + h.h / 2 - cam.y) * k;
    const rx = h.x + ox;
    const ry = h.y + oy;
    ctx.fillStyle = h.wall;
    // the two visible walls
    ctx.beginPath();
    if (ox !== 0) {
      const ex = ox > 0 ? h.x : h.x + h.w;
      ctx.moveTo(ex, h.y); ctx.lineTo(ex + ox, h.y + oy); ctx.lineTo(ex + ox, h.y + h.h + oy); ctx.lineTo(ex, h.y + h.h);
    }
    ctx.fill();
    ctx.fillStyle = shade(h.wall, -18);
    ctx.beginPath();
    if (oy !== 0) {
      const ey = oy > 0 ? h.y : h.y + h.h;
      ctx.moveTo(h.x, ey); ctx.lineTo(h.x + ox, ey + oy); ctx.lineTo(h.x + h.w + ox, ey + oy); ctx.lineTo(h.x + h.w, ey);
    }
    ctx.fill();
    ctx.fillStyle = h.roof;
    ctx.fillRect(rx, ry, h.w, h.h);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(rx + 6, ry + 6, h.w - 12, h.h - 12);
    ctx.fillStyle = h.roof;
    ctx.fillRect(rx + 8, ry + 8, h.w - 16, h.h - 16);
  }

  /** @param {import("./world.js").Tree} tr */
  function drawTree(tr) {
    const k = 0.05;
    const ox = (tr.x - cam.x) * k * 0.2;
    const oy = (tr.y - cam.y) * k * 0.2;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.arc(tr.x + 6, tr.y + 6, tr.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.arc(tr.x + ox, tr.y + oy, tr.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(tr.x + ox - tr.r * 0.3, tr.y + oy - tr.r * 0.3, tr.r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** @param {string} hex @param {number} amt */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = (/** @type {number} */ v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/**
 * @param {number} x @param {number} y @param {number} a @param {string} color @param {boolean} player @param {number} steer
 */
function drawCar(x, y, a, color, player, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(4, 5, CAR_LEN / 2 + 2, CAR_WID / 2 + 3, a, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(a);
  const L = CAR_LEN;
  const Wd = CAR_WID;
  // wheels
  ctx.fillStyle = "#111";
  for (const [wx, wy, turn] of [[L * 0.3, -Wd / 2, 1], [L * 0.3, Wd / 2, 1], [-L * 0.3, -Wd / 2, 0], [-L * 0.3, Wd / 2, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (turn) ctx.rotate(steer);
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();
  }
  // body
  ctx.fillStyle = color;
  roundRect(-L / 2, -Wd / 2, L, Wd, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(-L / 2 + 3, -Wd / 2 + 2, L - 6, Wd / 2 - 3, 4);
  ctx.fill();
  // glass
  ctx.fillStyle = "#1d2a36";
  roundRect(L * 0.06, -Wd / 2 + 3, L * 0.2, Wd - 6, 3);
  ctx.fill();
  roundRect(-L * 0.36, -Wd / 2 + 3, L * 0.12, Wd - 6, 2);
  ctx.fill();
  if (player) {
    // cargo box
    ctx.fillStyle = "#f6f1e4";
    roundRect(-L * 0.22, -Wd / 2 + 3, L * 0.26, Wd - 6, 2);
    ctx.fill();
    if (round.carrying) {
      ctx.fillStyle = "#3ddc84";
      ctx.fillRect(-L * 0.15, -3, 8, 6);
    }
  }
  // lights
  ctx.fillStyle = "#fff6c8";
  ctx.fillRect(L / 2 - 3, -Wd / 2 + 2, 3, 4);
  ctx.fillRect(L / 2 - 3, Wd / 2 - 6, 3, 4);
  ctx.fillStyle = player && car.throttle === 0 && Math.hypot(car.vx, car.vy) > 5 ? "#ff3b30" : "#8a2a22";
  ctx.fillRect(-L / 2, -Wd / 2 + 2, 2, 4);
  ctx.fillRect(-L / 2, Wd / 2 - 6, 2, 4);
  ctx.restore();
}

/** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** @param {number} W @param {number} H @param {number} zoom */
function drawArrow(W, H, zoom) {
  const tx = (round.target.x - cam.x) * zoom + W / 2;
  const ty = (round.target.y - cam.y) * zoom + H / 2;
  const margin = 70;
  if (tx > margin && ty > margin && tx < W - margin && ty < H - margin) return;
  const ang = Math.atan2(ty - H / 2, tx - W / 2);
  const rx = W / 2 - margin;
  const ry = H / 2 - margin;
  const t = Math.min(rx / Math.abs(Math.cos(ang) || 1e-6), ry / Math.abs(Math.sin(ang) || 1e-6));
  const ax = W / 2 + Math.cos(ang) * t;
  const ay = H / 2 + Math.sin(ang) * t;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(ang);
  ctx.fillStyle = round.carrying ? "#3ddc84" : "#4aa8ff";
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, -13);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-10, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** @param {number} W @param {number} H */
function drawMinimap(W, H) {
  const w = /** @type {World} */ (world);
  if (!minimap) buildMinimap();
  const size = Math.min(128, Math.round(Math.min(W, H) * 0.26));
  const x = W - size - 8;
  const y = 60;
  if (H < 300) return;
  ctx.globalAlpha = 0.9;
  ctx.drawImage(/** @type {HTMLCanvasElement} */ (minimap), x, y, size, size);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  const s = size / w.size;
  ctx.fillStyle = "#ffd54a";
  for (const c of w.coins) if (!c.taken) ctx.fillRect(x + c.x * s - 1, y + c.y * s - 1, 2, 2);
  ctx.fillStyle = round.carrying ? "#3ddc84" : "#4aa8ff";
  ctx.beginPath();
  ctx.arc(x + round.target.x * s, y + round.target.y * s, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x + car.x * s, y + car.y * s, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

// ---------- main loop ----------
let last = performance.now();
/** @param {number} now */
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (world) {
    if (mode === "play") {
      // two half steps keep collisions solid at speed
      updateCar(dt / 2);
      updateCar(dt / 2);
      updateTraffic(dt);
      updateRound(dt);
      if (mode === "play") {
        updateHud();
        sound.drive(Math.hypot(car.vx, car.vy), car.throttle, car.slip);
      }
      const look = 0.35;
      cam.x += (car.x + car.vx * look - cam.x) * Math.min(1, dt * 5);
      cam.y += (car.y + car.vy * look - cam.y) * Math.min(1, dt * 5);
    } else if (mode === "menu") {
      if (traffic.length === 0) for (let i = 0; i < 8; i++) spawnTraffic();
      updateTraffic(dt);
      attract += dt * (reduceMotion ? 0 : 0.05);
      const r = world.size * 0.28;
      cam.x = world.size / 2 + Math.cos(attract) * r;
      cam.y = world.size / 2 + Math.sin(attract * 0.8) * r;
    }
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    cam.shake = Math.max(0, cam.shake - dt * 30);
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hook for the automated checks in scripts/: read-only view of the round.
Object.defineProperty(window, "__kc", {
  value: Object.freeze({
    state: () => ({ mode, levels: levels.map((l) => l.id), level: levels[levelIndex]?.id, car: { ...car }, round: { ...round, target: { ...round.target } }, traffic: traffic.length, grid: world ? { C: world.C, R: world.R, N: world.N } : null, coinsLeft: world ? world.coins.filter((c) => !c.taken).length : 0 }),
  }),
});

loadLevels();
