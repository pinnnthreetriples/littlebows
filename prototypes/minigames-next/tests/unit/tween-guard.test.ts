// `gsap.killTweensOf` takes one object, never a list: with a list GSAP 3.15 leaves a tween of one of them that has not begun yet, it begins
// after its object is destroyed, throws on every frame, and the whole game stands still. It was found three times in two days
// (the way home from the secret room 2026-12-23, the plate of a message and the rows of the history 2026-12-24).
// Several objects are stopped by `stopTweens` (src/core/tweens.ts). There are no exceptions: the call it replaces does nothing more.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import gsap from "gsap";
import { Container } from "pixi.js";
import { describe, expect, it } from "vitest";
import { stopTweens } from "../../src/core/tweens";

const SRC = join(__dirname, "../../src");

/** what stands in the brackets of the call whose `(` is at `open` */
function argAt(code: string, open: number): string {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")" && --depth === 0) return code.slice(open + 1, i).trim();
  }
  return code.slice(open + 1);
}

/** The calls that give `killTweensOf` a list: one made in place, one a list's method gives, or a name this file declares as a list. */
export function listCalls(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "$1"), out: string[] = [];
  for (const m of code.matchAll(/\bkillTweensOf\s*\(/g)) {
    const arg = argAt(code, m.index + m[0].length - 1), name = /^(?:this\.)?(\w+)$/.exec(arg)?.[1];
    const made = /^\[/.test(arg) || /\.(map|filter|concat|slice|flat|flatMap)\s*\(/.test(arg) || /\.children$/.test(arg);
    const named = !!name && new RegExp(`\\b${name}\\??\\s*(:[^=;,(){}]*\\[\\]|(:[^=;]*)?=\\s*(\\[|[^;\\n]*\\.(map|filter|concat|slice|flat|flatMap)\\())`).test(code);
    if (made || named) out.push(`killTweensOf(${arg.replace(/\s+/g, " ")})`);
  }
  return out;
}

describe("tweens are stopped one object at a time", () => {
  it("no file gives killTweensOf a list", () => {
    const found = (readdirSync(SRC, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts"))
      .flatMap((f) => listCalls(readFileSync(join(SRC, f), "utf8")).map((c) => `${f.replace(/\\/g, "/")}: ${c}`));
    expect(found, "use stopTweens(a, b) of src/core/tweens.ts").toEqual([]);
  });

  it("the check sees a list however it is written", () => {
    for (const bad of [
      "gsap.killTweensOf([a, a.scale]);",
      "g.killTweensOf([\n  a,\n  b,\n]);",
      "gsap.killTweensOf(this.rows.map((r) => r.wrap));",
      "const targets: Container[] = [a, ...b];\ngsap.killTweensOf(targets);",
      "const all = rows.filter(Boolean);\ngsap.killTweensOf(all);",
      "private lit: Sprite[] = [];\nstop() { gsap.killTweensOf(this.lit); }",
      "gsap.killTweensOf(c.children);",
    ]) expect(listCalls(bad), bad).toHaveLength(1);
    for (const good of ["gsap.killTweensOf(c.scale);", "gsap.killTweensOf(S, \"theta\");", "// not killTweensOf([a, b])", "for (const c of all) gsap.killTweensOf(c);"]) expect(listCalls(good), good).toEqual([]);
  });

  it("a tween that has not begun is stopped too, one row of a stagger as well", () => {
    const a = new Container(), b = new Container();
    const tweens = [
      gsap.to(a, { y: 5, duration: 1 }),
      gsap.fromTo(b, { y: 1 }, { y: 5, duration: 1, delay: 1 }),
      gsap.fromTo([a, b], { y: 1 }, { y: 5, duration: 1, stagger: 0.1 }),
    ];
    stopTweens(a, null, b, undefined);
    a.destroy();
    b.destroy();
    expect(tweens.map((t) => t.parent)).toEqual([null, null, null]);
  });
});
