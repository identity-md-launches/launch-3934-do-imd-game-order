# Validation record: Kerbside Courier

## 1. Scope and assumptions

- **Reviewed:** the production export in `dist/`, served locally under a subpath (`/preview/`)
  by `scripts/browser-check.mjs` and by the design-critic probe. Flows covered: menu and town
  choice, starting a round, driving with keyboard, mouse and touch, coin pickup, parcel pickup and
  delivery, pause, restart, leaving for the menu, losing on time, the end screen and mute.
- **Stack choice:** plain ES modules with JSDoc types instead of Vite, React and TypeScript. When
  the work started, this machine's disk had 9 MB free (`df`: `/` 100% used, 9 MB available), so a
  Vite and React install could not fit. The game needs no framework: one canvas plus a few
  overlays. `npm run build` copies the static site into `dist/`. TypeScript 5.9.3 is the only
  dev dependency (in `package.json` and `package-lock.json`). For the typecheck it was installed
  outside the repository, in `/dev/shm`.
- **Inferred choices:** the request asks for "realistic open world sandbox car game ... phone
  sideways". This became a top-down town you can drive anywhere in, with a grip and slide car
  model, traffic, solid buildings and trees, parks you can drive across, and pedals laid out for
  two thumbs on a sideways phone. The arcade's goal and lose rules are a delivery shift against
  the clock, plus van damage.
- **Not in the product:** themes, localisation, forms, dialogs beyond the three screens. These
  checks are not applicable.

## 2. Coverage (Better Interface, six domains)

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | Native `button`, `fieldset`/`legend` and radio `input`s; every icon button has an `aria-label`; mute exposes `aria-pressed`. The canvas has `role="img"` and a label. The toast is `role="status"`. Focus moves to the main button when the pause, end or menu screen opens (`src/main.js:312`, `:321`, `:347`). Visible 3px focus ring (`src/styles.css:62`). The whole game plays from the keyboard. Reduced motion stops camera drift, marker pulse, coin spin and shake (`src/main.js:17`) and the CSS transitions (`src/styles.css:335`). Taste probe: contrast pass, targets pass. |
| Layout | Checked | No page scroll at 320x568, 390x844, 844x390 and 1440x900 on the menu, and none at 844x390 in play (browser-check). Title and Start are on the first screen at every one of those sizes. Probe layout check: no horizontal scroll, overlaps or clipped text at 320, 390 and 1440. |
| Writing | Checked | One sentence explains how to play. Buttons name their action ("Start driving", "Play again (R)", "Leave for menu"). End screens state the cause and how to do better. Probe copy budget: 45 words of prose at 390 (bar 60). No em dashes or emoji (probe glyphs check). |
| Typography | Checked | Four sizes (14, 16, 20, 32 px), one family, three weights (400, 600, 800). Tabular numbers in the HUD and results. Probe type-sizes and type-faces checks pass. |
| Colors | Checked | Tokens in `src/styles.css:2`. Blue, green and gold markers always come with words (objective line, toast, HUD). Probe contrast check passes for measured text. Text over the canvas sits on 90%-opaque panels and was not measured by the probe (24 boxes over canvas). |
| UI | Checked | States for hover, active, disabled, checked, pressed (pedals) and warn (clock). No surface has both a border and a shadow. No `transition: all`. No endless motion under reduced motion (probe chrome and motion checks). |

Unperformed subchecks: screen-reader session, physical-device touch test, native browser 200%
zoom, and listening to the sound effects. Sound was verified only as code paths that run without
errors.

## 3. Findings and fixes

| # | Severity | Domain | Source | Evidence | Fix | Recheck |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | High | Layout | `src/styles.css:315` (`.menu-panel`) | browser-check at 844x390 with real fonts: Start button bottom at 410px, below the 390px screen, so a sideways phone could not see Start | Two-column menu for `max-height: 520px and min-width: 600px`: name, line and Start left; towns right | Start bottom 288px; check passes; screenshot viewed |
| 2 | Medium | Layout | `src/styles.css:318` | 844x390 screenshot: the name and the lead line were split apart by a stretched grid row | `grid-template-rows: auto 1fr auto auto` plus `align-self: start` on the lead | Viewed in the next run |
| 3 | Medium | UI | `src/main.js:972` | 1280x800 play screenshot: tall roofs shifted up to about 200px from their footprints and read as broken walls | Lean factor 0.0032 to 0.0011 per unit of height | Cover screenshot shows coherent blocks |
| 4 | Medium | Layout | `src/styles.css:272`, `:306` | 844x390 play screenshot: the toast at 30% height covered the van | Toast moved to 22% (96px on short screens) and set at 16px there | Rechecked in the browser run |
| 5 | Low | Typography | `src/styles.css:164`, `:191` | A fourth weight (700) was used in play screens | All 700 became 800, leaving three weights | Probe type-faces: 3 weights |
| 6 | Low | Code | `src/world.js:42` | `tsc --strict`: TS7006, parameter `seed` implicitly `any` | JSDoc `@param {number} seed` | Typecheck exit 0 |
| 7 | Low | Delivery | `scripts/browser-check.mjs` | The first cover capture showed the van at the town edge, half the frame empty | The cover is now taken mid-town at speed, after a delivery | `cover.webp` viewed |

Remaining limitation: the radio circles are 20px, but each sits inside a 44px-tall row that is
fully clickable. The probe counts 3 controls under the 44px comfortable size and none that fail.

## 4. Verification

Commands run on this machine on the final source:

| Command | Outcome |
| --- | --- |
| `node /dev/shm/ts/node_modules/typescript/bin/tsc -p tsconfig.json` (what `npm run typecheck` runs; strict) | exit 0, no errors |
| `node scripts/build.mjs` (`npm run build`) | exit 0, `dist/` holds `index.html`, `favicon.svg`, `cover.webp`, `src/`, `levels/` |
| `node scripts/check.mjs` (`npm run check`) | exit 0, 31 passes: syntax of every module, 9 rejected bad levels, relative assets present in `dist/`, title/description/og tags/favicon, no absolute URLs or socket/beacon calls |
| `node scripts/validate-all.mjs` (`npm run validate`) | `ok` and exit 0 for `index.json`, `harbor-town.json`, `pine-hollow.json`, `red-mesa.json` |
| `node scripts/preview.mjs` | served `/` and `/levels/index.json` with 200; a path outside `dist/` got 404 |
| `CHROME=<playwright chromium-headless-shell 1260> node scripts/browser-check.mjs /dev/shm/kc-shots --cover` | **44/44 passed** (below) |
| `IMD_PLAYWRIGHT=~/.imd-taste/.../playwright/index.mjs node .imd/reads/skills/design-critic/scripts/taste.mjs --out /dev/shm/taste` | **16/16 passed**: render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share |

What the browser check exercises, with real input events sent through the DevTools protocol:

- **Menu (4 sizes):** at 320x568, 390x844, 844x390 and 1440x900 there is no page scroll, the
  menu lists the 3 levels from `levels/index.json`, and the title and a 48px Start button are on
  the first screen.
- **Before Start:** nothing is reported to `PlayToEarn`.
- **Start:** one click starts a round, and `start()` is called once.
- **Keyboard and autopilot:** ArrowUp moves the van. An autopilot steering by arrow keys along the
  roads delivered 3 parcels. The `task()` and `coin()` counts matched the HUD, and the HUD showed
  parcels and coins.
- **Pause, restart, menu, mute:** P pauses. R restarts, which calls `end()` then `start()` and
  resets coins. Leaving for the menu calls `end()`. The mute button toggles `aria-pressed`.
- **Mouse:** holding the button drives the van toward the pointer.
- **Touch at 844x390:** a tap on Start begins a round and the pedals appear. Holding Gas and
  Steer right with two fingers both drives and turns. There is no page scroll in play. At 390x844
  in play the "turn sideways" hint shows.
- **Bad level and waiting:** with a list naming a broken level and a valid one, the broken level is
  skipped. Waiting 31 s runs the clock out. The round reports only `start` and `end`, the end
  screen reads "Out of time" with 0 coins and 0 parcels, and R starts a new round.
- **Errors and network:** no script errors, no failed requests, no requests leaving the site.

Screenshots viewed: menu at 390x844 and 844x390, play at 1280x800 and 844x390 with touch,
`cover.webp`, and the probe's `390.png`. The probe's output went to `/dev/shm/taste` rather than
`test/scratch/taste` because the repository's disk had about 6 MB free. It is a folder outside
the tree, which the probe allows.

Environment notes: the cached Chromium needed `LD_LIBRARY_PATH` set to an existing library tree
in `/tmp/chromedeps`, and a `FONTCONFIG_FILE` pointing at its DejaVu fonts. Without fonts,
headless screenshots render no text. That was an environment issue, not a game bug.

The last source edit was the JSDoc comment in finding 6. The probe ran on the export built just
before it; the comment does not change runtime code. The final `dist/` was rebuilt after it,
passed `npm run check` and the typecheck, and the browser check ran again on it: 43/43 passed.
That run omits `--cover`, so it has one check fewer than the 44/44 cover run. `cover.webp` is a
1280x800 WebP taken from the game in play during the cover run, and is identical in the root and
in `dist/`.

## 5. Completion

**Complete for the stated scope.** Limitations: no physical phone, screen reader or native-zoom
test; sound effects not listened to; contrast of text over the canvas not measured.
