# Mini App design system

The page is plain HTML, CSS and ES modules in `static/`. Its look lives in two files and nowhere
else: `static/css/tokens.css` (colours, spacing, radii, type) and `static/css/components.css`
(every component). A screen is built from these components. If one is missing, add it there, in
the same style, and list it here: do not style a one-off inside a script or invent a second look.

The web version of the bot (`/w/`, `shop_bot/webchat/static/`) is not part of the Mini App: it is
a messenger page with a look of its own, kept in its single `chat.css`.

## Tokens

Use the variables, never a literal value: `--bg0..2`, `--sf2/3` (surfaces), `--line`, `--t1..3`
(text), `--gold*` (primary), `--vio*` (secondary), `--mint` (success), `--danger`; spacing on the
4/8 grid (`--s1..6`); radii `--r-s` 12, `--r-m` 16, `--r-l` 24; fonts `--font` (Manrope, body) and
`--font-d` (Unbounded, headings); motion `--dur-fast` 120ms, `--dur-base` 180ms, `--dur-slow` 220ms
and `--lift` 6px (see Motion). Touch targets are at least 44px high.

## Components

| Component | Markup | Notes |
|---|---|---|
| Buttons | `.btn` + `.btn-primary` / `.btn-success` / `.btn-secondary` / `.btn-tertiary` | one `.btn-primary` per screen; `.dng` makes a tertiary one red |
| Text / number field | `<label class="fld">Caption<input></label>` | 48px, dark fill, `--line` border |
| **Dropdown** | `<div class="fld"><span class="fl" id="x-l">Caption</span><div class="sel" id="x"></div></div>`, then `mountSelect(el, { options, value, label: 'x-l', onChange })` from `js/select.js` | **the only way to pick from a short list. Never a native `<select>`**: the system menu is grey and off-brand. Keyboard and screen readers work (combobox/listbox). Read or set the choice with `.value` |
| Switch | `<button role="switch"><i class="sw on"></i></button>` | `.sw-row` for a switch next to a title |
| Sheet (bottom card on a dim overlay) | `.ov` > `.pc.sheet`, title `.pn`, buttons in `.acts` | see `js/sheet.js` |
| Cards and rows | `.ec` card, `.er` row, `.chip`, `.note` | the owner's editor |
| **Step chips** | `.stps` row of `.stp` chips (a `.sel` dropdown and `.stp-c` buttons ← × →; `.v` marks the video, `.bad` the step the rules stop at) and a `.stp-add` button, inside a `.sc` scenario card | the newbies' scenarios, `js/scenarios.js` |
| Start skeleton | `.sk` with `.sk-b` blocks in `index.html`'s `#view` | the lobby's shape until `/api/state` answers; `app.js` keeps its markup to show it again on a reload; opacity-only pulse |
| Arc wheel (player) | `<div class="wb arc"><canvas></canvas><div class="ptr">…</div></div>` from `js/games/wheel-arc.js` | the wheel is wider than the screen: only the top arc with about three sectors shows, the pointer stays at the top centre, the bottom fades out (`mask-image`). Full bleed up to 460px, centred, its sides fade in a wider window. The owner's editor keeps the full circle (`.wb` without `.arc`, `js/games/wheel.js`) |
| Messages | `.err` (red, in a form), `.chance` / `.hint` (gold / grey line), `toast()` | |
| **Sample tile** | `.smp-list` column of `.smp` > `button.smp-t` (`img.smp-cv` cover, `.smp-pl` round play button, `.smp-nm` title); `.smp.off` + `.smp-hd` «Скрыт» for a hidden one | «Пробники», `js/samples.js`. Full width, `clamp(136px,40vw,200px)` high, `--r-l`. Only the cover, the play button and the title: no badges, prices or filters. Static covers; the play button grows on hover. Skeleton: `.sk-b.sk-smp` |
| **Sample player** | `.ov` > `.pc.sheet.smp-pv`: `.smp-vd` > `<video playsinline controls preload="none" poster>`, `.pn`, `.sub`, `.note`, `.acts` | the `src` is set when the card opens and removed (with `load()`) when it closes: nothing is downloaded before |
| **Tile tools** | `.smp-tl` row of `button.smp-tb` (↑ ↓ ✏️, `aria-label` each) in the tile's top right corner | the owner's edit mode, `js/samples-edit.js`. 36px buttons, a 44px touch area through `::before` |
| **Dashed add button** | `button.smp-add` | «＋ Добавить пробник» above the tiles in edit mode |
| Multi-line field | `<label class="fld">Caption<textarea></textarea></label>` | the sample's description |
| Player's discount (the newbie's offer, a discount won in a game) | `.ov` > `.pc.offer`: `.of-tag`, `.pn`, `.sub`, the gold deal card `.of-deal` (`.of-pct`, `.of-what`, `.of-cond`, timer `.of-tm`), the pack row `.of-pack` (`.of-pt`, `.of-pr`), `.acts`; a won discount has the line `.of-tip` and, in `.acts`, the recommended count as the `.btn-primary` and the other counts two in a row in `.of-opts`; the lobby's badge `.ofb` | `js/offer.js`. One shine sweep and one pop when it opens, no loop; the timer ticks once a second only while the screen is open, the badge once a minute through the lobby's clock |

Every component needs focus (`:focus-visible` is global), hover/active states, `aria-*` for
anything that is not a plain button or input, and a `prefers-reduced-motion` fallback for its
animation (see the end of `components.css`).

## Rules

1. Reuse a component from the table. Native controls that open a system UI (`<select>`) are not
   allowed; `tests/architecture/test_miniapp_design.py` fails on them.
2. New component: CSS in `components.css`, behaviour in its own `js/<name>.js` if it needs any,
   one row in the table above.
3. Texts the owner sees are Russian; texts the player sees go through `T()` / `UI_TEXTS`.

## Motion

Nothing on screen means nothing drawn. An infinite decorative animation animates only `transform`
and `opacity` (no `left`, no animated `box-shadow`) and its element carries no `filter`: put the
shadow on a static wrapper or a still copy (`.rbs`, `.ash`). While an overlay is open `setCovered()`
(`js/fx.js`) puts `.ovl` on `<html>` and `.ovl #app *` pauses every animation under it. Reduced
motion switches all animations off with one blanket rule on `#app *` and `#layer *`: a new animated
component needs nothing extra there. The one exception is the line of wins (`.tk`): it scrolls
with reduced motion too. Canvases draw on demand: the starfield is one still frame,
particles run a loop only while they exist, the wheel (the arc and the editor's circle alike)
redraws per frame only while spinning (a timer when a bulb changes otherwise) and the arc blits
baked sprites, never a shadow per frame; dice render per frame only during a throw.
Screen switches and sheets are short and quiet, and take the motion tokens (`DUR`, `LIFT` in
`js/fx.js`; with reduced motion they are 120ms and nothing travels, only fades): a screen fades
out in `DUR.fast` and the next rises in by `LIFT` in `DUR.base` (`show()` in `js/app.js`); a sheet
comes with `sheetIn()` and goes with `sheetOut()` (`js/fx.js`). A tap starts its change at once:
nothing waits for a press animation. The prize and offer cards keep their own pop.
`tests/architecture/test_miniapp_motion.py` checks this.
