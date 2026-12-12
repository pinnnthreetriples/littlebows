# The design system of the LittleBows games

Everything a game screen is made of lives here, on five shelves. A shelf takes only from the shelves below it.

| Shelf | What | Where |
|---|---|---|
| 5. Screens | Layout and the order of events. No colour, no time, no drawing of its own. | `wheel.js` + `wheel/`, `win.js` + `win/`, `funnel/` |
| 4. Components | Lamp button, small buttons, bar, sheet, top bar, ribbon, prizes in parts, sprite text. Each has its states. | `ds/components/*.css`, builders in `funnel/kit.js`, `ds/fx.js`, `ds/ribbon.js`, `ds/rigs.js`, `ds/text.js` |
| 3. Parts | Particles, sound, haptics, the press behaviour. | `ds/particles.js`, `ds/dom-burst.js`, `ds/fx.js` |
| 2. Motion | Named effects, shared keyframes, the strength of the big shows. | `ds/motion.js`, `ds/motion.css`, `ds/shows.js` |
| 1. Tokens | Every colour, time, curve and layer. | `ds/tokens.css` (read by scripts through `ds/tokens.js`), `ds/env.js` |

See it all live: open `ds/styleguide.html`. Check that the rules hold: `python ds/check.py`.

## Tokens

`ds/tokens.css` is the only file that holds a raw value.

- **Colours** — 77, in families (`gold-1 … gold-11`, 1 is the lightest), stored as channels so any of them takes an alpha.
  CSS: `rgb(var(--gold-5))`, `rgb(var(--gold-5) / .5)`. Script: `color("gold-5")`, `color("gold-5", .5)`.
  Roles (`--text`, `--reward`, `--shade`, `--shade-deep`) say what a colour is for; new code uses a role when one fits.
- **Time** — an action takes one of 16 steps: `short1…4` (50–160 ms, answers to a finger), `medium1…4` (200–350 ms, buttons and
  rows), `long1…4` (400–550 ms, cards, windows, flights), `xlong1…4` (600–1000 ms, landings and shows). Ambient loops take one of
  12 steps `loop1…12` (1.2–6 s); neighbours are deliberately out of step so things do not pulse in unison.
  CSS: `var(--t-medium2)`. Script: `D.medium2` (seconds).
- **Curves** — six families. CSS: `var(--e-out)`, `--e-in`, `--e-inout`, `--e-out-strong`, `--e-inout-strong`, `--e-pop`,
  `--e-windup`. Script (GSAP): `E.out`, `E.outStrong`, `E.in`, `E.inStrong`, `E.inOut`, `E.wave`, `E.linear`, `E.pop`,
  `E.popStrong`, `E.popMax`, `E.windup`, `E.spring`, `E.springStrong`, `E.springMax`, `E.bounce`.
  For canvas maths the same curve is a function: `curve("pop")(0.5)`.
- **Layers** — `--z-dim`, `--z-sheet`, `--z-screen`, `--z-screen-ui`, `--z-overlay`, `--z-flight`, `--z-popup`, `--z-toast`,
  `--z-flash`. Inside a component plain `z-index: 1…9` is fine.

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
6. Reduced motion has one switch: `REDUCED` in `ds/env.js` for scripts, one block at the end of `ds/motion.css` for styles.
   The player sees the same screens and the same information, without the travel.

**Named effects** (`ds/motion.js`) — a screen names the movement instead of describing it:
`fadeIn`, `fadeOut`, `riseIn`, `dropOut`, `popIn`, `slamIn`, `bump`, `squash`, `ringOut`, `flashOut`.
`motion.riseIn(rows)` on its own, `tl.riseIn(rows, { stagger: .07 }, 0.4)` inside a timeline. One-off choreography (the win show,
the chest opening) stays a timeline in its own file, but takes its times and curves from the tokens.

**Keyframes** are named `<thing>-<motion>` (`lamp-blink`, `chest-lid-jump`) or with one word when many things share the motion
(`spin`, `breathe`, `bob`). A name is declared once in the project; the generic ones live in `ds/motion.css`, the rest beside
their component.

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

## The guard

`python ds/check.py` fails when any of these is broken:

1. a raw colour outside `ds/tokens.css`;
2. a raw duration or curve in a CSS animation / transition or in a GSAP call;
3. a keyframe name declared twice, or two keyframes with the same body;
4. a `var(--x)`, a colour token or a `D.` / `E.` name that does not exist;
5. a `z-index` of 10 or more that is not a `--z-*` layer;
6. an inline `<style>` or inline module in a page;
7. junk: backups, copies, debug hooks on `window` (tests may use the single handle `window.lbTest`);
8. a script line over 200 characters or a file over 500 lines.
9. anything unused: an animation nobody plays, an export nobody imports, a script or style file nobody loads.

Dead style rules are found by running the screens, not by reading: `_tools/covrun.sh` records which rules ever match in every
state of every screen, `python dstool/prune.py "<files>" --show` lists the ones that never did. Run it after removing a feature.

Formatting is Prettier's (`.prettierrc.json`): `npx prettier@3.3.3 --write .`

## Not here on purpose

A build step, a token pipeline (Style Dictionary, DTCG JSON), Storybook, a Figma link. One owner and no-build code do not need
them; this folder, the styleguide page and the guard do the same job.
