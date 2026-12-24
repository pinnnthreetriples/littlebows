// The phone is turned in the middle of something: it goes on as it was, and every part stands where a page opened in the new window puts it.
// A scene is a line of SCENES: the way to it, the parts that are looked at (by their labels on the stage), what must stay as it was, and
// how it ends. Turned from upright to its side and back, and on its side from one end to the other (the size stays, the notch goes over).
import { test as base, type Page } from "@playwright/test";
import { expect, fast, less } from "./fast";
import { nightSpot, open, probe, rested, settle, texts } from "./helpers";
import { homeLook } from "../../src/design/parts/home";

interface Size { w: number; h: number; left?: number; right?: number }
/** a part's place on the screen and its scale there */
interface Mark { x: number; y: number; k: number }
interface Scene {
  id: string;
  reach(page: Page): Promise<string[]>;
  /** the parts looked at */
  parts: string[];
  /** what a turn must not change */
  state(page: Page): Promise<unknown>;
  /** after the last turn: it comes to its end as if nothing had happened */
  end?(page: Page): Promise<void>;
  /** seen as it goes: its clock is the real one */
  moving?: true;
}
interface Show { camSettled: boolean; z: number; meterVisible: boolean; asked: number; under: number }

const UP: Size = { w: 390, h: 844 }, ON_SIDE: Size = { w: 844, h: 390 }, LEFT: Size = { ...ON_SIDE, left: 47 }, RIGHT: Size = { ...ON_SIDE, right: 47 };
const TURNS: [string, Size[]][] = [["upright, on its side and back", [UP, ON_SIDE, UP]], ["on its side, end over end", [LEFT, RIGHT]]];
/** the parts bob, the wheel breathes with its spin: so many px and so much of the size */
const PX = 2 * homeLook.games.bob + 2, K = 0.02;

const show = (page: Page) => probe<Show>(page, "hook", "spinShow");
/** the wheel's middle on the screen */
const hub = async (page: Page) => (await marks(page, ["wheel"])).wheel!;
const spinning = async (page: Page): Promise<string[]> => {
  const errors = await open(page, "q=low&lang=ru&tr=5&to=3");
  const press = async () => ((p) => page.mouse.click(p.x, p.y))(await hub(page));
  await press();
  // the home's cards are gone, the wheel stands in its game
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "СУПЕР-ПРИЗ" && !t.off), { timeout: 30_000 }).toBe(false);
  await page.waitForTimeout(2500);
  await press();
  await expect.poll(async () => ((s) => s.asked === 1 && s.camSettled && s.z > 0.9)(await show(page)), { timeout: 30_000, intervals: [100] }).toBe(true);
  return errors;
};
/** the spin comes to the sector it was asked for, once */
const lands = async (page: Page): Promise<void> => {
  await expect.poll(async () => (await texts(page)).some((t) => /ЕЩЁ/.test(t.text)), { timeout: 60_000, message: "the win window" }).toBe(true);
  expect(await show(page)).toMatchObject({ asked: 1, under: 3 });
};

const SCENES: Scene[] = [
  {
    id: "the home", parts: ["wheel", "ticketBadge", "starsChip", "triesChip", "offer", "dice_sq", "mines_sq", "body", "edgeTabNight"],
    reach: (page) => open(page, "q=low&lang=ru&bal=15&disc=50"),
    state: (page) => probe(page, "hook", "homeSlide"),
  },
  {
    id: "the night slide", parts: ["starsChip", "dice_sq", "mines_sq", "body", "door", "keyTag"],
    reach: async (page) => { const errors = await open(page, "q=low&lang=ru&keys=1&secret"); await nightSpot(page); return errors; },
    state: (page) => probe(page, "hook", "homeSlide"),
  },
  {
    id: "a spin", moving: true, parts: ["wheel"], reach: spinning, end: lands,
    state: async (page) => ((s) => ({ asked: s.asked }))(await show(page)),
  },
  {
    id: "the turbo's button on its way up", moving: true, parts: ["wheel", "meter"],
    reach: async (page) => {
      const errors = await spinning(page);
      await expect.poll(async () => (await show(page)).meterVisible, { timeout: 20_000, intervals: [30] }).toBe(true);
      return errors;
    },
    state: async (page) => ((s) => ({ asked: s.asked, meter: s.meterVisible }))(await show(page)),
    // it still takes the taps, on the glass and beside it, and bursts when it is full
    end: async (page) => {
      const { width, height } = page.viewportSize()!;
      for (let i = 0; i < 18; i++) {
        await page.mouse.click(width * (0.2 + 0.12 * (i % 6)), height * (0.4 + 0.1 * (i % 3)));
        await page.waitForTimeout(40);
      }
      await expect.poll(async () => (await show(page)).meterVisible, { timeout: 10_000 }).toBe(false);
      await lands(page);
    },
  },
];

/** where the parts with these labels stand (the first one of each that shows) */
const marks = (page: Page, labels: string[]) => page.evaluate((labels) => {
  interface Node { label?: string; visible: boolean; alpha: number; children: Node[]; toGlobal(p: { x: number; y: number }): { x: number; y: number } }
  const find = (n: Node, label: string): Node | null => {
    if (!n.visible) return null;
    if (n.label === label) return n;
    for (const c of n.children) { const r = find(c, label); if (r) return r; }
    return null;
  };
  const stage = (window as unknown as { __probe: { stage(): Node } }).__probe.stage();
  return Object.fromEntries(labels.map((l) => {
    const n = find(stage, l);
    if (!n) return [l, null];
    const o = n.toGlobal({ x: 0, y: 0 }), e = n.toGlobal({ x: 100, y: 0 });
    return [l, { x: o.x, y: o.y, k: Math.hypot(e.x - o.x, e.y - o.y) / 100 }];
  }));
}, labels) as Promise<Record<string, Mark | null>>;

async function turnTo(page: Page, { w, h, left = 0, right = 0 }: Size): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, right, bottom: left || right ? 21 : 0, left } });
  await page.setViewportSize({ width: w, height: h });
  // (the size may be the same: then the browser says nothing of it here, a phone does)
  await page.evaluate(() => dispatchEvent(new Event("resize")));
}
/** what differs from a page opened in this window */
function off(now: Record<string, Mark | null>, fresh: Record<string, Mark | null>): string[] {
  return Object.keys(fresh).filter((l) => {
    const a = now[l], b = fresh[l];
    return !a || !b ? a !== b : Math.abs(a.x - b.x) > PX || Math.abs(a.y - b.y) > PX || Math.abs(a.k - b.k) > b.k * K;
  }).map((l) => `${l}: ${JSON.stringify(now[l])}, on a page opened so ${JSON.stringify(fresh[l])}`);
}

const test = base.extend<{ scene: Scene }>({
  scene: [SCENES[0], { option: true }],
  context: async ({ context, scene }, use) => {
    await (scene.moving ? less(context) : fast(context));
    // software drawing is slower than GSAP allows for a frame: its clock would fall behind the page's
    await context.addInitScript(() => {
      (window as unknown as { __gsapHook: unknown }).__gsapHook = (g: { ticker: { lagSmoothing(ms: number): void } }) => {
        g.ticker.lagSmoothing(0);
        g.ticker.lagSmoothing = () => {};
      };
    });
    await use(context);
  },
});

for (const scene of SCENES)
  test.describe(scene.id, () => {
    test.use({ scene });
    for (const [how, sizes] of TURNS)
      test(`${scene.id}, turned ${how}`, async ({ page, context }) => {
        const [first, ...then] = sizes;
        // the same scene opened in each of the windows it is turned to
        const fresh = new Map<Size, Record<string, Mark | null>>();
        for (const size of new Set(then)) {
          const p = await context.newPage();
          await turnTo(p, size);
          await scene.reach(p);
          await (scene.moving ? p.waitForTimeout(700) : settle(p));
          fresh.set(size, await marks(p, scene.parts));
          await p.close();
          expect(Object.entries(fresh.get(size)!).filter(([, m]) => !m).map(([l]) => l), "every part is there").toEqual([]);
        }
        await turnTo(page, first);
        const errors = await scene.reach(page), state = await scene.state(page);
        for (const size of then) {
          await turnTo(page, size);
          if (!scene.moving) await settle(page);
          await expect.poll(async () => off(await marks(page, scene.parts), fresh.get(size)!), { timeout: 5_000, message: `the parts at ${size.w}x${size.h}` }).toEqual([]);
          expect(await scene.state(page)).toEqual(state);
        }
        await scene.end?.(page);
        expect(errors).toEqual([]);
      });
  });

test("a window dragged through many sizes leaves no pictures behind", async ({ page }) => {
  await turnTo(page, { w: 700, h: 700 });
  const errors = await open(page, "q=low&lang=ru&bal=15&disc=50");
  await rested(page);
  const kept = () => page.evaluate(() => ((p) => ({ textures: p.textures().length, pages: p.mem().atlas.pages }))((window as unknown as { __probe: { textures(): unknown[]; mem(): { atlas: { pages: number } } } }).__probe));
  const drag = async (from: number) => {
    for (let i = 0; i < 24; i++) {
      await page.setViewportSize({ width: from + i * 31, height: 700 - (i % 5) * 37 });
      await page.waitForTimeout(200);
    }
    await turnTo(page, { w: 700, h: 700 });
    await settle(page);
  };
  // the first time round each part is made for its other look, once
  await drag(340);
  const before = await kept();
  await drag(355);
  const after = await kept();
  expect(after.pages, JSON.stringify({ before, after })).toBeLessThanOrEqual(before.pages);
  expect(after.textures, JSON.stringify({ before, after })).toBeLessThanOrEqual(before.textures + 2);
  expect(errors).toEqual([]);
});
