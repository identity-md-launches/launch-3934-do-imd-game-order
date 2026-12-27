# Levels

Every level is data. A level is one file, `levels/<id>.json`, and `levels/index.json` lists the
levels in the order the menu shows them. The menu reads only that list. Add a town by writing a
new file and adding its id to the list; no code changes.

```json
{ "levels": ["harbor-town", "pine-hollow", "red-mesa"] }
```

Check a file before you ship it:

```sh
node tools/validate-level.mjs levels/my-town.json   # prints "ok" and exits 0, or names the problem and exits 1
node tools/validate-level.mjs levels/index.json     # the list itself: non-empty, valid ids, no repeats
```

The game runs the same checks (`src/level-check.js`) on every level it loads and skips a level
that fails them, logging the reason to the console. `npm run build` refuses to export a level
list that names a failing level.

## Fields

Every field is required and no other fields are allowed.

| Field | Type | Allowed range | What it does |
| --- | --- | --- | --- |
| `id` | text | 1 to 32 characters of `a-z`, `0-9`, `-`; must equal the file name without `.json` | Identifies the level; the best score is kept under it. |
| `name` | text | 1 to 40 characters | Shown in the town list. |
| `description` | text | 1 to 120 characters | One line shown under the list when the town is selected. |
| `theme` | text | `harbor`, `suburb` or `dunes` | Colours of roads, ground, buildings and trees. |
| `seed` | whole number | 1 to 2147483647 | Lays out buildings, parks, trees and coins. Same seed, same town. |
| `gridSize` | whole number | 4 to 14 | Blocks per side. The town is a square of `gridSize` by `gridSize` blocks with roads all round. |
| `blockSize` | whole number | 240 to 480 | Width of one block in world pixels (10 px is one metre). |
| `roadWidth` | whole number | 64 to 112, and at most `blockSize / 3` | Width of each road in world pixels. |
| `buildingDensity` | number | 0 to 1 | Share of blocks that hold buildings; the rest are parks you can drive across. |
| `treeDensity` | number | 0 to 1 | How many trees grow in parks, empty lots and along kerbs. Trees are solid. |
| `coins` | whole number | 10 to 50, and at most `4 x gridSize x (gridSize + 1)` | Coins placed on the roads at the start of a round. They never come back. |
| `deliveries` | whole number | 3 to 10 | Parcels to deliver to finish the shift (the goal of the round). |
| `startTime` | whole number | 30 to 240 | Seconds on the clock when the round starts. |
| `timePerDelivery` | whole number | 10 to 90 | Seconds added for the first delivery. |
| `timeDecay` | number | 0 to 10 | Seconds taken off the bonus for each delivery already made (never below 8 seconds). |
| `minDistance` | whole number | 1 to 8, and below `gridSize` | Least number of blocks between a pickup and its drop-off. It grows by one every three deliveries, up to `gridSize - 1`. |
| `traffic` | whole number | 0 to 40 | Other cars on the road at the start. |
| `trafficGrowth` | whole number | 0 to 5 | Cars added after each delivery. |
| `grip` | number | 0.5 to 1.2 | Tyre grip. 1 is dry asphalt; lower values slide more. |

Pay rule: `coins x 10 + deliveries x 50` must not exceed 1000, the most one round may pay. The
ranges above keep every valid level within it; the validator checks it anyway.

Rising difficulty comes from the data: the clock bonus shrinks by `timeDecay`, traffic grows by
`trafficGrowth`, and drop-offs move further apart.

## Complete example

`levels/harbor-town.json`:

```json
{
  "id": "harbor-town",
  "name": "Harbor Town",
  "description": "Tidy blocks, wide roads and light traffic. A gentle first shift.",
  "theme": "harbor",
  "seed": 1201,
  "gridSize": 6,
  "blockSize": 360,
  "roadWidth": 96,
  "buildingDensity": 0.85,
  "treeDensity": 0.25,
  "coins": 40,
  "deliveries": 8,
  "startTime": 75,
  "timePerDelivery": 40,
  "timeDecay": 2,
  "minDistance": 2,
  "traffic": 6,
  "trafficGrowth": 1,
  "grip": 1
}
```
