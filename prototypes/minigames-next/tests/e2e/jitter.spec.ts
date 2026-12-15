// Words ride their carrier as one piece: while a tile bobs, a ticket hops or a plate pulses, the letters move by exactly what the
// carrier moves, frame after frame. Pixi's per-letter rounding made them step in whole device pixels (and out of turn with each
// other) while the carrier glided (owner 2026-12-15, the «КОСТИ» and «САПЁР» tiles). Real time (not the fast clock): the frames
// are the thing under test. Each word is looked at on every frame for a few seconds: `drawn` (where its first letter is drawn)
// minus `ideal` (where its carrier puts it) may not change by more than 0.05 px between two frames, while the carrier itself
// moves by fractions of a pixel.
import { test, expect } from "@playwright/test";
import { open } from "./helpers";

test.use({ deviceScaleFactor: 2 });

interface Frame { t: number; words: { text: string; ideal: { x: number; y: number }; drawn: { x: number; y: number } }[]; tiles: Record<string, number> }

/** every frame for `ms` of real time: the probe's words, and the top of each game tile's frame */
async function record(page: import("@playwright/test").Page, ms: number): Promise<Frame[]> {
  return page.evaluate((ms) => new Promise<Frame[]>((resolve) => {
    const probe = (window as unknown as { __probe: { words(): Frame["words"]; stage(): { label?: string; children: unknown[] } } }).__probe;
    type N = { label?: string; children: N[]; getBounds(): { y: number } };
    const find = (c: N, label: string): N | null => (c.label === label ? c : c.children.reduce<N | null>((a, k) => a ?? find(k, label), null));
    const out: Frame[] = [];
    const t0 = performance.now();
    const step = (): void => {
      const tiles: Record<string, number> = {};
      for (const name of ["dice_sq", "mines_sq"]) {
        const fr = find(probe.stage() as unknown as N, name)?.children.find((c) => c.label === "frame");
        if (fr) tiles[name] = fr.getBounds().y;
      }
      out.push({ t: performance.now(), words: probe.words(), tiles });
      if (performance.now() - t0 < ms) requestAnimationFrame(step);
      else resolve(out);
    };
    requestAnimationFrame(step);
  }), ms);
}

/** the series of one word (the n-th of that text in draw order): drawn - ideal, and the carrier's own position, per frame */
function series(frames: Frame[], text: string, n = 0) {
  return frames.map((f) => f.words.filter((w) => w.text === text)[n]).map((w) => (w ? { ex: w.drawn.x - w.ideal.x, ey: w.drawn.y - w.ideal.y, ix: w.ideal.x, iy: w.ideal.y } : null));
}
const worstStep = (s: ({ ex: number; ey: number } | null)[]): number => s.reduce((m, v, i) => (v && s[i - 1] ? Math.max(m, Math.abs(v.ex - s[i - 1]!.ex), Math.abs(v.ey - s[i - 1]!.ey)) : m), 0);

async function check(page: import("@playwright/test").Page, query: string, ms: number, words: [string, number][], movesAtLeast: number) {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, query);
  const frames = await record(page, ms);
  for (const [text, n] of words) {
    const s = series(frames, text, n);
    const seen = s.filter((v) => v !== null);
    expect(seen.length, `${text} is on screen`).toBeGreaterThan(frames.length * 0.8);
    const ys = seen.map((v) => v!.iy);
    // a word that is meant to move: its carrier really moves, and by fractions of a pixel (not in whole device pixels)
    if (movesAtLeast > 0) {
      expect(Math.max(...ys) - Math.min(...ys), `${text}: its carrier moves`).toBeGreaterThan(movesAtLeast);
      expect(ys.some((y) => Math.abs(y * 2 - Math.round(y * 2)) > 0.1), `${text}: its carrier is between device pixels`).toBe(true);
    }
    expect(worstStep(s), `${text}: letters keep step with their carrier`).toBeLessThanOrEqual(0.05);
  }
  expect(errors).toEqual([]);
  return frames;
}

test("the «КОСТИ» and «САПЁР» tiles carry their words and tags smoothly", async ({ page }) => {
  const frames = await check(page, "q=high", 4200, [["КОСТИ", 0], ["САПЁР", 0], ["СКОРО", 0], ["СКОРО", 1]], 0.2);
  // and the words stay put on the tile: (first letter - tile frame top) is constant to 0.05 px
  for (const [text, tile] of [["КОСТИ", "dice_sq"], ["САПЁР", "mines_sq"]] as const) {
    const d = frames.map((f) => (f.words.find((w) => w.text === text)?.drawn.y ?? NaN) - f.tiles[tile]);
    expect(Math.max(...d) - Math.min(...d), `${text} on its tile`).toBeLessThanOrEqual(0.05);
  }
});

test("the «КРУТИТЬ» ticket keeps its word through the hop", async ({ page }) => {
  // the ticket hops once in 3.6 s: a window longer than that
  await check(page, "q=high", 4200, [["КРУТИТЬ", 0]], 0.5);
});

test("the discount plate keeps its words (they stand: no step at all)", async ({ page }) => {
  // the plate's words do not move in the idle loop (its tag and its percent pulse): the check is that nothing steps
  await check(page, "q=high&disc=50", 4200, [["СКИДКА -50%", 0]], 0);
});
