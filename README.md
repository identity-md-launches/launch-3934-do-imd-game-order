# Kerbside Courier

An open-world driving game for the browser. Drive anywhere in a top-down town, grab the coins
lying on the roads and deliver parcels before the clock runs out. It plays with a keyboard, a
mouse, or a phone held sideways.

## How to play

- **Goal:** deliver every parcel on the level's list. Stop at the blue marker to load a parcel,
  then stop at the green marker to deliver it. Stopping means slowing below about 40 km/h inside
  the ring. An arrow at the screen edge and the minimap point the way.
- **Lose:** the clock reaches zero, or crashes push damage to 100%.
- **Score:** 100 per coin, 500 per parcel, and 20 per second left when you finish the shift. The
  best score for each town is kept in this browser (`localStorage`).
- **Rising difficulty:** each delivery adds less time, drop-offs move further apart and more
  traffic joins the roads.
- Coins never come back during a round, and nothing counts for waiting.

## Controls

| Action | Keyboard | Mouse | Touch |
| --- | --- | --- | --- |
| Accelerate | Up arrow or W | Hold the left button: the van drives toward the pointer | Gas pedal (bottom right) |
| Brake and reverse | Down arrow or S | Point behind the van while holding | Brake pedal |
| Steer | Left / Right arrows or A / D | Move the pointer | Arrow buttons (bottom left) |
| Drift (handbrake) | Space | | Drift button |
| Pause and resume | P or Escape | Pause button (top right) | Pause button |
| Restart the round | R (in play, paused or on the end screen) | Restart / Play again buttons | same |
| Mute | M | Speaker button (top right) | same |

Touch controls appear on touch screens. Several fingers work at once, so you can hold Gas and
steer together. In portrait the game still plays, and a hint suggests turning the phone sideways.

## Levels

Levels are data: `levels/<id>.json`, listed in order in `levels/index.json`. Three ship: Harbor
Town, Pine Hollow and Red Mesa. `LEVELS.md` documents every field and its range, with a full
example. Check a level with plain Node:

```sh
node tools/validate-level.mjs levels/red-mesa.json
```

## Arcade reporting

The game calls `window.PlayToEarn?.start()` when a round starts (also after a restart),
`.coin()` for each coin, `.task()` for each delivered parcel, and `.end()` once when a round ends:
won, lost, restarted or left for the menu. Without that object the game plays the same. The game
holds no money, no address and makes no network requests besides loading its own level files.

## Install, preview and rebuild

The site has no runtime dependencies: plain ES modules, a Canvas 2D renderer and Web Audio
sounds made in code. Node 20 or newer is enough to build it.

```sh
npm install            # only installs TypeScript, used for the typecheck
npm run build          # writes the static export to dist/
npm run preview        # serves dist/ at http://127.0.0.1:4173/ (Ctrl+C to stop)
npm run typecheck      # tsc over the JSDoc-typed sources (strict)
npm run check          # syntax, level rules, relative asset paths, no outside URLs
npm run validate       # runs tools/validate-level.mjs on every file in levels/
```

`dist/` is committed and is the published site: `index.html` with `favicon.svg`, `cover.webp`,
`src/` and `levels/`, all linked by relative paths, so it works from any folder or gateway
subpath. Opening `dist/index.html` straight from the file system cannot load the level files
(browsers block `fetch` on `file://`); serve the folder instead.

A browser play-through over the Chrome DevTools protocol, with no npm packages needed:

```sh
CHROME=/path/to/chrome-or-headless-shell node scripts/browser-check.mjs /tmp/shots
# add --cover to recapture cover.webp (1280x800) during play
```

## Checks run for this delivery

All were run on this machine against the final export. Details are in `VALIDATION.md`.

| Command | Result |
| --- | --- |
| `npm run build` (`node scripts/build.mjs`) | exit 0 |
| `npm run typecheck` (`tsc -p tsconfig.json`, TypeScript 5.9.3, strict) | exit 0, no errors |
| `npm run check` | 31 checks, exit 0 |
| `npm run validate` | all 3 levels and the index print `ok` |
| `node scripts/browser-check.mjs` (headless Chromium) | 44/44 passed |
| design-critic `taste.mjs` probe | 16/16 passed |

Limitations: tests ran in headless Chromium with emulated touch, not on a physical phone, and
sound was not listened to. See `VALIDATION.md`.

## Files

- `index.html`, `src/` (game code and styles), `levels/` (level data), `favicon.svg`, `cover.webp`
- `tools/validate-level.mjs`: level validator
- `scripts/`: build, preview, checks
- `DESIGN.md`: design tokens and components; `LEVELS.md`: level format; `VALIDATION.md`: review and test record

MIT licensed, see `LICENSE`.
