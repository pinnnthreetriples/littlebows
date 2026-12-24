// Every screen (screens.ts) in every kind of window: phones upright and on their side (two of them with a notch), a foldable, a tablet,
// a computer. In each the words can be read and stand whole in the safe zone, and what is tapped is big enough for a finger,
// in the safe zone, and not in the way of anything else.
// SHOTS_OUT=<folder> also saves a picture of each, <screen>/<window>.png, and a line of its words, zones and faults in report.jsonl;
// SHOTS_ONLY=1 keeps the faults from failing the test (pictures of a build that is not to be judged).
// The pairs of a screen and a window that are known to be wrong are listed in any-screen.known.ts, and that list only shrinks.
// One group or screen: `-g "home "`, `-g " trio "`; one window: `-g 844x390$`.
import { appendFileSync, mkdirSync } from "node:fs";
import { test as realTime, type Page } from "@playwright/test";
import { expect, less, test as fastTime } from "./fast";
import { clashes, texts, type Box, type TextReport } from "./helpers";
import { KNOWN } from "./any-screen.known";
import { SCREENS } from "./screens";
import { WINDOWS as SIZES } from "../windows";
import { legible, touch } from "../../src/design/tokens";

interface Insets { top: number; right: number; bottom: number; left: number }
/** `__probe.taps()` (src/core/probePage.ts) */
interface TapReport extends Box { label: string; layer: number; drawn: Box; order: number; last: number; within: number; scrolled: boolean; middle: number | null }
interface Look { texts: TextReport[]; taps: TapReport[] }

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const WINDOWS: { id: string; w: number; h: number; safe: Insets }[] = [
  ...SIZES.map(([w, h]) => ({ id: `${w}x${h}`, w, h, safe: NONE })),
  { id: "844x390-notch-left", w: 844, h: 390, safe: { ...NONE, left: 47, bottom: 21 } },
  { id: "844x390-notch-right", w: 844, h: 390, safe: { ...NONE, right: 47, bottom: 21 } },
];
const OUT = process.env.SHOTS_OUT;
const ONLY = !!process.env.SHOTS_ONLY;
/** the edges are compared to this many px: what is seen of a word has its outline, a zone is measured to a part of a pixel */
const EPS = 2;
/** a button this much smaller than the zone under it (the tab over the edge of the wheel) takes no more of it than its own place */
const SMALL = 1 / 8;

/** The words and the zones of a page without the canvas (the loading screen, «no connection»), in the same terms. */
const domLook = (page: Page): Promise<Look> => page.evaluate(() => {
  const texts: TextReport[] = [], taps: TapReport[] = [];
  const box = (r: DOMRect) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  [...document.querySelectorAll<HTMLElement>("body *")].forEach((el, order, all) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const b = box(el.getBoundingClientRect()), css = getComputedStyle(el);
    if (el.matches("button, a, input")) {
      const hit = document.elementFromPoint(b.x + b.w / 2, b.y + b.h / 2);
      taps.push({ label: el.textContent!, layer: 0, ...b, drawn: b, order, last: order + el.querySelectorAll("*").length, within: -1, scrolled: false, middle: hit ? all.indexOf(hit as HTMLElement) : null });
    }
    for (const n of el.childNodes) {
      if (n.nodeType !== Node.TEXT_NODE || !n.textContent!.trim() || /^(SCRIPT|STYLE)$/.test(el.tagName)) continue;
      const range = document.createRange();
      range.selectNode(n);
      const t = box(range.getBoundingClientRect());
      texts.push({ text: n.textContent!, ...t, squeeze: 1, px: parseFloat(css.fontSize), off: false, over: 0, box: t, layer: 0, order, scrolled: false, seen: t });
    }
  });
  return { texts, taps };
});
const canvasLook = async (page: Page): Promise<Look> => ({
  texts: await texts(page),
  taps: await page.evaluate(() => (window as unknown as { __probe: { taps?(): TapReport[] } }).__probe.taps?.() ?? []),
});

const overlap = (a: Box, b: Box) => ({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });
const lies = (a: Box, b: Box) => ((o) => o.w > 2 && o.h > 2)(overlap(a, b));
const within = (a: Box, b: Box) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
const common = (a: Box, b: Box): Box => ({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), ...overlap(a, b) });
/** the box round the two */
const both = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const size = (b: { w: number; h: number }) => `${b.w.toFixed(0)}×${b.h.toFixed(0)}`;

/** A clock's digits stand in cells of their own: read as one word, and without its time (the next look has another). */
function clocks(list: TextReport[]): TextReport[] {
  const out: TextReport[] = [];
  for (let i = 0, n = 1; i < list.length; i += n) {
    const row = list.slice(i), end = row.findIndex((t) => !/^[\d:]$/.test(t.text) || t.layer !== row[0].layer || Math.abs(t.box.y - row[0].box.y) > 1);
    const cells = row.slice(0, end < 0 ? row.length : end), text = cells.map((t) => t.text).join("");
    n = text.includes(":") ? cells.length : 1;
    out.push(n === 1 ? row[0] : cells.reduce((a, t) => ({ ...a, order: t.order, off: a.off || t.off, box: both(a.box, t.box), seen: both(a.seen, t.seen) }), { ...row[0], text: text.replace(/\d/g, "0") }));
  }
  return out;
}

/** What is wrong with a screen. A fault's `key` names it without its numbers, to know it again in the next look. */
function faults({ texts, taps }: Look, w: number, h: number, safe: Insets): { key: string; what: string }[] {
  const out: { key: string; what: string }[] = [];
  const bad = (key: string, more = "") => out.push({ key, what: `${key}${more}` });
  const zone: Box = { x: safe.left, y: safe.top, w: w - safe.left - safe.right, h: h - safe.top - safe.bottom }, all: Box = { x: 0, y: 0, w, h };
  /** px `b` sticks out of the safe zone: of a page that scrolls, only past its sides */
  const out4 = (b: Box, scrolled: boolean) => Math.max(zone.x - b.x, b.x + b.w - zone.x - zone.w, ...(scrolled ? [] : [zone.y - b.y, b.y + b.h - zone.y - zone.h]));

  // Only what the player has in front of them is judged: the top layer of the stage, and in it what is drawn after the last
  // part that covers the whole window (the dimming under a win, a sheet, the tutorial: it takes the taps of all below).
  const top = Math.max(0, ...texts.map((t) => t.layer), ...taps.map((t) => t.layer));
  const cover = Math.max(-1, ...taps.filter((t) => t.layer === top && within(all, t.drawn) && within(all, t)).map((t) => t.order));
  const front = <T extends { layer: number; order: number }>(list: T[]) => list.filter((t) => t.layer === top && t.order >= cover);
  const words = clocks(front(texts));
  // Not every part that takes a finger is a button: one as large as the window catches a drag or a tap «anywhere», a sheet's plate
  // with the buttons on it keeps the taps off what is under it, and of a pile (the deck's cards) only the one on top is taken.
  const takes = front(taps).filter((t) => !within(all, t));
  const parts = takes.filter((t) => !takes.some((o) => o.order === t.middle && o.label === t.label && o !== t));
  const zones = parts.filter((t) => !parts.some((o) => o.within === t.order));

  for (const t of words) {
    const name = `«${t.text.replace(/\s+/g, " ").trim()}»`, past = out4(t.seen, t.scrolled);
    if (t.off) bad(`${name} off the screen`);
    else if (past > EPS) bad(`${name} out of the safe zone`, ` by ${past.toFixed(0)} px`);
    if (t.px < legible.px) bad(`${name} under ${legible.px} px`, `: ${t.px}`);
    if (t.squeeze < legible.squeeze) bad(`${name} squeezed`, `: ×${t.squeeze}`);
    if (t.over > 0.5) bad(`${name} longer than its place`, ` by ${t.over} px`);
    // under a part that is drawn later and is not its own button: more than the word's outline, and than the empty corner of a bent title's box
    for (const z of parts) {
      const o = overlap(t.seen, common(z, z.drawn));
      if (z.order > t.order && Math.min(o.w, o.h) > t.px / 4 && o.w * o.h > (t.seen.w * t.seen.h) / 10) bad(`${name} covered by ${z.label}`, ` (${size(o)} px)`);
    }
  }
  // (a word on itself is its other look: a chosen button's)
  for (const c of clashes(words)) if (!/^«(.*)» on «\1»/.test(c)) bad(c.replace(/ by [^«»]*$/, ""), c.match(/ by [^«»]*$/)![0]);

  /** `b` is a part of `a` on the stage, or a smaller button that stands whole on it (the «+» of a counter) */
  const holds = (a: TapReport, b: TapReport) => (b.order >= a.order && b.order <= a.last) || (b.order > a.order && (within(b, a) || b.w * b.h < a.w * a.h * SMALL));
  zones.forEach((z, i) => {
    // what is seen of a button stands in the safe zone whole, an unseen edge of its zone may lie past it
    const look = common(z, z.drawn), past = Math.min(look.w, look.h) > 0 ? out4(look, z.scrolled) : 0, inside = common(z, z.scrolled ? { ...zone, y: z.y, h: z.h } : zone);
    if (past > EPS) bad(`${z.label} out of the safe zone`, ` by ${past.toFixed(0)} px`);
    else if (Math.min(inside.w, inside.h) < touch.min - 0.5) bad(`${z.label}: zone under ${touch.min} px`, `: ${size(inside)}`);
    for (const o of zones.slice(i + 1)) if (lies(z, o) && !holds(z, o) && !holds(o, z)) bad(`${z.label} and ${o.label}: zones overlap`, ` by ${size(overlap(z, o))} px`);
    // what a tap on the middle reaches, when it is another button
    const got = z.middle === null || (z.middle >= z.order && z.middle <= z.last) ? undefined : zones.find((o) => o.order === z.middle);
    if (got && !holds(z, got)) bad(`${z.label}: its middle is taken by ${got.label}`);
  });
  return out;
}

for (const screen of SCREENS)
  for (const { id, w, h, safe } of WINDOWS) {
    const run = screen.moment ? realTime : fastTime;
    run(`${screen.group} ${screen.id} ${id}`, async ({ page, context }) => {
      await page.setViewportSize({ width: w, height: h });
      if (screen.moment) await less(context);
      // software drawing is slower than GSAP allows for a frame, and it would slow its clock down: a wait would end before the
      // animation it waits for
      await page.addInitScript(() => {
        (window as unknown as { __gsapHook: unknown }).__gsapHook = (g: { ticker: { lagSmoothing(ms: number): void } }) => {
          g.ticker.lagSmoothing(0);
          g.ticker.lagSmoothing = () => {};
        };
      });
      if (safe !== NONE) await (await context.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: safe });

      const errors = await screen.reach(page);
      const look = () => (screen.dom ? domLook(page) : canvasLook(page));
      const seen = await look();
      if (OUT) {
        mkdirSync(`${OUT}/${screen.id}`, { recursive: true });
        await page.screenshot({ path: `${OUT}/${screen.id}/${id}.png` });
      }
      // a word or a button that pops in is small, or passes over another, for a moment: a fault is there in every look
      // (a build older than this check, without `seen` and `taps` in its __probe, is only photographed)
      let stay = seen.texts.every((t) => t.seen) ? faults(seen, w, h, safe) : [];
      for (let i = 0; i < 5 && stay.length && !screen.moment; i++) {
        await page.waitForTimeout(700);
        const now = faults(await look(), w, h, safe);
        stay = now.filter((f) => stay.some((s) => s.key === f.key));
      }
      const what = [...errors.map((e) => `error: ${e}`), ...stay.map((f) => f.what)];
      if (OUT) appendFileSync(`${OUT}/report.jsonl`, `${JSON.stringify({ screen: screen.id, group: screen.group, size: id, safe, faults: what, ...seen })}\n`);
      if (ONLY) return;
      // (a page's own error is never a known fault)
      expect(errors).toEqual([]);
      run.fail(!!KNOWN[screen.id]?.split(" ").includes(id), "any-screen.known.ts");
      expect(what).toEqual([]);
    });
  }
