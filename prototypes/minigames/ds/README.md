# The design system of the LittleBows games

Everything a game screen is made of lives here, on five shelves. A shelf takes only from the shelves below it.

| Shelf         | What                                                                                                                                                                                         | Where                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 5. Screens    | Layout and the order of events. No colour, no time, no drawing of its own.                                                                                                                   | `wheel.js` + `wheel/`, `win.js` + `win/`, `funnel/`                                                        |
| 4. Components | Lamp button, small buttons, bar, sheet, top bar, ribbon, materials, the page ground (`backdrop`), the «no connection» screen (`netdown`), prizes in parts, sprite text. Each has its states. | `ds/components/*.css`, builders in `funnel/kit.js`, `ds/fx.js`, `ds/ribbon.js`, `ds/rigs.js`, `ds/text.js` |
| 3. Parts      | Particles, sound, haptics, the press behaviour.                                                                                                                                              | `ds/particles.js`, `ds/dom-burst.js`, `ds/fx.js`                                                           |
| 2. Motion     | Named effects, shared keyframes, the strength of the big shows.                                                                                                                              | `ds/motion.js`, `ds/motion.css`, `ds/shows.js`                                                             |
| 1. Tokens     | Every colour, time, curve and layer.                                                                                                                                                         | `ds/tokens.css` (read by scripts through `ds/tokens.js`), `ds/env.js`                                      |

See it all live: open `ds/styleguide.html`. Check that the rules hold: `python ds/check.py`.

## Tokens

`ds/tokens.css` is the only file that holds a raw value.

- **Colours** — 84, in families (`gold-1 … gold-11`, 1 is the lightest), stored as channels so any of them takes an alpha.
  CSS: `rgb(var(--gold-5))`, `rgb(var(--gold-5) / .5)`. Script: `color("gold-5")`, `color("gold-5", .5)`.
  Roles (`--text`, `--reward`, `--shade`, `--shade-deep`) say what a colour is for; new code uses a role when one fits.
- **Time** — an action takes one of 16 steps: `short1…4` (50–160 ms, answers to a finger), `medium1…4` (200–350 ms, buttons and
  rows), `long1…4` (400–550 ms, cards, windows, flights), `xlong1…4` (600–1000 ms, landings and shows). Ambient loops take one of
  12 steps `loop1…12` (1.2–6 s); neighbours are deliberately out of step so things do not pulse in unison. `loop13…22` are
  more such beats (2–7.8 s) and `lag1…15` the offsets that keep lamps from pulsing together (a negative start is `calc(var(--t-lag6) * -1)`), `turn1…3` the 34–50 s turns of big rays; they exist for CSS custom properties
  (`--sd: var(--t-loop22)`), never write a number of seconds into a custom property.
  CSS: `var(--t-medium2)`. Script: `D.medium2` (seconds).
- **Curves** — six families. CSS: `var(--e-out)`, `--e-in`, `--e-inout`, `--e-out-strong`, `--e-inout-strong`, `--e-pop`,
  `--e-windup`. Script (GSAP): `E.out`, `E.outStrong`, `E.in`, `E.inStrong`, `E.inOut`, `E.wave`, `E.linear`, `E.pop`,
  `E.popStrong`, `E.popMax`, `E.windup`, `E.spring`, `E.springStrong`, `E.springMax`, `E.bounce`.
  For canvas maths the same curve is a function: `curve("pop")(0.5)`.
- **Type, shape, depth** — `--fs-8 … --fs-22` are the font sizes in use (named by pixels, `--fs-9-5` is 9.5px); `--r-1 … --r-18`,
  `--r-round` (50%), `--r-pill` (a capsule of any size), `--r-oval`, `--r-arch`, `--r-top` the corner radii; `--sh-drop-*` (a
  `drop-shadow()` for a picture), `--sh-text-*` (a text-shadow), `--sh-glow-*`, `--sh-inset-*`, `--sh-dim` the shadows that more than
  one thing uses. CSS: `font: 700 var(--fs-13)/1.3 Manrope`, `border-radius: var(--r-pill)`, `filter: var(--sh-drop-md)`. A shadow
  used only once stays beside its rule (counted per file in `RAW_SHADOWS` of `ds/check.py`; the count only goes down). Two shadows that
  differ by 0.05 of alpha are not always the same look: `--sh-drop-lg` (.6) and `--sh-drop-lamp` (.55) stay apart because a glow is
  cast from the shadow before it, and the difference shows on the edge.
- **Layers** — every `z-index` outside `ds/` is a `--z-*` token (or `auto`). Two scales: the _local_ steps that order the parts of one
  thing — `--z-under` (-1, behind its parent's content), `--z-base` (0), `--z-raise` (1, just above a neighbour), `--z-card` (2, a card or a
  label over its panel), `--z-bar` (3, a bar or capsule over cards), `--z-float` (4), `--z-top` (5), `--z-peak` (6), `--z-crown` (7) — and the
  _page_ layers, in this order: `--z-dim` (10), `--z-sheet`, `--z-screen`, `--z-screen-ui`, `--z-overlay`, `--z-flight`, `--z-popup`,
  `--z-toast`, `--z-flash` (60). Inside `ds/` a component may still write a plain 0…9. Raw z-index that is left sits in `RAW_Z` of the guard.
- **Space** — `--sp-1 … --sp-8`, `--sp-10`, `--sp-12`, `--sp-14`, `--sp-16`, `--sp-26`: the gaps, paddings and margins in use, named by
  their pixels. A `gap` / `padding` / `margin` value that equals a step takes it (`padding: var(--sp-5) var(--sp-12)`); a value without a step
  (9px, 15px, a negative margin) stays a number — nothing is rounded to the nearest step. A small negative margin that equals a step reads `calc(var(--sp-4) * -1)`; large negative offsets of drawn art stay numbers. Raw values that have a step sit in `RAW_SPACE`.
- **The panel** — the drawn panel (`.pnl`, and the parts a script builds without the class: `.ofr`, `.oc`, `.pack` unless it is a `.jel`, `.fcard`) is one 9-slice
  in `ds/components/materials.css`. The width of its edge is the custom property `--pnl-w` (20px unless set): `--pnl-w: 14px` in the
  screen's rule, never `border` or `border-image` again.

## The motion standard

1. Things **enter** on a curve that slows down (`out`, `pop`) and **leave** on one that speeds up (`in`) — and leave faster than
   they entered.
2. An answer to a finger is shorter than 160 ms (`short*`).
3. A big event has three beats: wind-up, hit, settle.
4. How strong a show is comes from `ds/shows.js` only: `GRADE` (the win show by rarity — charge, flash, rings, coins, confetti,
   rain, count-up, shake, encore) and `TURBO` (taps to fill the bar, seconds of super-speed, the levels where the bar changes
   state). Any show can be fast-forwarded with a tap.
5. Budget for the phone: animate only position, scale, rotation and opacity; never a filter or a shadow in a loop; what cannot be
   seen does not move (hidden things pause); canvases repaint at most 60 times a second.
6. Reduced motion has one switch for styles: the one `prefers-reduced-motion` block at the end of `ds/motion.css` (it stops every
   CSS animation, so no component writes its own). Scripts read `REDUCED` in `ds/env.js`; a few older modules still ask
   `matchMedia` themselves (listed in the cleanup notes), new code must not.
   The player sees the same screens and the same information, without the travel.

**Named effects** (`ds/motion.js`) — a screen names the movement instead of describing it:
`fadeIn`, `fadeOut`, `riseIn`, `dropOut`, `popIn`, `slamIn`, `bump`, `squash`, `ringOut`, `flashOut`.
`motion.riseIn(rows)` on its own, `tl.riseIn(rows, { stagger: .07 }, 0.4)` inside a timeline. One-off choreography (the win show,
the chest opening) stays a timeline in its own file, but takes its times and curves from the tokens.

**Keyframes** are named `<thing>-<motion>` (`lamp-blink`, `chest-lid-jump`) or with one word when many things share the motion
(`spin`, `breathe`, `bob`). A name is declared once in the project; the generic ones live in `ds/motion.css`, the rest beside
their component. Loops that differ only in their numbers are one keyframe whose numbers are custom properties of the element — never a
new keyframe per size: `rock` (`--rock-a`), `beat` (`--beat-a`, `--beat-lo`, `--beat-hi`), `drift` (`--drift-y0/-r0/-y1/-r1`), `glow`
(`--glow-o0/-o1`, `--glow-s0/-s1` or `-x0/-x1`), `bob` (`--bob-y`, `--bob-r`). Example: `animation: beat var(--t-loop9) var(--e-inout)
infinite; --beat-a: 9deg; --beat-lo: 0.96; --beat-hi: 1.08;`. The guard counts the keyframes that still share a shape with another and
the number only goes down.

**Particles** — one engine (`makeParticles`) and named recipes: `sparks`, `coinBurst`, `fountain`, `cannon`, `confetti`,
`firework`, `dust`. For pieces thrown in the page rather than on a canvas: `ds/dom-burst.js`.

## How to…

- **Change a colour everywhere** — edit its line in `ds/tokens.css`.
- **Make every entrance softer / every exit quicker** — edit the effect's defaults in `ds/motion.js`, or the token it uses.
- **Make rare wins longer** — edit the row in `GRADE` (`ds/shows.js`).
- **Add a component** — its CSS goes to `ds/components/<name>.css` (imported from `funnel/funnel.css` or `ds/components.css`),
  its builder next to the others, and it must appear on `ds/styleguide.html` with every state.
- **Build a new game** — take tokens, effects, particles and components from here; the game's own folder holds only its layout and
  its order of events. If the game needs a new movement that another game could use, it becomes a named effect first.

## Pages: loading, history, the wheel's controls

- **Loading screen** — `ds/components/page.css` paints it from the first frame (no markup, no pictures); `ready()` (`ds/ready.js`) takes it away
  (`ready(cap)`: the pictures are waited for at most `cap` ms). A page that must wait for the server or for a scene before it has anything to
  show says `data-ready="page"` on `<html>` and calls `ready()` itself (`funnel/kit.js` otherwise calls it as soon as the page has built itself).
  `html.wait` brings the loader back over a page that is ready (the wheel waits with it for the chest page).
- **No white flash** — every page of its own sets the dark ground on `<html>` before its stylesheets (guard rule 16); `ready()` lets it go.
- **History** — a page that is finished (a played win, a sold deck, a visited room) is replaced, never left behind: leaving it uses
  `location.replace`. A page the browser brings back from its memory (`pageshow` with `persisted`) is loaded again (`net/fresh.js`, imported by `net/live.js`).
- **A spin starts only from a deliberate press** — `wheel/guard.js`: the press must have begun on the spin control, on a visible and settled page
  (0.4 s after the loading screen goes), and only the «spin once more» button of a win window may queue the next spin (`again()` in `win/content.js`).
- **A panel that shows nothing through** — `.pnl.solid` (the editor's save dock).

## The guard

`python ds/check.py` fails when any of these is broken:

1. a raw colour outside `ds/tokens.css`;
2. a raw duration or curve in a CSS animation / transition or in a GSAP call;
3. a keyframe name declared twice, two keyframes with the same body, or more keyframes of one shape (the same moves, other numbers) than before;
4. a `var(--x)`, a colour token or a `D.` / `E.` name that does not exist;
5. a `z-index` outside `ds/` that is not a `--z-*` layer, and a `gap` / `padding` / `margin` in pixels that has a `--sp-*` step (per-file counts of the older screens only go down);
6. an inline `<style>` or inline module in a page;
7. junk: backups, copies, debug hooks on `window`;
8. a script line over 200 characters or a file over 500 lines.
9. anything unused: an animation nobody plays, an export nobody imports, a script or style file nobody loads;
10. a ds component selector redefined outside `ds/` (the few deliberate overrides are listed with their reason in `OVERRIDES`);
11. a raw font size or radius, or a shadow used again that is not a `--sh-*` token;
12. a `prefers-reduced-motion` block anywhere but `ds/motion.css`;
13. a raw duration hidden in a custom property (`--d: 2.3s`);
14. a page of its own without the dark ground (`rgb(84 16 122)`, the value of `--violet-13`) on `<html>` before its stylesheets: an inline `style`, or a script above the links (the page in the wheel's frame stays see-through).

Dead style rules are found by running the screens, not by reading: `_tools/covrun.sh` records which rules ever match in every
state of every screen, `python dstool/prune.py "<files>" --show` lists the ones that never did. Run it after removing a feature.

Formatting is Prettier's (`.prettierrc.json`): `npx prettier@3.3.3 --write .`

## Not here on purpose

A build step, a token pipeline (Style Dictionary, DTCG JSON), Storybook, a Figma link. One owner and no-build code do not need
them; this folder, the styleguide page and the guard do the same job.
