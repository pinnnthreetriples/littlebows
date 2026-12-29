// The way into the secret room and back (fx/portal.ts), as the player takes it: swipe to the door and tap it: the key opens it,
// the tunnel carries the player to the room; back, the tunnel carries them home. Five round trips: no errors, each
// scene arrives, and the memory comes back to where it was (the portal's pictures leave the GPU after every trip).
import { test, expect, type Page } from "@playwright/test";
import { less } from "./fast";
import { cardUp, nightSpot, open, probe, rested, SIZES, texts } from "./helpers";
import { grid } from "../../src/design/tokens";

// The real clock, as in dims.spec.ts: every frame of a trip is looked at, and on the fast one a frame steps over twice as much of it.
test.beforeEach(({ context }) => less(context));

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }
type Win = { __tele: { snapshot(): { scene: string; textureMiB: number } }; __probe: { stage(): unknown; busy(): boolean }; __gaps: number[] };

const scene = (page: Page) => page.evaluate(() => (window as unknown as Win).__tele.snapshot().scene);
const busy = (page: Page) => page.evaluate(() => (window as unknown as Win).__probe.busy());
const textureMiB = (page: Page) => page.evaluate(() => (window as unknown as Win).__tele.snapshot().textureMiB);
/** a container of the stage by its label, if it is there and shown: its middle on the screen */
const find = (page: Page, label: string) =>
  page.evaluate((l) => {
    type C = { label?: string; visible: boolean; children?: C[]; getBounds(): { x: number; y: number; width: number; height: number } };
    const f = (c: C): C | undefined => (c.label === l && c.visible ? c : (c.children ?? []).map(f).find(Boolean));
    const d = f((window as unknown as Win).__probe.stage() as C);
    if (!d) return null;
    const r = d.getBounds();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, label);
/** waits until the trip is over: the navigation is done (the scene is named as the trip starts), the scene is `id`
 * and the portal's layer is gone */
async function arrived(page: Page, id: string): Promise<void> {
  await expect.poll(() => scene(page), { timeout: 20_000 }).toBe(id);
  await expect.poll(() => busy(page), { timeout: 20_000 }).toBe(false);
  await expect.poll(() => find(page, "portal"), { timeout: 20_000 }).toBeNull();
  // nothing of the trip is left on the stage: no tunnel, no door, no probe of its frame
  expect(await find(page, "tunnel")).toBeNull();
  expect(await find(page, "portalDoor")).toBeNull();
  expect(await hookOf(page, "portalFrame")).toBeFalsy();
}
const hookOf = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name);

test("door → room → back, five times", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // every frame's length, to report the longest ones of the trips
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    w.__gaps = [];
    let last = 0;
    const tick = (t: number) => {
      if (last) w.__gaps.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const errors = await open(page, "q=low&keys=99");
  // the portal's pictures are fetched a moment after the door shows
  await page.waitForTimeout(3000);
  // the resting home makes its windows ahead: they are not the trips'
  await rested(page);
  const gc = async () => {
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => (globalThis as unknown as { gc?: () => void }).gc?.());
      await page.waitForTimeout(800);
    }
  };
  const trip = async () => {
    const door = await nightSpot(page);
    expect(door).not.toBeNull();
    await page.mouse.click(door!.x, door!.y);
    await arrived(page, "room");
    await page.waitForTimeout(500);
    await probe(page, "back");
    await arrived(page, "home");
    await page.waitForTimeout(500);
  };
  const homeBefore = await textureMiB(page);
  // two trips first: the room is built once, and the page's heap takes one step up early on (a plain room ⇄ home
  // switch does the same); both are expected
  await trip();
  await trip();
  await gc();
  const before = { mem: await probe<Mem>(page, "mem"), tex: await textureMiB(page) };
  await page.evaluate(() => ((window as unknown as Win).__gaps = []));
  for (let i = 0; i < 5; i++) await trip();
  await gc();
  const after = { mem: await probe<Mem>(page, "mem"), tex: await textureMiB(page) };
  const gaps = await page.evaluate(() => (window as unknown as Win).__gaps.slice().sort((a, b) => b - a));
  console.log(`portal: home ${homeBefore} MiB at start; before`, JSON.stringify(before), "after", JSON.stringify(after));
  console.log(`portal: frames ${gaps.length}, longest ${gaps.slice(0, 5).map((g) => g.toFixed(1)).join(" ")} ms, over 20 ms: ${gaps.filter((g) => g > 20).length}`);
  expect(errors).toEqual([]);
  // the portal's pictures leave the GPU after every trip: five more trips add nothing (the first one builds the room,
  // whose pictures stay, as on any way into it)
  expect(after.tex).toBeLessThanOrEqual(before.tex + 0.01);
  expect(after.mem.sprites).toBeLessThanOrEqual(before.mem.sprites + 20);
  expect(after.mem.atlas.pages).toBeLessThanOrEqual(before.mem.atlas.pages);
  if (before.mem.heapMiB > 0) expect(after.mem.heapMiB).toBeLessThan(before.mem.heapMiB * 1.15 + 2);
});

test("a tap on the door while the way back still plays is ignored", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=99");
  await page.waitForTimeout(3000);
  const door = await nightSpot(page);
  expect(door).not.toBeNull();
  await page.mouse.click(door!.x, door!.y);
  await arrived(page, "room");
  await probe(page, "back");
  // the home is named at once, the tunnel still plays: the player taps where the door is (a trip started now would
  // wait for a room the busy navigation refuses)
  await expect.poll(() => scene(page)).toBe("home");
  expect(await busy(page)).toBe(true);
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(door!.x, door!.y);
    await page.waitForTimeout(150);
  }
  await arrived(page, "home");
  // nothing was started: no trip is left on the screen, and the next tap takes the player in as usual
  await page.waitForTimeout(4000);
  expect(await find(page, "portal")).toBeNull();
  expect(await scene(page)).toBe("home");
  const again = await nightSpot(page);
  await page.mouse.click(again!.x, again!.y);
  await arrived(page, "room");
  expect(errors).toEqual([]);
});

// ---- the door's frame stays whole on the screen until the dive (the owner's note 8: it ran past the edges on a 402 × 874
// phone) ----
for (const [w, h] of [...SIZES, [402, 780]] as [number, number][])
  test(`${w}×${h}: the door's frame is whole inside the grid margin until the dive`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&keys=3&secret");
    await page.waitForTimeout(3000);
    // every frame of the trip until the dive: the frame's rectangle on the screen
    await page.evaluate(() => {
      const hook = (window as unknown as { __probe: { hook(n: string): { x: number; y: number; w: number; h: number; diving: boolean } | undefined } }).__probe.hook;
      const w = window as unknown as { __frames: { x: number; y: number; w: number; h: number }[]; __seen: boolean };
      w.__frames = [];
      const tick = () => {
        const r = hook("portalFrame");
        if (r) {
          w.__seen = true;
          if (!r.diving) w.__frames.push(r);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const door = await nightSpot(page);
    expect(door).not.toBeNull();
    await page.mouse.click(door!.x, door!.y);
    await arrived(page, "room");
    const frames = await page.evaluate(() => (window as unknown as { __frames: { x: number; y: number; w: number; h: number }[] }).__frames);
    expect(frames.length).toBeGreaterThan(5);
    const m = w < grid.narrowBelow ? grid.marginNarrow : grid.margin;
    // on its way from the home's small place (the tap's rebound may touch the edge there) it is on the screen; once it has come to its size it is inside the margin
    // (a low window's home has the door nearly as large as the scene: the scene itself begins where the door, let go by the tap, is the smallest)
    const least = Math.min(...frames.map((r) => r.w)), staged = frames.slice(frames.findIndex((r) => r.w === least));
    const widest = Math.max(...staged.map((r) => r.w));
    // a third of a phone's width; in a landscape window the door is as tall as the window lets it be, so half its height
    expect(widest).toBeGreaterThan(Math.min(w / 3, h / 2));
    for (const r of frames) {
      expect(r.x).toBeGreaterThanOrEqual(-2);
      expect(r.x + r.w).toBeLessThanOrEqual(w + 2);
      expect(r.y).toBeGreaterThanOrEqual(-2);
      expect(r.y + r.h).toBeLessThanOrEqual(h + 2);
    }
    const settled = staged.filter((r) => r.w > widest * 0.97);
    expect(settled.length).toBeGreaterThan(3);
    for (const r of settled) {
      expect(r.x).toBeGreaterThanOrEqual(m - 0.5);
      expect(r.y).toBeGreaterThanOrEqual(m - 0.5);
      expect(r.x + r.w).toBeLessThanOrEqual(w - m + 0.5);
      expect(r.y + r.h).toBeLessThanOrEqual(h - m + 0.5);
    }
    expect(errors).toEqual([]);
  });

test("the key counter does not drop when the door opens: the key is spent in the room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=3&secret");
  await page.waitForTimeout(3000);
  // the number on the door's key tag (`keyTag` is the tag's rectangle)
  const counter = () =>
    page.evaluate(() => {
      const w = window as unknown as { __probe: { hook(n: string): { keyTag: { x: number; y: number; w: number; h: number } } | undefined; texts(): { text: string; x: number; y: number; w: number; h: number }[] } };
      const r = w.__probe.hook("homeRects")?.keyTag;
      if (!r) return null;
      // the number's middle is inside the tag (its line box is taller than the capsule)
      const mid = (t: { x: number; y: number; w: number; h: number }) => ({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
      return w.__probe.texts().filter((t) => /^\d+$/.test(t.text) && mid(t).x >= r.x && mid(t).x <= r.x + r.w && mid(t).y >= r.y && mid(t).y <= r.y + r.h).map((t) => t.text);
    });
  await nightSpot(page);
  expect(await counter()).toEqual(["3"]);
  const door = await nightSpot(page);
  await page.mouse.click(door!.x, door!.y);
  await arrived(page, "room");
  // the room's own counter says the same three
  const inRoom = (await texts(page)).map((t) => t.text);
  expect(inRoom).toContain("3");
  expect(inRoom).not.toContain("2");
  await probe(page, "back");
  await arrived(page, "home");
  await expect.poll(counter, { timeout: 10_000 }).toEqual(["3"]);
  expect(errors).toEqual([]);
});

// ---- the way in without a door: the deck's «В КОМНАТУ» (the owner's note 7) ----
test("the summary's «В КОМНАТУ» leads in on the blue alone: no door, no leaves, and nothing is left behind", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=0&show=4&secret&cards=2");
  const has = (re: string) => page.evaluate((re) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => new RegExp(re, "i").test(t.text.replace(/\s+/g, " "))), re);
  await expect.poll(() => has("^Открыть сундук$"), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const open1 = (await texts(page)).find((t) => t.text === "Открыть сундук")!;
  await page.mouse.click(open1.x + open1.w / 2, open1.y + open1.h / 2);
  await expect.poll(() => has("^1 / \\d+$"), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
  for (let i = 0; i < 2; i++) {
    await cardUp(page);
    await page.mouse.move(195, 425);
    await page.mouse.down();
    for (let j = 1; j <= 12; j++) await page.mouse.move(195 - (150 * j) / 12, 425 + j);
    await page.mouse.up();
    await page.waitForTimeout(500);
  }
  await expect.poll(() => has("^В комнату$"), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1200);
  const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toLowerCase() === "в комнату")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  // the blue is on the screen, the door and its leaves are not
  await expect.poll(() => find(page, "portal"), { timeout: 20_000 }).not.toBeNull();
  for (let i = 0; i < 6; i++) {
    expect(await find(page, "portalDoor")).toBeNull();
    expect(await find(page, "portalHold")).toBeNull();
    await page.waitForTimeout(150);
  }
  await arrived(page, "room");
  expect(errors).toEqual([]);
});

test("the first sale's «В КОМНАТУ»: the key comes together over the night, the summary is gone under it, the door opens, the room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=0&show=4&first&cards=2");
  const has = (re: string) => page.evaluate((re) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => new RegExp(re, "i").test(t.text.replace(/\s+/g, " "))), re);
  await expect.poll(() => has("^Открыть сундук$"), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const open1 = (await texts(page)).find((t) => t.text === "Открыть сундук")!;
  await page.mouse.click(open1.x + open1.w / 2, open1.y + open1.h / 2);
  await expect.poll(() => has("^1 / \\d+$"), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
  for (let i = 0; i < 2; i++) {
    await cardUp(page);
    await page.mouse.move(195, 425);
    await page.mouse.down();
    for (let j = 1; j <= 12; j++) await page.mouse.move(195 - (150 * j) / 12, 425 + j);
    await page.mouse.up();
    await page.waitForTimeout(500);
  }
  await expect.poll(() => has("^В комнату$"), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1200);
  const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toLowerCase() === "в комнату")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  // the key (in its four parts) is up, the room's name with it; the summary under the night is taken down
  await expect.poll(() => find(page, "portalKey"), { timeout: 20_000 }).not.toBeNull();
  await expect.poll(() => has("^Секретная комната$"), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => has("^К колесу$"), { timeout: 10_000 }).toBe(false);
  if (process.env.FILM) await page.screenshot({ path: `${process.env.FILM}/first-key.png` });
  // the same door as the home's rises, and the way leads into the room
  await expect.poll(() => find(page, "portalDoor"), { timeout: 20_000 }).not.toBeNull();
  if (process.env.FILM) await page.screenshot({ path: `${process.env.FILM}/first-door.png` });
  await arrived(page, "room");
  expect(await find(page, "portal")).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { __probe: { deadTweens(): unknown[] } }).__probe.deadTweens())).toEqual([]);
  expect(errors).toEqual([]);
});

test("through the open door: the tunnel's arch mask actually draws, and the room never appears while the door is still on screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=high&keys=3&secret");
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    type C = {
      label?: string;
      visible: boolean;
      alpha: number;
      mask?: { _gpuData?: Record<string, { batches?: unknown[] }> } | null;
      children?: C[];
      renderGroup?: { instructionSet?: { instructionSize: number; instructions: { renderPipeId?: string; action?: string }[] } };
    };
    const find = (c: C, l: string): C | undefined => (c.label === l ? c : (c.children ?? []).map((k) => find(k, l)).find(Boolean));
    const log: { drawn: boolean; maskBatches: number; emptyStencil: boolean; doorVis: boolean; homeAlpha: number; roomAlpha: number }[] = [];
    (window as unknown as { __portalCheck: typeof log }).__portalCheck = log;
    const tick = () => {
      const st = (window as unknown as Win).__probe.stage() as C;
      const tunnel = find(st, "tunnel");
      const door = find(st, "portalDoor");
      const home = find(st, "home");
      const room = find(st, "room");
      if (tunnel?.visible && door) {
        const g = tunnel.mask?._gpuData;
        const maskBatches = g ? Object.values(g).reduce((a, v) => a + (v?.batches?.length ?? 0), 0) : -1;
        const rg = st.renderGroup?.instructionSet;
        const instrs = rg ? rg.instructions.slice(0, rg.instructionSize) : [];
        let emptyStencil = false;
        for (let i = 0; i + 1 < instrs.length; i++) {
          if (instrs[i]?.renderPipeId === "stencilMask" && instrs[i]?.action === "pushMaskBegin"
            && instrs[i + 1]?.renderPipeId === "stencilMask" && instrs[i + 1]?.action === "pushMaskEnd") {
            emptyStencil = true;
          }
        }
        log.push({
          drawn: instrs.some((i) => i?.renderPipeId === "stencilMask"),
          maskBatches,
          emptyStencil,
          doorVis: door.visible,
          homeAlpha: home?.alpha ?? -1,
          roomAlpha: room?.alpha ?? -1,
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // the scenes are swapped by their alpha: the door is looked at in that very moment, a slow machine's frame may step over it
    const swaps: { doorVis: boolean; homeAlpha: number; roomAlpha: number }[] = [];
    (window as unknown as { __portalSwaps: typeof swaps }).__portalSwaps = swaps;
    let proto = find((window as unknown as Win).__probe.stage() as C, "home") as object;
    while (!Object.hasOwn(proto, "alpha")) proto = Object.getPrototypeOf(proto) as object;
    const alpha = Object.getOwnPropertyDescriptor(proto, "alpha")!;
    Object.defineProperty(proto, "alpha", {
      ...alpha,
      set(this: C, v: number) {
        alpha.set!.call(this, v);
        if (this.label !== "home" && this.label !== "room") return;
        const st = (window as unknown as Win).__probe.stage() as C, door = find(st, "portalDoor");
        if (door) swaps.push({ doorVis: door.visible, homeAlpha: find(st, "home")?.alpha ?? -1, roomAlpha: find(st, "room")?.alpha ?? -1 });
      },
    });
  });
  const door = await nightSpot(page);
  expect(door).not.toBeNull();
  await page.mouse.click(door!.x, door!.y);
  await arrived(page, "room");
  const swaps = await page.evaluate(() => (window as unknown as { __portalSwaps: { doorVis: boolean; homeAlpha: number; roomAlpha: number }[] }).__portalSwaps);
  expect(swaps.some((s) => s.roomAlpha > 0), "saw the room come in").toBe(true);
  expect(swaps.filter((s) => s.doorVis && (s.roomAlpha > 0 || s.homeAlpha < 1)), "scene swapped while the door was still visible").toEqual([]);
  const log = await page.evaluate(() => (window as unknown as { __portalCheck: { drawn: boolean; maskBatches: number; emptyStencil: boolean; doorVis: boolean; homeAlpha: number; roomAlpha: number }[] }).__portalCheck);
  // the tunnel was shown behind the open door before the door left the screen
  // (looked at before the renderer came to it, in its first frame or two, the mask has no batches yet and nothing is drawn by it)
  const firstDraw = log.findIndex((f) => f.doorVis && f.drawn);
  expect(firstDraw, "the tunnel reached the stencil pass").toBeGreaterThanOrEqual(0);
  const withMask = log.slice(firstDraw).filter((f) => f.doorVis);
  expect(withMask.filter((f) => !f.drawn), "the stencil pass disappeared before the door").toEqual([]);
  expect(withMask.length, "saw frames with tunnel masked by the door arch").toBeGreaterThan(2);
  // the arch mask must draw into the stencil buffer on every masked frame (never 0 batches / empty pushMaskBegin→pushMaskEnd)
  expect(withMask.filter((f) => f.maskBatches <= 0), "arch mask had no GPU batches").toEqual([]);
  expect(withMask.filter((f) => f.emptyStencil), "empty stencil pass between pushMaskBegin and pushMaskEnd").toEqual([]);
  // the home must not vanish and the room must not appear while the door is still visible
  const earlySwap = log.filter((f) => f.doorVis && (f.roomAlpha > 0 || f.homeAlpha < 1));
  expect(earlySwap, "scene swapped while the door was still visible").toEqual([]);
  expect(errors).toEqual([]);
});
