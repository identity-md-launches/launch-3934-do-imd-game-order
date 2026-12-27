// @ts-check
// Builds the open world for one level from its data. Same level and seed, same town.

/**
 * @typedef {{ id: string, name: string, description: string, theme: string, seed: number,
 *   gridSize: number, blockSize: number, roadWidth: number, buildingDensity: number,
 *   treeDensity: number, coins: number, deliveries: number, startTime: number,
 *   timePerDelivery: number, timeDecay: number, minDistance: number, traffic: number,
 *   trafficGrowth: number, grip: number }} Level
 * @typedef {{ x: number, y: number, w: number, h: number, height: number, wall: string, roof: string }} Building
 * @typedef {{ x: number, y: number, r: number, color: string }} Tree
 * @typedef {{ x: number, y: number, w: number, h: number, park: boolean, buildings: Building[], trees: Tree[] }} Block
 * @typedef {{ x: number, y: number, taken: boolean }} Coin
 * @typedef {{ x: number, y: number, i: number, j: number }} Spot
 * @typedef {{ asphalt: string, line: string, curb: string, walk: string, grass: string, lot: string,
 *   walls: string[], roofs: string[], trees: string[], edge: string }} Palette
 */

/** @type {Record<string, Palette>} */
export const PALETTES = {
  harbor: {
    asphalt: "#3a3e45", line: "#e9dfb8", curb: "#b9bcc0", walk: "#8f9399", grass: "#4c7444", lot: "#6f747a",
    walls: ["#b9a68b", "#9c6f57", "#7f93a8", "#c8c1b3", "#8d735f"],
    roofs: ["#d8cdb9", "#c08b6e", "#a5b6c7", "#e6e0d4", "#a88c75"],
    trees: ["#2f6a3a", "#3a7a43", "#285c33"], edge: "#2a5a6e",
  },
  suburb: {
    asphalt: "#43464c", line: "#f0f0e6", curb: "#c4c4bc", walk: "#a3a39a", grass: "#5a8a48", lot: "#6a9a55",
    walls: ["#e2d6c2", "#cfc3ad", "#d8cbb8", "#bfb4a3"],
    roofs: ["#a84b36", "#5f7390", "#b98535", "#76645a", "#8a3f3f"],
    trees: ["#2d6a34", "#3d7d3a", "#245a2c", "#4a8a3e"], edge: "#3f6b34",
  },
  dunes: {
    asphalt: "#6b5444", line: "#f2dfb5", curb: "#c9a57a", walk: "#bd9466", grass: "#d3a66c", lot: "#c99a62",
    walls: ["#c47a4b", "#b06a40", "#d29b66", "#a9724e"],
    roofs: ["#dca679", "#c98a5c", "#e8bd8c", "#be8a63"],
    trees: ["#5f8a4a", "#6c9655", "#4e7a3e"], edge: "#9c6b45",
  },
};

/** Small, fast seeded random numbers (mulberry32). @param {number} seed */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {() => number} r @param {any[]} list */
const pick = (r, list) => list[Math.floor(r() * list.length)];

/** @param {Level} level */
export function buildWorld(level) {
  const N = level.gridSize;
  const B = level.blockSize;
  const R = level.roadWidth;
  const C = B + R;
  const size = N * C + R;
  const rand = rng(level.seed);
  const pal = PALETTES[level.theme] || PALETTES.harbor;
  const tall = level.theme === "harbor" ? 1.6 : level.theme === "suburb" ? 0.8 : 0.7;
  const walk = 14;

  /** @type {Block[]} */
  const blocks = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i * C + R;
      const y = j * C + R;
      const park = rand() > level.buildingDensity;
      /** @type {Block} */
      const block = { x, y, w: B, h: B, park, buildings: [], trees: [] };
      const inner = B - walk * 2;
      if (!park) {
        const cuts = level.theme === "harbor" ? 2 : rand() < 0.5 ? 2 : 3;
        const lot = inner / cuts;
        for (let ly = 0; ly < cuts; ly++) {
          for (let lx = 0; lx < cuts; lx++) {
            const ox = x + walk + lx * lot;
            const oy = y + walk + ly * lot;
            if (rand() < 0.86) {
              const m = 10 + rand() * 12;
              const k = Math.floor(rand() * pal.walls.length);
              block.buildings.push({
                x: ox + m, y: oy + m, w: lot - m * 2, h: lot - m * 2,
                height: (18 + rand() * 46) * tall,
                wall: pal.walls[k], roof: pal.roofs[k % pal.roofs.length],
              });
            } else {
              scatterTrees(block, ox, oy, lot, lot, level.treeDensity * 0.8, rand, pal);
            }
          }
        }
        // street trees along the sidewalk
        if (level.treeDensity > 0.3) {
          for (let t = 0; t < 4; t++) {
            if (rand() < level.treeDensity * 0.5) {
              const side = t % 2 === 0 ? walk * 0.5 : B - walk * 0.5;
              const along = 30 + rand() * (B - 60);
              const tx = t < 2 ? x + side : x + along;
              const ty = t < 2 ? y + along : y + side;
              block.trees.push({ x: tx, y: ty, r: 9 + rand() * 4, color: pick(rand, pal.trees) });
            }
          }
        }
      } else {
        scatterTrees(block, x + walk, y + walk, inner, inner, level.treeDensity, rand, pal);
      }
      blocks.push(block);
    }
  }

  // Spots on the road segments: used for coins and delivery stops.
  /** @type {Spot[]} */
  const spots = [];
  for (let a = 0; a <= N; a++) {
    for (let b = 0; b < N; b++) {
      for (const f of [0.33, 0.67]) {
        const along = b * C + R + B * f;
        const across = a * C + R / 2;
        spots.push({ x: across, y: along, i: a, j: b + f });
        spots.push({ x: along, y: across, i: b + f, j: a });
      }
    }
  }

  const start = { x: Math.floor(N / 2) * C + R / 2, y: Math.floor(N / 2) * C + R / 2 };

  // Coins: a fixed set per round, never refilled, kept away from the start.
  const pool = spots.filter((s) => Math.hypot(s.x - start.x, s.y - start.y) > C * 0.6);
  shuffle(pool, rand);
  /** @type {Coin[]} */
  const coins = pool.slice(0, level.coins).map((s) => {
    const jitter = (rand() - 0.5) * R * 0.45;
    const vertical = Number.isInteger(s.i);
    return { x: s.x + (vertical ? jitter : 0), y: s.y + (vertical ? 0 : jitter), taken: false };
  });
  while (coins.length < level.coins) {
    const s = pick(rand, spots);
    coins.push({ x: s.x, y: s.y, taken: false });
  }

  return { level, N, B, R, C, size, blocks, spots, coins, start, pal };
}

/**
 * @param {Block} block @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} density @param {() => number} rand @param {Palette} pal
 */
function scatterTrees(block, x, y, w, h, density, rand, pal) {
  const count = Math.round(density * (w * h) / 5200);
  for (let n = 0; n < count; n++) {
    const r = 10 + rand() * 9;
    block.trees.push({ x: x + r + rand() * (w - r * 2), y: y + r + rand() * (h - r * 2), r, color: pick(rand, pal.trees) });
  }
}

/** @param {any[]} a @param {() => number} rand */
function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

/** @typedef {ReturnType<typeof buildWorld>} World */
