// The frame guard: the rules of docs/CODE-RULES.md «In the frame» and «Drawing», checked on every source file before a PR
// (CI's job `game` runs vitest). A rule that is only a text was broken by nearly every new part of the game and then fixed in
// later PRs (20 of them in four days, 2026-12-18..21); this reads the code instead.
//
// What it looks at: the body of every function that runs each frame — a method or a field named frame / update / step / tick,
// a function given to onFrame(…), to a sheet's tick(…), to gsap.ticker.add(…) — and counts what a frame must not do:
//   alloc     new X(…), an array or object made in place, a template string, map / filter / slice / concat / split / join …
//   closure   a function made inside (forEach((x) => …) makes one every frame)
//   geometry  Graphics clear() and the calls that build a shape
//   tween     gsap.to / from / fromTo / timeline / set
//   bake      a picture, a text or a canvas made (smooth, sharpPic, label, Sticker, Text, createElement, getImageData)
// and, for a whole file: stencil masks (`x.mask =`), filters, a canvas read back without `willReadFrequently`.
//
// The code as it was on 2026-12-21 is in frame-guard.baseline.json: those counts may only go down. New code starts at zero.
// A line that is right as it is (a branch that runs once, not every frame) says why: `// frame-ok: <reason>`.
// A function named `update` that is not called every frame is told the same way, on its first line.
// After fixing old code: UPDATE_FRAME_BASELINE=1 npx vitest run tests/unit/frame-guard.test.ts  (the file only shrinks).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../../src");
const BASE = join(__dirname, "frame-guard.baseline.json");
type Counts = Record<string, number>;
interface Baseline { frames: Record<string, Counts>; files: Record<string, Counts> }

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".ts") && !e.name.endsWith(".d.ts")) out.push(p);
  }
  return out.sort();
}

/** the code without its comments and the insides of its strings (their length kept, so places stay); a line that says
 *  `frame-ok:` is blanked whole */
export function bare(src: string): string {
  const ok = src.split("\n").map((l) => (/\/\/\s*frame-ok:\s*\S/.test(l) ? " ".repeat(l.length) : l)).join("\n");
  let out = "", i = 0;
  const n = ok.length;
  while (i < n) {
    const c = ok[i], d = ok[i + 1];
    if (c === "/" && d === "/") {
      while (i < n && ok[i] !== "\n") (out += " "), i++;
    } else if (c === "/" && d === "*") {
      while (i < n && !(ok[i] === "*" && ok[i + 1] === "/")) (out += ok[i] === "\n" ? "\n" : " "), i++;
      (out += "  "), (i += 2);
    } else if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n && ok[i] !== c && ok[i] !== "\n") {
        if (ok[i] === "\\") (out += " "), i++;
        (out += " "), i++;
      }
      (out += c), i++;
    } else if (c === "`") {
      // a template string stays as one mark: making one is an allocation
      out += "`";
      i++;
      let depth = 0;
      while (i < n && (ok[i] !== "`" || depth > 0)) {
        if (ok[i] === "\\") (out += " "), i++;
        else if (ok[i] === "$" && ok[i + 1] === "{") depth++;
        else if (ok[i] === "}" && depth > 0) depth--;
        (out += ok[i] === "\n" ? "\n" : " "), i++;
      }
      (out += " "), i++;
    } else (out += c), i++;
  }
  return out;
}

const HEADS: RegExp[] = [
  // a method or a field of a class or an object: `frame(…) {`, `private update = (…): void => {`, `tick: (t) => {`
  /(?:^|\n)[ \t]*(?:(?:private|public|protected|override|readonly|static)\s+)*(frame|update|step|tick)\s*(?:[=:]\s*(?:async\s*)?)?\([^()]*\)\s*(?::\s*[\w<>[\]| ]+?)?\s*(?:=>)?\s*\{/g,
  // `x.tick = (t) => {`
  /\.(tick)\s*=\s*\([^()]*\)\s*(?::\s*\w+)?\s*=>\s*\{/g,
  // a function given to the loop: onFrame((dt, now) => {…}), s.tick((t) => {…}), gsap.ticker.add(() => {…})
  /\b(onFrame|tick|ticker\.add)\(\s*(?:async\s*)?(?:function\s*)?\([^()]*\)\s*(?::\s*\w+)?\s*(?:=>)?\s*\{/g,
];

/** the body that starts at the `{` before `from`, without the braces */
function bodyAt(code: string, open: number): string {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}" && --depth === 0) return code.slice(open + 1, i);
  }
  return code.slice(open + 1);
}

const KINDS: Record<string, RegExp> = {
  alloc: /\bnew\s+(?!(?:Sticker|Text|BitmapText|Label|CanvasSource|Graphics)\b)[A-Z]\w*|\[\s*\.\.\.|\{\s*\.\.\.|(?:=|return|\(|,)\s*\[(?!\s*\])[^\]]*[,\]]|`|\.(?:map|filter|slice|concat|split|join|flatMap|flat|entries|keys|values)\(|\bObject\.(?:keys|values|entries|assign)\(|\bArray\.from\(/g,
  closure: /=>|\bfunction\b/g,
  geometry: /\.clear\(\)|\.(?:rect|roundRect|circle|ellipse|poly|moveTo|lineTo|arc|arcTo|bezierCurveTo|quadraticCurveTo|fill|stroke)\(/g,
  tween: /\bgsap\.(?:to|from|fromTo|timeline|set|delayedCall)\(/g,
  // `smooth(` with an art name is the baker (ui/pixi/smooth.ts); with numbers it is the easing step (fx/curves.ts)
  bake: /\bsmooth\(\s*"|\b(?:sharpPic|pic|label|atlasPiece)\(|\bnew\s+(?:Sticker|Text|BitmapText|Label|CanvasSource|Graphics)\b|createElement\(|getImageData\(|\.generateTexture\(/g,
};
const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

/** every frame function of a file: its name with its number in the file, and what its body does that a frame must not */
export function framesOf(src: string): { name: string; counts: Counts }[] {
  const code = bare(src), seen = new Map<number, string>();
  for (const re of HEADS) for (const m of code.matchAll(re)) seen.set(m.index + m[0].length - 1, m[1]);
  const names = new Map<string, number>();
  return [...seen].sort((a, b) => a[0] - b[0]).map(([open, name]) => {
    const n = (names.get(name) ?? 0) + 1;
    names.set(name, n);
    const body = bodyAt(code, open), counts: Counts = {};
    for (const [kind, re] of Object.entries(KINDS)) {
      const c = count(body, re);
      if (c) counts[kind] = c;
    }
    return { name: `${name}#${n}`, counts };
  });
}

/** what a whole file does that costs every frame it is on the screen */
export function fileCounts(src: string): Counts {
  const code = bare(src), out: Counts = {};
  const mask = count(code, /\.mask\s*=(?!=)(?!\s*(?:null|undefined)\b)/g), filters = count(code, /\.filters\s*=(?!=)(?!\s*(?:null\b|\[\s*\]))|\bnew\s+\w*BlurFilter\b/g);
  // a canvas whose pixels are read back must be made for it: on the graphics card the read waits for the card (2–7 s once)
  const readback = /getImageData\(/.test(code) ? count(code, /getContext\(\s*"2d"\s*\)/g) : 0;
  if (mask) out.mask = mask;
  if (filters) out.filters = filters;
  if (readback) out.readback = readback;
  return out;
}

function scan(): Baseline {
  const now: Baseline = { frames: {}, files: {} };
  for (const f of walk(SRC)) {
    const rel = relative(SRC, f).replace(/\\/g, "/"), src = readFileSync(f, "utf8");
    for (const fn of framesOf(src)) if (Object.keys(fn.counts).length) now.frames[`${rel}:${fn.name}`] = fn.counts;
    const fc = fileCounts(src);
    if (Object.keys(fc).length) now.files[rel] = fc;
  }
  return now;
}

const WHY: Record<string, string> = {
  alloc: "makes an object, an array or a string every frame: keep one and write into it",
  closure: "makes a function every frame (forEach / map with an arrow): use a plain `for`",
  geometry: "builds a shape every frame (clear + redraw re-triangulates on the CPU): build once, move it; or a Mesh with a fixed buffer",
  tween: "starts a tween every frame: start it once, or use gsap.quickTo / plain approach code",
  bake: "makes a picture, a text or a canvas in a frame: make it ahead (core/ahead.ts) and keep it",
  mask: "a stencil mask (`x.mask =`): breaks the batch and is the most fragile path on iPhone; cut the geometry or bake the shape",
  filters: "a filter: a full pass of the picture every frame; glow is an additive sprite",
  readback: 'getContext("2d") in a file that reads pixels back: pass { willReadFrequently: true }',
};

describe("frame guard", () => {
  const now = scan();
  if (process.env.UPDATE_FRAME_BASELINE) writeFileSync(BASE, JSON.stringify(now, null, 1) + "\n");
  const base = JSON.parse(readFileSync(BASE, "utf8")) as Baseline;
  const over = (have: Record<string, Counts>, allowed: Record<string, Counts>): string[] => {
    const out: string[] = [];
    for (const [key, counts] of Object.entries(have))
      for (const [kind, n] of Object.entries(counts)) {
        const was = allowed[key]?.[kind] ?? 0;
        if (n > was) out.push(`src/${key}  ${kind}: ${n} (allowed ${was}) — ${WHY[kind]}`);
      }
    return out;
  };
  const stale = (have: Record<string, Counts>, allowed: Record<string, Counts>): string[] => {
    const out: string[] = [];
    for (const [key, counts] of Object.entries(allowed))
      for (const [kind, was] of Object.entries(counts)) {
        const n = have[key]?.[kind] ?? 0;
        if (n < was) out.push(`${key} ${kind}: ${was} → ${n}`);
      }
    return out;
  };

  it("nothing is made in a frame (docs/CODE-RULES.md «In the frame»)", () => {
    expect(over(now.frames, base.frames), "a frame function does more of what a frame must not do; fix it, or say why the line is right: // frame-ok: <reason>").toEqual([]);
  });
  it("no new masks, filters or slow canvas reads (docs/CODE-RULES.md «Drawing»)", () => {
    expect(over(now.files, base.files)).toEqual([]);
  });
  it("the baseline only shrinks: fixed code is taken out of it", () => {
    expect([...stale(now.frames, base.frames), ...stale(now.files, base.files)], "old code got better: run UPDATE_FRAME_BASELINE=1 npx vitest run tests/unit/frame-guard.test.ts and commit the smaller file").toEqual([]);
  });

  it("the guard itself sees what it is for", () => {
    const bad = `class X {
      private frame = (dt: number): void => {
        const p = new Point(1, 2);
        this.items.forEach((i) => i.step(dt));
        this.g.clear().rect(0, 0, 1, 1).fill(0);
        gsap.to(this, { x: 1 });
        const t = label("a", "text");
        const e = smooth(0, 1, dt);
        const once = [...a, ...b]; // frame-ok: runs once
      };
      update(t: number): void {
        for (let i = 0; i < this.n; i++) this.parts[i].rotation = t;
      }
    }
    onFrame((dt) => { const s = \`\${dt}\`; });
    x.mask = g; y.mask = null;`;
    const fns = framesOf(bad);
    expect(fns.map((f) => f.name)).toEqual(["frame#1", "update#1", "onFrame#1"]);
    expect(fns[0].counts).toEqual({ alloc: 1, closure: 1, geometry: 3, tween: 1, bake: 1 });
    expect(fns[1].counts).toEqual({});
    expect(fns[2].counts).toEqual({ alloc: 1 });
    expect(fileCounts(bad)).toEqual({ mask: 1 });
  });
});
