# Mini App design system

The page is plain HTML, CSS and ES modules in `static/`. Its look lives in two files and nowhere
else: `static/css/tokens.css` (colours, spacing, radii, type) and `static/css/components.css`
(every component). A screen is built from these components. If one is missing, add it there, in
the same style, and list it here: do not style a one-off inside a script or invent a second look.

## Tokens

Use the variables, never a literal value: `--bg0..2`, `--sf2/3` (surfaces), `--line`, `--t1..3`
(text), `--gold*` (primary), `--vio*` (secondary), `--mint` (success), `--danger`; spacing on the
4/8 grid (`--s1..6`); radii `--r-s` 12, `--r-m` 16, `--r-l` 24; fonts `--font` (Manrope, body) and
`--font-d` (Unbounded, headings). Touch targets are at least 44px high.

## Components

| Component | Markup | Notes |
|---|---|---|
| Buttons | `.btn` + `.btn-primary` / `.btn-success` / `.btn-secondary` / `.btn-tertiary` | one `.btn-primary` per screen; `.dng` makes a tertiary one red |
| Text / number field | `<label class="fld">Caption<input></label>` | 48px, dark fill, `--line` border |
| **Dropdown** | `<div class="fld"><span class="fl" id="x-l">Caption</span><div class="sel" id="x"></div></div>`, then `mountSelect(el, { options, value, label: 'x-l', onChange })` from `js/select.js` | **the only way to pick from a short list. Never a native `<select>`**: the system menu is grey and off-brand. Keyboard and screen readers work (combobox/listbox). Read or set the choice with `.value` |
| Switch | `<button role="switch"><i class="sw on"></i></button>` | `.sw-row` for a switch next to a title |
| Sheet (bottom card on a dim overlay) | `.ov` > `.pc.sheet`, title `.pn`, buttons in `.acts` | see `js/sheet.js` |
| Cards and rows | `.ec` card, `.er` row, `.chip`, `.note` | the owner's editor |
| Messages | `.err` (red, in a form), `.chance` / `.hint` (gold / grey line), `toast()` | |

Every component needs focus (`:focus-visible` is global), hover/active states, `aria-*` for
anything that is not a plain button or input, and a `prefers-reduced-motion` fallback for its
animation (see the end of `components.css`).

## Rules

1. Reuse a component from the table. Native controls that open a system UI (`<select>`) are not
   allowed; `tests/architecture/test_miniapp_design.py` fails on them.
2. New component: CSS in `components.css`, behaviour in its own `js/<name>.js` if it needs any,
   one row in the table above.
3. Texts the owner sees are Russian; texts the player sees go through `T()` / `UI_TEXTS`.
