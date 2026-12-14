// The design system is the single source (SPEC §3): every look value lives in src/design/ only. Any other file that
// writes one by hand fails here, and `npm run build` runs this test first, so a violation cannot ship.
// The rules (tools/look-rules.py prints the same list with line numbers):
//   colour   0xRRGGBB, "#rgb", rgba(…)
//   font     a font family name
//   time     duration | delay | stagger | repeatDelay | each | amount: <non-zero number>
//   ease     ease: "<string>"                       (curves are named in design/)
//   delayed  gsap.delayedCall(<non-zero number>
//   pos_str  a timeline position string: "+=0.3", "<0.2", "open+=0.9"
//   pos_num  a number as a timeline position: }, 0.4)  or  ], 0.4)
//   xy       x | y | width | height | w | h: <non-zero number>
//   set      .position.set(<number> / .scale.set(<number>
//   assign   .x | .y | .width | .height | .rotation = <non-zero number>
//   alpha    alpha: 0.x / alpha = 0.x
//   num      any other number, on a line no rule above caught. Allowed: 0-4 (indices, halves, quarters), 0.5 and unit
//            numbers (10, 16, 60, 100, 180, 255, 360, 1000, 1024, 1048576). Logic-only files (NUM_EXEMPT) skip this rule.
// Comments are ignored. A line that ends with `// not-look: <reason>` is skipped (a value that is not part of the look,
// e.g. a 1-px texture); keep those rare.
// Allow-listed: src/lab/ is the design lab, a developer page (lab.html, not shipped in the game) that lays out a specimen
// board of every part; its rows, gaps and demo timings are the board's own, not the game's look.
import { describe, expect, it } from "vitest";

const src = import.meta.glob("../../src/**/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const outside = Object.entries(src).filter(([p]) => !p.includes("/src/design/") && !p.includes("/src/lab/"));
const NZ = String.raw`(?!0(?![.\d]))\d*\.?\d+`;
const RULES: Record<string, RegExp> = {
  colour: /0x[0-9a-fA-F]{6}\b|["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(\s*\d/g,
  font: /Unbounded|Manrope|Cairo/g,
  time: new RegExp(String.raw`\b(duration|delay|stagger|repeatDelay|each|amount)\s*:\s*${NZ}`, "g"),
  ease: /\bease\s*:\s*["'`]/g,
  delayed: new RegExp(String.raw`delayedCall\(\s*${NZ}`, "g"),
  pos_str: /["'`]\w*(?:[<>]|[+-]=)\d*\.?\d*["'`]/g,
  pos_num: new RegExp(String.raw`[}\]]\s*,\s*${NZ}\s*\)`, "g"),
  xy: new RegExp(String.raw`\b(x|y|width|height|w|h)\s*:\s*-?${NZ}`, "g"),
  set: /\.(position|scale)\.set\(\s*-?(?!0(?![.\d]))\d/g,
  assign: new RegExp(String.raw`\.(x|y|width|height|rotation)\s*=\s*-?${NZ}`, "g"),
  alpha: /\balpha\s*[:=]\s*0?\.\d/g,
};

const NUM = /(?<![\w.$#])(\d+\.\d+|\.\d+|\d+)(?![\w.])/g;
const NUM_OK = new Set([0, 1, 2, 3, 4, 0.5, 10, 16, 60, 100, 180, 255, 360, 1000, 1024, 1048576]);
const NUM_EXEMPT = ["src/services/", "src/core/telemetry.ts", "src/core/probe.ts", "src/core/quality.ts", "src/core/loop.ts",
  "src/core/telegram.ts", "src/core/assets.ts", "src/core/app.ts", "src/ui/pixi/atlas.ts"];
const STRINGS = /(['"])(?:\\.|(?!\1).)*\1/g;

/** The code with every comment blanked (line ends kept), read in order so that a «/*» inside a line comment or a
 * string (e.g. `// wheel/*.ts`) does not open a block comment and hide the lines after it. */
export function stripComments(s: string): string {
  let out = "", i = 0;
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === "/" && d === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "/" && d === "*") {
      const end = s.indexOf("*/", i + 2), stop = end < 0 ? s.length : end + 2;
      out += s.slice(i, stop).replace(/[^\n]/g, "");
      i = stop;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== c && !(c !== "`" && s[j] === "\n")) j += s[j] === "\\" ? 2 : 1;
      out += s.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Every violation as "file:line [rule] text". */
function violations(): string[] {
  const out: string[] = [];
  for (const [p, s] of outside) {
    // a Windows checkout has CRLF line ends: «.» stops at \r, a comment would not be cut off
    const raw = s.replace(/\r\n/g, "\n").split("\n");
    stripComments(raw.join("\n")).split("\n").forEach((code, i) => {
      if (raw[i].includes("not-look:")) return;
      const file = p.replace("../../", "");
      const before = out.length;
      for (const [rule, re] of Object.entries(RULES)) for (const m of code.matchAll(re)) out.push(`${file}:${i + 1} [${rule}] ${m[0]}`);
      if (out.length > before || NUM_EXEMPT.some((x) => file.startsWith(x))) return;
      for (const m of code.replace(STRINGS, '""').matchAll(NUM)) if (!NUM_OK.has(Number(m[1]))) out.push(`${file}:${i + 1} [num] ${m[1]}`);
    });
  }
  return out;
}

describe("design system guard", () => {
  it("found the sources", () => expect(outside.length).toBeGreaterThan(20));
  it("a `/*` inside a line comment or a string hides nothing", () => {
    // the hole of 2026-12-14: `// …wheel/*` opened a fake block comment and hid 385 lines of the room scene
    const code = 'a(); // see wheel/*\nb({ duration: 0.4 });\nconst s = "x/*y";\nc({ delay: 1 });';
    const lines = stripComments(code).split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("duration: 0.4");
    expect(lines[3]).toContain("delay: 1");
  });
  it("no look values outside design/", () => expect(violations()).toEqual([]));
  it("every not-look exception gives a reason", () => {
    const bad = outside.flatMap(([p, s]) => s.split("\n").filter((l) => /not-look:\s*$/.test(l)).map((l) => `${p}: ${l.trim()}`));
    expect(bad).toEqual([]);
  });
});
