// The phone is turned in the middle of something: it goes on as it was, and every part stands where a page opened in the new window puts it.
// A scene is a line of SCENES: the way to it, the parts that are looked at (by their labels on the stage), what must stay as it was, and
// how it ends. Turned from upright to its side and back, and on its side from one end to the other (the size stays, the notch goes over).
import { test as base, type Page } from "@playwright/test";
import { expect, fast, less } from "./fast";
import { camera, gsapClock, marks, moved, nightSpot, onTheWay, open, probe, rested, settle, show, slow, texts, ticketIn, type Mark } from "./helpers";

interface Size { w: number; h: number; left?: number; right?: number }
interface Scene {
  id: string;
  reach(page: Page): Promise<string[]>;
  /** the parts looked at */
  parts: string[];
  /** what a turn must not change */
  state(page: Page): Promise<unknown>;
  /** after the last turn: it comes to its end as if nothing had happened */
  end?(page: Page): Promise<void>;
  /** the scene is on its way somewhere: what it comes to, opened anew (it is held against that)… */
  goal?(page: Page): Promise<unknown>;
  /** …and how it goes on there after the first turn; or what else is looked at after one turn */
  on?(page: Page): Promise<void>;
  /** seen as it goes: its clock is the real one */
  moving?: true;
}

const UP: Size = { w: 390, h: 844 }, ON_SIDE: Size = { w: 844, h: 390 }, LEFT: Size = { ...ON_SIDE, left: 47 }, RIGHT: Size = { ...ON_SIDE, right: 47 };
const TURNS: [string, Size[]][] = [["upright, on its side and back", [UP, ON_SIDE, UP]], ["on its side, end over end", [LEFT, RIGHT]]];

/** a press on the wheel's middle: from the home into the game, there a spin */
const press = async (page: Page) => ((p) => page.mouse.click(p.x, p.y))((await marks(page, ["wheel"])).wheel!);
const depth = (page: Page) => probe<number>(page, "depth");
const HOME = "q=low&lang=ru&bal=15&disc=50", PARTS = ["wheel", "ticketBadge", "starsChip", "triesChip", "offer", "reels_sq", "mines_sq", "body"];
/** the wheel stands square under its pointer */
const square = async (page: Page) => expect.poll(async () => (await show(page)).askew, { timeout: 10_000, message: "the wheel stands on a sector's middle" }).toBeLessThan(0.01);
const toDay = async (page: Page) => {
  await probe(page, "hook", "homeSlideTo", 0);
  await expect.poll(async () => (await probe<{ p: number }>(page, "hook", "homeSlide")).p, { timeout: 20_000 }).toBe(0);
  await square(page);
};
/** the game's camera is caught half way: every animation all but stands until the turn is done */
const CREEP = 0.03;
const goesOn = async (page: Page) => {
  await onTheWay(page, "the turn came in the middle of the camera's way");
  await slow(page, 1);
};
const spinning = async (page: Page): Promise<string[]> => {
  const errors = await open(page, "q=low&lang=ru&tr=5&to=3");
  await press(page);
  // the home's cards are gone, the wheel stands in its game
  await expect.poll(async () => (await texts(page)).some((t) => /^Супер-приз$/i.test(t.text) && !t.off), { timeout: 30_000 }).toBe(false);
  await page.waitForTimeout(2500);
  await press(page);
  await expect.poll(async () => ((s) => s.asked === 1 && s.camSettled && s.z > 0.9)(await show(page)), { timeout: 30_000, intervals: [100] }).toBe(true);
  return errors;
};
/** the spin comes to the sector it was asked for, once */
const lands = async (page: Page): Promise<void> => {
  await expect.poll(async () => (await texts(page)).some((t) => /^Крутить ещё$/.test(t.text)), { timeout: 60_000, message: "the win window" }).toBe(true);
  expect(await show(page)).toMatchObject({ asked: 1, under: 3 });
};

const SCENES: Scene[] = [
  {
    id: "the home", parts: [...PARTS, "edgeTabNight"],
    reach: (page) => open(page, HOME),
    state: (page) => probe(page, "hook", "homeSlide"),
    end: square,
  },
  {
    // the end of the page stays its end, however far that is in the window
    id: "the home scrolled down", parts: [...PARTS, "superPrize"],
    reach: async (page) => {
      const errors = await open(page, `${HOME}&gift=640`);
      const { width, height } = page.viewportSize()!, from = (await marks(page, ["wheel"])).wheel!.y;
      await page.mouse.move(width / 3, height / 2);
      await page.mouse.wheel(0, 9000);
      await expect.poll(async () => from - (await marks(page, ["wheel"])).wheel!.y, { message: "the page went down" }).toBeGreaterThan(40);
      return errors;
    },
    state: (page) => depth(page),
  },
  {
    id: "the night slide", parts: ["starsChip", "reels_sq", "mines_sq", "body", "door", "keyTag"],
    reach: async (page) => { const errors = await open(page, "q=low&lang=ru&keys=1&secret"); await nightSpot(page); return errors; },
    state: (page) => probe(page, "hook", "homeSlide"),
    // the wheel, away while the phone was turned, rolls back onto a sector's middle (looked at after one turn: a second one, back, would
    // undo what the first had spoiled)
    on: async (page) => { await toDay(page); await nightSpot(page); },
    end: (page) => toDay(page),
  },
  {
    id: "the way into the game", parts: ["wheel", "ticketBadge", "starsChip", "triesChip"],
    goal: async (page) => { await open(page, HOME); await press(page); await camera(page, 1); },
    reach: async (page) => {
      const errors = await open(page, HOME);
      await ticketIn(page);
      await slow(page, CREEP);
      await press(page);
      await onTheWay(page, "into the game");
      return errors;
    },
    state: async (page) => ({ asked: (await show(page)).asked, depth: await depth(page) }),
    on: goesOn,
    // back on the home every part of it is there and takes a tap
    end: async (page) => {
      await probe(page, "back");
      await camera(page, 0);
      await square(page);
      const { x, y } = (await marks(page, ["offer"])).offer!;
      await page.mouse.click(x + 60, y + 30);
      await expect.poll(() => depth(page), { message: "the discount's window" }).toBe(2);
    },
  },
  {
    id: "the way out of the game", parts: PARTS, goal: (page) => open(page, HOME),
    reach: async (page) => {
      const errors = await open(page, HOME);
      await press(page);
      await camera(page, 1);
      await slow(page, CREEP);
      await probe(page, "back");
      await onTheWay(page, "out of the game");
      return errors;
    },
    state: async (page) => ({ asked: (await show(page)).asked, depth: await depth(page) }),
    on: goesOn,
    end: square,
  },
  {
    // (the window itself keeps the old window's size; a won coupon brings the discount's plate, which the first home had not)
    id: "the win window, then home", parts: PARTS, goal: (page) => open(page, "q=low&lang=ru&bal=15&free=0&tr=4&disc=25"),
    reach: async (page) => {
      const errors = await open(page, "q=low&lang=ru&bal=15&free=0&tr=5&to=2&coupon");
      await press(page);
      await camera(page, 1);
      await press(page);
      await expect.poll(() => depth(page), { timeout: 60_000, message: "the win window" }).toBe(3);
      await page.waitForTimeout(1500);
      return errors;
    },
    state: async (page) => ({ asked: (await show(page)).asked }),
    on: async (page) => {
      // the game keeps the player till the win window has left, then a Back takes: pressed until it does
      await expect.poll(async () => {
        if ((await depth(page)) > 1) await probe(page, "back");
        return depth(page);
      }, { timeout: 30_000, intervals: [400] }).toBe(1);
      await camera(page, 0);
    },
    end: square,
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

async function turnTo(page: Page, { w, h, left = 0, right = 0 }: Size): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, right, bottom: left || right ? 21 : 0, left } });
  await page.setViewportSize({ width: w, height: h });
  // (the size may be the same: then the browser says nothing of it here, a phone does)
  await page.evaluate(() => dispatchEvent(new Event("resize")));
}

const test = base.extend<{ scene: Scene }>({
  scene: [SCENES[0], { option: true }],
  context: async ({ context, scene }, use) => {
    await (scene.moving ? less(context) : fast(context));
    await gsapClock(context);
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
          await (scene.goal ?? scene.reach)(p);
          await (scene.moving ? p.waitForTimeout(700) : settle(p));
          fresh.set(size, await marks(p, scene.parts));
          await p.close();
          expect(Object.entries(fresh.get(size)!).filter(([, m]) => !m).map(([l]) => l), "every part is there").toEqual([]);
        }
        await turnTo(page, first);
        const errors = await scene.reach(page), state = await scene.state(page);
        for (const size of then) {
          await turnTo(page, size);
          if (size === then[0]) await scene.on?.(page);
          if (!scene.moving) await settle(page);
          await expect.poll(async () => moved(await marks(page, scene.parts), fresh.get(size)!), { timeout: 5_000, message: `the parts at ${size.w}x${size.h}` }).toEqual([]);
          expect(await scene.state(page)).toEqual(state);
        }
        await scene.end?.(page);
        expect(errors).toEqual([]);
      });
  });

// The home's parts have only begun to leave for the game: they have left at once, none of them flies on by the old window's places; the
// ticket is in the panel or nowhere.
for (const [first, then] of [[UP, ON_SIDE], [ON_SIDE, UP]] as const)
  test(`turned at the first step into the game, ${first.w}x${first.h} to ${then.w}x${then.h}: nothing of the home is left`, async ({ page }) => {
    const LEAVE = ["top", "offer", "reels_sq", "mines_sq", "more"];
    await turnTo(page, first);
    const errors = await open(page, `${HOME}&gift=640`);
    await ticketIn(page);
    await slow(page, 0.02);
    await press(page);
    await expect.poll(async () => (await marks(page, ["top"])).top!.a, { intervals: [20], message: "they begin to leave" }).toBeLessThan(1);
    expect((await marks(page, ["offer"])).offer!.a, "and are still there").toBeGreaterThan(0.3);
    await turnTo(page, then);
    // the ticket is set by the next frame of the game, on a busy machine half a second later
    const ticket = then === ON_SIDE ? 1 : 0;
    await expect.poll(async () => (await marks(page, ["ticketBadge"])).ticketBadge!.a, { timeout: 10_000, message: "the ticket" }).toBe(ticket);
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(300);
      const now = await marks(page, [...LEAVE, "ticketBadge"]);
      expect(LEAVE.filter((l) => now[l]!.a > 0.01), `look ${i}`).toEqual([]);
      expect(now.ticketBadge!.a, `the ticket, look ${i}`).toBe(ticket);
    }
    expect((await show(page)).busy, "still on the way").toBe(true);
    await slow(page, 1);
    await camera(page, 1);
    // back on the home all of it is there again
    await probe(page, "back");
    await camera(page, 0);
    expect(Object.entries(await marks(page, [...LEAVE, "ticketBadge"])).filter(([, m]) => m?.a !== 1)).toEqual([]);
    expect(errors).toEqual([]);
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
  // (the ticker's soft ends are a mask: Pixi draws it on a picture of its own pool, one for each power of two its width comes to, 256 and
  // 512 px here. Whether a slow machine has drawn the few narrow windows on one way or on the next is chance)
  expect(after.textures, JSON.stringify({ before, after })).toBeLessThanOrEqual(before.textures + 2);
  expect(errors).toEqual([]);
});
