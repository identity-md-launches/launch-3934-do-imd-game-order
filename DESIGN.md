# DESIGN.md: Kerbside Courier

This document describes the design as it is built. The sources of truth are `src/styles.css` for
interface tokens and components, `src/world.js` (`PALETTES`) for the colours drawn on the canvas,
`src/main.js` (the `draw*` functions) for in-game drawing, and `index.html` for the markup. Values
below are copied from those files.

## Overview

A full-window canvas shows a top-down, lightly three-dimensional town. Small, dark, translucent
panels float over it for the menu, pause and end screens and the heads-up display. The interface
stays quiet and low-contrast against the scenery. One warm amber accent marks the player's van and
the main action; blue and green mark the pickup and drop-off, and gold marks coins. The menu sits
over a slowly drifting view of the selected town, so the first screen already shows the game.

## Colors

Interface tokens (`src/styles.css`, `:root`):

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#14171c` | Page background behind the canvas; `theme-color` |
| `--panel` | `rgba(20, 23, 28, 0.9)` | Panels, HUD chips, toast, icon buttons |
| `--surface` | `#232830` | Level rows |
| `--surface-hi` | `#2e353f` | Secondary buttons, hovered or selected level row |
| `--text` | `#f4f1e8` | Primary text |
| `--muted` | `#b8bcc4` | Secondary text, labels |
| `--accent` | `#ffb238` | Primary button, selected level ring, player van, pressed pedal |
| `--accent-ink` | `#1d1404` | Text on the accent |
| `--pickup` | `#4aa8ff` | Pickup marker and arrow (also used literally in `main.js`) |
| `--drop` | `#3ddc84` | Drop-off marker and arrow (also used literally in `main.js`) |
| `--danger` | `#ff6b5b` | Clock in its last ten seconds |
| `--focus` | `#ffe08a` | Focus ring |

Literal UI values: primary hover `#ffc261`, secondary hover `#3a424e`, pedal background
`rgba(20, 23, 28, 0.62)`, pressed pedal `rgba(255, 178, 56, 0.85)`, screen scrim
`rgba(10, 12, 15, 0.35)`.

World palettes (`PALETTES` in `src/world.js`), one per level `theme`:

| Role | `harbor` | `suburb` | `dunes` |
| --- | --- | --- | --- |
| Road | `#3a3e45` | `#43464c` | `#6b5444` |
| Lane line | `#e9dfb8` | `#f0f0e6` | `#f2dfb5` |
| Kerb / sidewalk | `#b9bcc0` / `#8f9399` | `#c4c4bc` / `#a3a39a` | `#c9a57a` / `#bd9466` |
| Park / lot | `#4c7444` / `#6f747a` | `#5a8a48` / `#6a9a55` | `#d3a66c` / `#c99a62` |
| Outside the town | `#2a5a6e` (water) | `#3f6b34` | `#9c6b45` |

Each palette also has lists of wall, roof and tree colours. Coins are `#c98f12` rim, `#ffd54a`
face, `#fff4c2` glint. Traffic cars take one of seven body colours (`CAR_COLORS`).

## Typography

One family: the system UI stack (`--font`: `system-ui, -apple-system, "Segoe UI", Roboto,
"Helvetica Neue", Arial, sans-serif`). No web fonts are loaded.

| Token | Size | Used for |
| --- | --- | --- |
| `--fs-sm` | 14px | Labels, HUD stat labels, objective, hints, level best score, pedal labels |
| `--fs-md` | 16px | Body, lead line, HUD values, toast on small screens |
| `--fs-lg` | 20px | `h2` on pause and end, primary button, toast |
| `--fs-xl` | 32px | `h1` game name |

Weights: three in total. 400 body, 600 level names and secondary buttons, 800 headings, the primary
button, HUD values, results, pedal labels and the toast. Line height 1.45 for text, 1.1 for headings, letter-spacing -0.01em on headings
only. Numbers that change (clock, counts, scores) use `font-variant-numeric: tabular-nums` so they
do not jitter. Headings use `text-wrap: balance`, the lead line `text-wrap: pretty`.

## Layout

- Spacing scale: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px,
  `--space-5` 24px.
- The canvas is fixed to the whole window; `html` and `body` have `overflow: hidden` and the body
  is `position: fixed`, so the page never scrolls during play. Screens are fixed overlays centred
  with `place-items: center` and padded by the safe-area insets.
- Panels are `min(420px, 100%)` wide, a one-column grid with a 12px gap and 24px padding.
- HUD: stat chips wrap in a row at the top left; the objective line sits below them. Pause and
  mute live together at the top right (`.corner`); the minimap is drawn on the canvas below them.
- Touch pedals: steering on the bottom left, Drift, Brake and Gas on the bottom right, so two
  thumbs work a phone held sideways.

Responsive behaviour:

| Condition | Change |
| --- | --- |
| `max-width: 560px` or `max-height: 420px` | Speed chip hidden; pedals shrink (76 to 64px, Gas 104 to 88px tall); toast drops to 16px and moves to 96px from the top |
| `max-height: 520px` | Panel padding 16px, gap 8px |
| `max-height: 520px` and `min-width: 600px` (phone sideways) | Menu panel becomes two columns, 720px wide: name, line and Start on the left, town list and description on the right, controls hint across the bottom |
| Portrait phone in play (script) | A hint asks the player to turn the phone sideways; the game still plays |
| Canvas | Camera zoom is `min(width, height) / 560`, clamped to 0.55 to 1.25, and eases out by up to 18% at speed. Device pixel ratio is capped at 2, or 1.25 on very large windows |

## Elevation and depth

The interface is flat: panels separate from the scene by their near-opaque dark fill and a 6px
backdrop blur, not by borders or shadows. No surface has both a border and a shadow. Depth lives
in the world: buildings lean away from the camera in proportion to their height
(`drawBuilding`), cast a fixed shadow to the lower right at `rgba(0,0,0,0.22)`, and cars, trees
and coins carry soft offset shadows.

## Shapes

`--radius` 12px for panels, `--radius-sm` 8px for buttons, rows, chips and the toast. Pedals are
circles; Gas is a 40px-radius pill. Cars are 44 by 22 world pixels with 6px corners.

## Components

| Component | Source | States |
| --- | --- | --- |
| `.btn` | `src/styles.css` | Default `--surface-hi`; hover `#3a424e`; active scales to 0.98; disabled 55% opacity; focus ring 3px `--focus` |
| `.btn-primary` | `src/styles.css` | Amber fill, 20px 800 text, at least 48px tall; hover `#ffc261` |
| `.level` (radio row) | `renderLevelList()` in `src/main.js` | At least 44px; hover and checked use `--surface-hi`, checked adds a 2px amber inset ring; shows `Best n` or `New` |
| `.icon-btn` | `index.html` (`#btn-mute`, `#btn-pause`) | 44 by 44px; mute swaps its sound waves for a cross via `aria-pressed` |
| `.stat` chips, `.objective` | `index.html`, `updateHud()` | The clock chip turns `--danger` in its last ten seconds (`.warn`) |
| `.pad-btn` pedals | `index.html`, pointer handlers in `src/main.js` | `.on` while any finger or mouse holds it; several at once |
| `.toast` | `toast()` | Fades in for 2.2s; `role="status"` announces it |
| Screens `#menu`, `#pause`, `#end` | `index.html`, `showScreen()` | One at a time; focus moves to the main button when a screen opens |
| Canvas marks | `draw()` in `src/main.js` | Pickup ring blue, drop-off ring green, both pulse; edge arrow points to an off-screen target; minimap with coins, target and van |

Motion: buttons ease over 120ms, the toast over 200ms, on named properties only. With
`prefers-reduced-motion: reduce` those transitions are off, the menu camera stops drifting, markers
stop pulsing, coins stop spinning and crashes do not shake the camera.

## Do's and Don'ts

- Do keep amber for the player and the one main action on each screen.
- Do keep blue for pickup, green for drop-off and gold for coins, and always pair them with words
  (objective line, toast); colour is never the only signal.
- Do add sizes only from the four type tokens; the interface uses four sizes.
- Don't add borders or shadows to panels; they float on the blur.
- Don't put text in all caps or add small labels above headings.
- Don't let the page scroll: new interface goes into the fixed overlays.
