// Proves a refactor changed nothing on screen. Along fixed paths it records, with a seeded Math.random:
//   - every animation the build creates: method, target, duration, delay, ease, stagger, repeat, timeline position,
//     and the values it animates to;
//   - at fixed moments, every visible object: its path in the scene tree, place, scale, rotation, alpha, text.
// Record two builds, then compare: tools/same-look.py old.json new.json [old2.json] (a second run of the old build
// tells real changes from timing noise). Off unless SAME_LOOK_OUT names the output file:
//   SAME_LOOK_OUT=old.json PW_BASE=http://127.0.0.1:5182/ npx playwright test same-look
import { test, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";

const OUT = process.env.SAME_LOOK_OUT ?? "";
test.skip(!OUT, "set SAME_LOOK_OUT to record");

function recorder(): void {
  let seed = 12345;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const w = window as unknown as Record<string, unknown>;
  const tweens: string[] = [];
  const seen = new Set<string>();
  w.__tweens = tweens;
  const num = (v: number) => Math.round(v * 1000) / 1000;
  const val = (v: unknown, d = 0): unknown => {
    if (typeof v === "number") return num(v);
    if (typeof v === "function") return "fn";
    if (v === null || typeof v !== "object") return v;
    if (d > 2) return "…";
    if (Array.isArray(v)) return v.map((x) => val(x, d + 1));
    if ("children" in v || "texture" in v) return name(v);
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) if (!/^on[A-Z]/.test(k)) o[k] = val((v as Record<string, unknown>)[k], d + 1);
    return o;
  };
  const name = (t: unknown): string => {
    if (Array.isArray(t)) return `[${t.map(name).join(",")}]`;
    const o = t as { label?: string; constructor?: { name?: string } } | null;
    return o?.label || o?.constructor?.name || typeof t;
  };
  const rec = (kind: string, target: unknown, vars: unknown, pos?: unknown) => {
    const s = JSON.stringify([kind, name(target), val(vars), val(pos)]);
    if (!seen.has(s)) { seen.add(s); tweens.push(s); }
  };
  const patch = (g: Record<string, unknown> & { core: { Timeline: { prototype: Record<string, unknown> } } }) => {
    const wrap = (obj: Record<string, unknown>, m: string, how: (a: unknown[]) => void) => {
      const f = obj[m] as (...a: unknown[]) => unknown;
      obj[m] = function (this: unknown, ...a: unknown[]) { how(a); return f.apply(this, a); };
    };
    wrap(g, "to", (a) => rec("to", a[0], a[1]));
    wrap(g, "from", (a) => rec("from", a[0], a[1]));
    wrap(g, "fromTo", (a) => rec("fromTo", a[0], [a[1], a[2]]));
    wrap(g, "set", (a) => rec("set", a[0], a[1]));
    wrap(g, "delayedCall", (a) => rec("delayedCall", null, a[0]));
    wrap(g, "timeline", (a) => rec("timeline", null, a[0]));
    const tl = g.core.Timeline.prototype;
    wrap(tl, "to", (a) => rec("tl.to", a[0], a[1], a[2]));
    wrap(tl, "from", (a) => rec("tl.from", a[0], a[1], a[2]));
    wrap(tl, "fromTo", (a) => rec("tl.fromTo", a[0], [a[1], a[2]], a[3]));
    wrap(tl, "set", (a) => rec("tl.set", a[0], a[1], a[2]));
    wrap(tl, "call", (a) => rec("tl.call", null, null, a[2]));
    wrap(tl, "add", (a) => rec("tl.add", typeof a[0] === "string" ? a[0] : null, null, a[1]));
    wrap(tl, "addLabel", (a) => rec("tl.label", a[0], null, a[1]));
  };
  w.__gsapHook = patch; // called by src/core/probe.ts as it loads
}

interface Node { label?: string; constructor: { name: string }; children: Node[]; visible: boolean; x: number; y: number; rotation: number; alpha: number; scale: { x: number; y: number }; text?: string }
const tree = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const r = (v: number) => Math.round(v * 10) / 10;
  const walk = (n: Node, path: string, i: number) => {
    if (!n.visible) return;
    const p = `${path}/${n.label || n.constructor.name}#${i}`;
    out.push(`${p} x${r(n.x)} y${r(n.y)} s${r(n.scale.x * 100)},${r(n.scale.y * 100)} r${r(n.rotation * 57.3)} a${r(n.alpha * 100)}${n.text !== undefined ? ` "${n.text}"` : ""}`);
    n.children.forEach((c, k) => walk(c, p, k));
  };
  walk((window as unknown as { __probe: { stage(): Node } }).__probe.stage(), "", 0);
  return out;
});

const tap = (page: Page, x: number, y: number) => page.mouse.click(x, y);
const result: Record<string, { tweens: string[]; frames: Record<string, string[]> }> = {};

async function run(page: Page, name: string, query: string, steps: (snap: (m: string) => Promise<void>) => Promise<void>) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(recorder);
  await page.goto(`index.html?demo&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
  // the home's parts come in once the loading screen is off the page
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
  const frames: Record<string, string[]> = {};
  await steps(async (m) => { frames[m] = await tree(page); });
  result[name] = { tweens: await page.evaluate(() => (window as unknown as { __tweens: string[] }).__tweens), frames };
}

test("home, game, turbo, win", async ({ page }) => {
  await run(page, "wheel", "q=high&keys=2&to=2", async (snap) => {
    await page.waitForTimeout(4000);
    await snap("home");
    await tap(page, 195, 376);
    await page.waitForTimeout(2500);
    await snap("game");
    await tap(page, 195, 393);
    await page.waitForTimeout(1700);
    for (let i = 0; i < 22; i++) { await tap(page, 195, 700); await page.waitForTimeout(60); }
    await page.waitForTimeout(19000);
    await snap("win");
  });
});

test("chest and deck", async ({ page }) => {
  await run(page, "chest", "q=high&show=0", async (snap) => {
    await page.waitForTimeout(6000);
    await snap("win-video");
    await tap(page, 195, 720); // «ОТКРЫТЬ СУНДУК»: every win window keeps its button at stage 648 (+72 at 844)
    await page.waitForTimeout(12000);
    await snap("deck");
  });
});

test("door, room", async ({ page }) => {
  await run(page, "room", "q=high&keys=2&to=1", async (snap) => {
    await page.waitForTimeout(3000);
    await page.evaluate(() => (window as unknown as { __probe: { hook(n: string, a: number): void } }).__probe.hook("homeSlideTo", 1));
    await page.waitForTimeout(1500);
    await tap(page, 195, 352);
    await page.waitForTimeout(9000);
    await snap("room");
    await tap(page, 195, 640);
    await page.waitForTimeout(14000);
    await snap("room-win");
  });
});

test.afterAll(() => writeFileSync(OUT, JSON.stringify(result, null, 1)));
