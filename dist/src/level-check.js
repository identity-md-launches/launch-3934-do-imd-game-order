// @ts-check
// Shared level rules. Used by the game (to skip bad levels) and by tools/validate-level.mjs.
// Plain JavaScript with no imports, so plain Node and the browser both load it.

/** Themes the renderer knows how to paint. */
export const THEMES = ["harbor", "suburb", "dunes"];

/** Pay limits from the arcade: 10 per coin, 50 per task, at most 1000 per round. */
export const COIN_PAY = 10;
export const TASK_PAY = 50;
export const ROUND_CAP = 1000;

/**
 * Numeric fields: [min, max, integer?]
 * @type {Record<string, [number, number, boolean]>}
 */
export const NUMBER_FIELDS = {
  seed: [1, 2147483647, true],
  gridSize: [4, 14, true],
  blockSize: [240, 480, true],
  roadWidth: [64, 112, true],
  buildingDensity: [0, 1, false],
  treeDensity: [0, 1, false],
  coins: [10, 50, true],
  deliveries: [3, 10, true],
  startTime: [30, 240, true],
  timePerDelivery: [10, 90, true],
  timeDecay: [0, 10, false],
  minDistance: [1, 8, true],
  traffic: [0, 40, true],
  trafficGrowth: [0, 5, true],
  grip: [0.5, 1.2, false],
};

const STRING_FIELDS = {
  name: 40,
  description: 120,
};

const ALLOWED = new Set(["id", "theme", ...Object.keys(NUMBER_FIELDS), ...Object.keys(STRING_FIELDS)]);

/**
 * Check one level object. Returns null when it is valid, or a message naming the problem.
 * @param {unknown} level
 * @param {string} [expectedId] the id the file name or index promises
 * @returns {string | null}
 */
export function checkLevel(level, expectedId) {
  if (typeof level !== "object" || level === null || Array.isArray(level)) {
    return "level must be a JSON object";
  }
  const l = /** @type {Record<string, unknown>} */ (level);
  for (const key of Object.keys(l)) {
    if (!ALLOWED.has(key)) return `unknown field "${key}"`;
  }
  if (typeof l.id !== "string" || !/^[a-z0-9-]{1,32}$/.test(l.id)) {
    return 'field "id" must be 1 to 32 characters of a-z, 0-9 or -';
  }
  if (expectedId !== undefined && l.id !== expectedId) {
    return `field "id" is "${l.id}" but the file is named "${expectedId}.json"`;
  }
  for (const [key, max] of Object.entries(STRING_FIELDS)) {
    const v = l[key];
    if (typeof v !== "string" || v.trim().length === 0 || v.length > max) {
      return `field "${key}" must be text of 1 to ${max} characters`;
    }
  }
  if (typeof l.theme !== "string" || !THEMES.includes(l.theme)) {
    return `field "theme" must be one of ${THEMES.join(", ")}`;
  }
  for (const [key, [min, max, int]] of Object.entries(NUMBER_FIELDS)) {
    const v = l[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return `field "${key}" must be a number`;
    if (int && !Number.isInteger(v)) return `field "${key}" must be a whole number`;
    if (v < min || v > max) return `field "${key}" must be between ${min} and ${max}, got ${v}`;
  }
  const n = /** @type {Record<string, number>} */ (l);
  if (n.roadWidth > n.blockSize / 3) {
    return 'field "roadWidth" must be at most one third of "blockSize"';
  }
  if (n.minDistance >= n.gridSize) {
    return 'field "minDistance" must be smaller than "gridSize"';
  }
  const coinSpots = n.gridSize * (n.gridSize + 1) * 2 * 2;
  if (n.coins > coinSpots) {
    return `field "coins" is ${n.coins} but a grid of ${n.gridSize} only has room for ${coinSpots}`;
  }
  const pay = n.coins * COIN_PAY + n.deliveries * TASK_PAY;
  if (pay > ROUND_CAP) {
    return `coins x ${COIN_PAY} + deliveries x ${TASK_PAY} is ${pay}, above the round cap of ${ROUND_CAP}`;
  }
  return null;
}

/**
 * Check levels/index.json.
 * @param {unknown} index
 * @returns {string | null}
 */
export function checkIndex(index) {
  if (typeof index !== "object" || index === null) return "index must be a JSON object";
  const levels = /** @type {Record<string, unknown>} */ (index).levels;
  if (!Array.isArray(levels) || levels.length === 0) return 'index needs a non-empty "levels" array';
  const seen = new Set();
  for (const id of levels) {
    if (typeof id !== "string" || !/^[a-z0-9-]{1,32}$/.test(id)) return `index entry ${JSON.stringify(id)} is not a level id`;
    if (seen.has(id)) return `index lists "${id}" twice`;
    seen.add(id);
  }
  return null;
}
