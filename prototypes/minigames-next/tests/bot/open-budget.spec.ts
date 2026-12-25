// What a window costs in the frames in which it opens (tests/perf/openings.ts has the budgets, docs/CODE-RULES.md «A new window or
// screen» the rule). Counted, not timed, so the answer is the same on any machine: canvases made (a baked picture, a canvas text or a
// new letter is one), megapixels sent to the graphics card, and the draw calls the window adds to the screen under it. A window that
// makes its pictures when it is opened fails here, before a phone shows the skipped frames.
// With OPEN_CPU=4 (the processor four times slower, a real graphics card, by hand: `npm run perf:open`) the times are printed too.
import { test, expect, type Page } from "@playwright/test";
import { OPENINGS, type OpeningId } from "../perf/openings";
import { install, mark, slowCpu, take, type Opening } from "../perf/recorder";
import { DEMO, demo } from "./demo";
import { adminServer, openEditor, shows } from "./owner";
import { openStudio, peekServer } from "./peekServer";
import { tapBoard } from "./reelsPage";
import { sent, watchSent } from "./reelsSent";
import { allFrames, homeAtRest } from "./tg";
import { backHome, frame, go, home, installTelegram, isReady, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, stillness, tapLabel, tapText, texts, watch, withdrawBody } from "./tg";

const CPU = Number(process.env.OPEN_CPU) || 0;
/** Drawn for real, with the real pictures: a window in each scene (the home's own are in the other tests with `allFrames`). In the rest
 *  the calls are only counted: drawing them by software was a third of what these tests cost. */
const DRAWN: OpeningId[] = ["sapper-shop", "room-window", "reels-entry"];
test.beforeEach(({ page }, { title }) => allFrames(page, DRAWN.some((id) => title === opening(id))));
/** the window's way in (the sheet rises in under a second), with room for a slow runner */
const SPAN = 1500;
/** and at least this many frames drawn in it, however slow the runner */
const FRAMES = 6;
interface Probe { depth(): number; busy(): boolean; textures(): { label: string }[]; hook(n: string): { hats: { x: number; y: number }[]; made: boolean; living: boolean } | undefined; pace(): { fps: number }; stage(): Node }
interface Node { label?: string; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
const opening = (id: OpeningId): string => `opening within its budget: ${id}`;
type Cost = { open: Opening; over: number };
/** After the way in the window is watched on, past every pause a scene waits for before it lets its picture stand (0.8 s of «Сапёр»,
 *  1.8 s of core/loop.ts), then as it falls by Telegram's Back (no finger on the page, which would wake the picture). */
const STANDS = 2500, FALLS = 200;
/** The idle pace (core/loop.ts, 30 frames a second) skips refreshes for up to 33 ms after a drawn one, whatever the machine; a scene
 *  that lets its picture stand skips them for 250 ms. */
const STOOD_MS = 50;

const has = (page: Page, text: string) => async () => (await texts(page)).some((t) => t.text === text);
const quiet = (page: Page) => page.evaluate(() => !(window as unknown as { __probe: Probe }).__probe.busy());
/** Draw calls of a frame as the screen stands now (the most over a third of a second: a resting scene skips frames). On a slow runner
 *  a resting scene can draw nothing in all that time: zero is no answer, the look is taken again (CI 2026-12-22: the field alone
 *  counted 0, and the window over it got the field's 55 draw calls as its own). */
async function draws(page: Page): Promise<number> {
  let most = 0;
  await expect.poll(async () => {
    await mark(page);
    return (most = (await take(page, 350)).drawsMax);
  }, { timeout: 20_000, message: "a frame of the screen as it stands was drawn" }).toBeGreaterThan(0);
  return most;
}
/** From now on the recorder's mark is put at the last frame before something opens over the screen: the stack (core/nav.ts) grows
 *  by `by` (2 from the home: the screen, then the window that opens by itself), or a thing with this `label` is on the stage, or the
 *  `scene` comes on the screen with all it needs loaded and made (its probe hook is there); `scene.flag`: that flag of its report is up. */
const markAtOpening = (page: Page, by = 1, label = "", scene = "") => page.evaluate(([by, label, scene]) => {
  const w = window as unknown as { __probe: Probe; __rec: { mark: number }; __opened?: boolean };
  const base = w.__probe.depth();
  let prev = performance.now();
  w.__opened = false;
  const has = (n: Node): boolean => n.label === label || (n.children ?? []).some(has);
  const [hook, flag] = scene.split(".");
  const shown = (): unknown => (flag ? w.__probe.hook(hook)?.[flag] : w.__probe.hook(hook));
  const look = (): void => {
    if (scene ? shown() : label ? has(w.__probe.stage()) : w.__probe.depth() >= base + by) {
      w.__rec.mark = prev;
      w.__opened = true;
      return;
    }
    prev = performance.now();
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}, [by, label, scene] as const);
/** What the scene makes ahead is made (scenes/sapper.ts `report`). */
const madeAhead = (page: Page) => expect.poll(() => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("sapper")?.made === true), { timeout: 60_000, message: "the scene's making ahead is over" }).toBe(true);
const opened = (page: Page) => page.evaluate(() => !!(window as unknown as { __opened?: boolean }).__opened);
async function sapper(page: Page, over: Parameters<typeof stateBody>[0] = {}, wait = homeAtRest): Promise<void> {
  await install(page);
  await installTelegram(page);
  // the first-game lesson is another opening (games/sapper/coach.ts): here the player has had it
  await page.addInitScript(() => localStorage.setItem("lbSapperIntro.done", "1"));
  await mockServer(page, stateBody({ sapper: true, ...over }));
  await openGame(page);
  await wait(page);
  if (CPU) await slowCpu(page, CPU);
}
/** The home, on the way into the secret room. `first`: the player has never been there (its «?» opens by itself); `opens`: the
 *  server starts the withdrawal's window on this entry. */
async function nearRoom(page: Page, first: boolean, opens = false): Promise<void> {
  await install(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 1 }));
  if (first) await page.addInitScript(() => localStorage.removeItem("lbRoomIntro.done"));
  if (opens) await page.route("**/api/room/enter", (r) => json(r, { withdraw: withdrawBody({ state: "run", left: 21 * 86400 }), opened_now: true }));
  await openGame(page);
  // the player goes in by the door: the home has made its night by then (it draws pictures of its own), and sent the win's pictures
  await homeAtRest(page);
  if (CPU) await slowCpu(page, CPU);
}
/** The show with this `label` is not taken for shown (its `resting`) until the function given back is called: what the scene goes on
 *  making after it is no part of the show, though a slow machine draws its FRAMES longer than the show lasts. */
async function notAtRest(page: Page, label: string): Promise<() => Promise<void>> {
  await page.evaluate((label) => {
    const w = window as unknown as { __probe: Probe; __over(): void };
    let over = false, rests = false;
    w.__over = () => void (over = true);
    const find = (n: Node): Node | undefined => (n.label === label ? n : (n.children ?? []).map(find).find(Boolean));
    const look = (): void => {
      const show = find(w.__probe.stage());
      if (!show) return void requestAnimationFrame(look);
      if (!("resting" in show)) throw new Error(`the show «${label}» has no «resting»`);
      Object.defineProperty(show, "resting", { configurable: true, get: () => over && rests, set: (v: boolean) => (rests = v) });
    };
    requestAnimationFrame(look);
  }, label);
  return () => page.evaluate(() => (window as unknown as { __over(): void }).__over());
}
const roomMade = (page: Page) => expect.poll(() => page.evaluate(() => ((window as unknown as { __probe: Probe }).__probe.hook("roomSpinShow") as { made?: boolean } | undefined)?.made === true), { timeout: 60_000, message: "the room's making ahead is over" }).toBe(true);
/** in the room, all of it made, nothing open */
async function inRoom(page: Page): Promise<void> {
  await nearRoom(page, false);
  await go(page, "room");
  await roomMade(page);
  await expect.poll(() => quiet(page), { timeout: 20_000 }).toBe(true);
  await settle(page);
}
/** «КАК ИГРАТЬ» is closed and the field stands. */
async function play(page: Page): Promise<void> {
  await tapText(page, /^Играть$/);
  await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 10_000 }).toBe(false);
  await expect.poll(() => quiet(page), { timeout: 20_000 }).toBe(true);
  await settle(page);
}

/** The home's card is tapped once its window is made: the page is scrolled down to the cards first. */
async function prize(page: Page, card: "superPrize" | "fullAccess"): Promise<Cost> {
  await install(page);
  await installTelegram(page);
  const item = { count: 0, state: "save" as const, url: null };
  await mockServer(page, stateBody({ gifts: { spent: 640, items: [{ ...item, kind: "super", goal: 1000, count: 50 }, { ...item, kind: "full", goal: 3000 }] } }));
  await openGame(page);
  // the windows are made ahead, and nothing else is made while this one opens: what the home still had to make it made two seconds
  // later, under the window, and that frame's draw calls were counted as the window's
  await homeAtRest(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("ahead")?.left), { timeout: 60_000, message: "what the home still has to make ahead" }).toBe(0);
  if (CPU) await slowCpu(page, CPU);
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 2000);
  await settle(page);
  const alone = await draws(page);
  await markAtOpening(page);
  await tapLabel(page, card);
  await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
  const open = await take(page, SPAN, FRAMES);
  return { open, over: (await draws(page)) - alone };
}

/** One of the wallet's two windows, the first thing a player taps on the home: made while the home rests (screens/atRest.ts). `later`: other
 *  numbers, which the page reads once the window was made for the first ones. */
async function wallet(page: Page, chip: "triesChip" | "starsChip", name: "shop" | "withdraw", over: Parameters<typeof stateBody>[0] = {}, later?: typeof over): Promise<Cost> {
  await install(page);
  await installTelegram(page);
  await mockServer(page, stateBody(over));
  await openGame(page);
  await home(page);
  // and the rest of what the home makes ahead: a step of it in the frame before the tap would count as this window's
  const made = () => page.evaluate((w) => {
    const hook = (n: string) => (window as unknown as { __probe: { hook(n: string): { made?: boolean; left?: number } | undefined } }).__probe.hook(n);
    return hook(w)?.made === true && hook("ahead")?.left === 0;
  }, name);
  await expect.poll(made, { timeout: 60_000, message: "the window is made ahead" }).toBe(true);
  if (later) {
    await page.route("**/api/state", (r) => json(r, stateBody(later)));
    // the player is back on the page: it reads the wallet (not twice within 3 s, services/game/sync.ts `onReturn`)
    await page.waitForTimeout(3100);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(made, { timeout: 10_000, intervals: [30], message: "the numbers have changed" }).toBe(false);
    await expect.poll(made, { timeout: 60_000, message: "the window is made ahead for the new ones" }).toBe(true);
  }
  await settle(page);
  if (CPU) await slowCpu(page, CPU);
  const alone = await draws(page);
  await markAtOpening(page);
  await tapLabel(page, chip);
  await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
  const open = await take(page, SPAN, FRAMES);
  return { open, over: (await draws(page)) - alone };
}

/** What the game puts off for longer than SPAN is no part of a way in, though a slow machine draws its FRAMES longer than that: from here
 *  on such timers ring only once the function given back is called. A shorter one rings in its time, and what it does is counted. */
async function putOff(page: Page): Promise<() => Promise<void>> {
  await page.evaluate((span) => {
    const w = window as unknown as { setTimeout: unknown; clearTimeout: unknown; __over(): void };
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window), late = new Map<number, () => void>();
    let over = false;
    w.setTimeout = (f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]): number => {
      if (ms <= span) return set(f, ms, ...a);
      const id = set(() => void (over ? f(...a) : late.set(id, () => f(...a))), ms);
      return id;
    };
    w.clearTimeout = (id?: number) => (late.delete(id!), clear(id));
    w.__over = () => {
      over = true;
      w.setTimeout = set;
      w.clearTimeout = clear;
      late.forEach((ring) => ring());
    };
  }, SPAN);
  return () => page.evaluate(() => (window as unknown as { __over(): void }).__over());
}

interface ReelsReport { made: boolean; still: boolean; quiet: boolean; sale: boolean; answers: boolean; film: boolean; catch: boolean; big: boolean; board: string | null; ruled: boolean; coupon: boolean }
const reels = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): ReelsReport | undefined } }).__probe.hook("reels"));
/** The demo's home, the reels' tile on it; the first spin will show the result number `first`. */
async function reelsHome(page: Page, first: number, more = ""): Promise<void> {
  test.setTimeout(300_000);
  await install(page);
  await installTelegram(page);
  await page.goto(`${await demo()}?demo&tr=20&bal=1240&reels=${first}${more}`);
  await home(page);
  await settle(page);
  if (CPU) await slowCpu(page, CPU);
}
/** The scene stands, and what comes after the way in (the rare shows' pictures) is there. */
async function reelsReady(page: Page): Promise<void> {
  await expect.poll(async () => !!(await reels(page)) && (await quiet(page)), { timeout: 60_000 }).toBe(true);
  await expect.poll(async () => (await reels(page))!.made, { timeout: 60_000, message: "the pictures of the rare shows have come" }).toBe(true);
  await expect.poll(async () => (await reels(page))!.ruled, { timeout: 60_000, message: "the rules are made ahead" }).toBe(true);
  await settle(page);
}
async function reelsScene(page: Page, first: number, more = ""): Promise<void> {
  await reelsHome(page, first, more);
  await tapLabel(page, "reels_sq");
  await reelsReady(page);
}
/** What comes by itself after a spin that shows the result `first`: `flag` of the scene's report says it is there. */
async function reelsShow(page: Page, first: number, flag: "catch" | "big" | "film" | "board" | "coupon", spans: number): Promise<Cost> {
  // the gears come by themselves after every fourth spin alone
  await reelsScene(page, first, flag === "catch" ? "&catch" : "");
  const alone = await draws(page);
  await markAtOpening(page, 1, "", `reels.${flag}`);
  await tapLabel(page, "gem");
  await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
  const open = await take(page, spans * SPAN, FRAMES);
  return { open, over: open.drawsMax - alone };
}
/** the sheet of pictures is on the graphics card */
const onCard = (page: Page, sheet: string) => page.evaluate((s) => (window as unknown as { __probe: Probe }).__probe.textures().some((t) => t.label.includes(`/${s}-`)), sheet);

/** Waits until `done`, counting the frames the page draws and not the seconds: what the game does a piece in so many frames takes the
 *  same frames on any machine, and any number of seconds. Fails once `most` frames have gone by without it. */
async function withinFrames(page: Page, done: () => Promise<boolean>, most: number, what: string): Promise<void> {
  const from = await frame(page);
  while (!(await done())) {
    expect(await frame(page) - from, `${what}: the frames drawn without it`).toBeLessThanOrEqual(most);
    await page.waitForTimeout(250);
  }
}

/** A play that brings the gift of the third day: its window opens by itself once the win is taken. The gifts' big pictures (10 MiB of the
 *  graphics card) are there for the window and the flight alone: they lay there all day once, «Сапёр» did not fit its budget with them. */
async function streakGift(page: Page): Promise<Cost> {
  test.slow(); // at 3 frames a second the making ahead alone is 80 s (CI 2026-12-24)
  await install(page);
  await installTelegram(page);
  await mockServer(page);
  let asked = false;
  await page.route("**/api/play", (r) => {
    asked = true;
    return json(r, playBody({ videos: 0, held: false, cards: [], order_id: null, product_name: "", won_tries: 2, tries: 5, streak_bonus: 1, streak_days: 3, streak_gift: { kind: "try", amount: 1 } }));
  });
  // the home reads the state again every 45 s: on a slow runner that comes in the middle of this, and the server knows the play by then
  await page.route("**/api/state", (r) => json(r, stateBody(asked ? { tries: 5, free: false } : {})));
  const fetched = page.waitForResponse(/\/streak-[^/]+\.webp$/);
  await openGame(page);
  await home(page);
  await fetched;
  await expect.poll(() => onCard(page, "win"), { timeout: 30_000, message: "the win window's pictures are ready" }).toBe(true);
  await settle(page);
  expect.soft(await onCard(page, "streak"), "the gifts' pictures on the card while the home rests").toBe(false);
  await spinOnce(page, () => asked);
  // made a piece in every eighth frame (screens/sheets/streak.ts): about 250 frames in all, twice as many at the idle pace; 4 s on a
  // graphics card, over a minute on a runner that draws 3 frames a second
  await withinFrames(page, () => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { made: boolean } | undefined } }).__probe.hook("streak")?.made === true), 600, "the window is made ahead");
  await expect.poll(has(page, "Крутить ещё"), { timeout: 20_000, message: "the win window" }).toBe(true);
  await settle(page);
  if (CPU) await slowCpu(page, CPU);
  await markAtOpening(page, 0, "week");
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(() => opened(page), { timeout: 20_000 }).toBe(true);
  // the whole way of the third day: the medal drops in, the ticket grows in the middle
  const open = await take(page, SPAN * 2, FRAMES);
  const withIt = await draws(page);
  expect.soft(await onCard(page, "streak"), "the gifts' pictures on the card while the window stands").toBe(true);
  await tapText(page, /^Забрать$/);
  await expect.poll(has(page, "ДНИ ПОДРЯД"), { timeout: 10_000 }).toBe(false);
  await expect.poll(has(page, "5"), { timeout: 15_000, message: "the try has landed in its counter" }).toBe(true);
  await expect.poll(() => onCard(page, "streak"), { timeout: 10_000, message: "the gifts' pictures on the card once the gift is in its place" }).toBe(false);
  await settle(page);
  return { open, over: withIt - (await draws(page)) };
}

/** a sheet of the owner's editor: its tab, what is done there first, the button it opens by */
async function editorSheet(page: Page, tab: RegExp, button: RegExp, before?: () => Promise<void>): Promise<Cost> {
  await install(page);
  await adminServer(page);
  await openGame(page);
  await homeAtRest(page);
  await openEditor(page);
  await tapText(page, tab);
  await before?.();
  await expect.poll(() => shows(page, button), { timeout: 15_000 }).toBe(true);
  await settle(page);
  if (CPU) await slowCpu(page, CPU);
  const alone = await draws(page);
  await markAtOpening(page);
  await tapText(page, button);
  await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
  const open = await take(page, SPAN, FRAMES);
  return { open, over: (await draws(page)) - alone };
}

/** The wheel has just brought a discount: its window waits for the tap that opens the page, all of which is made. */
async function deckSale(page: Page): Promise<void> {
  await install(page);
  await installTelegram(page);
  const sale = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
  const state = structuredClone(stateBody({ tries: 10 })), w = watch(page);
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 20, name: "Скидка 20%" });
  await mockServer(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", tries: 10, sale })));
  await openGame(page);
  await homeAtRest(page);
  if (CPU) await slowCpu(page, CPU);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(has(page, "Открыть сундуки"), { timeout: 60_000 }).toBe(true);
  // its pictures and the page itself are made while the window waits for this tap
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __probe: Probe }).__probe.hook("saleReady")), { timeout: 60_000 }).toBe(true);
  await settle(page);
}
const DRIVERS: Record<OpeningId, (page: Page) => Promise<Cost>> = {
  "sapper-rules-entry": async (page) => {
    await sapper(page);
    await markAtOpening(page, 2);
    await tapText(page, /^Сапёр$/);
    await expect.poll(() => opened(page), { timeout: 30_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    // the stack grows before the way from the home is over (core/nav.ts `go`): on a slow runner the wipe still drew the home
    // under it after SPAN (CI 2026-12-21: 60 draw calls), so the screen is counted once the way is over and it stands
    await expect.poll(() => quiet(page), { timeout: 20_000 }).toBe(true);
    await settle(page);
    const withIt = await draws(page);
    await play(page);
    return { open, over: withIt - (await draws(page)) };
  },
  "sapper-rules-help": async (page) => {
    await sapper(page);
    await tapText(page, /^Сапёр$/);
    await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
    await play(page);
    // the field goes on making its next window («не хватает звёзд»), a small piece a frame: one made in the frame before the tap is sent in
    // the frame of the opening, and it is not this window's
    await madeAhead(page);
    const alone = await draws(page);
    await markAtOpening(page);
    await tapLabel(page, "help");
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "sapper-almost": async (page) => {
    await sapper(page, { tries: 0, stars: 0, free: false });
    await tapText(page, /^Сапёр$/);
    await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
    await play(page);
    const hats = () => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("sapper")!.hats.map((h) => [Math.round(h.x), Math.round(h.y)]));
    await expect.poll(stillness(page, async () => JSON.stringify(await hats()), (a, b) => a === b), { timeout: 20_000, intervals: [150] }).toBe(true);
    // the window is made ahead in the field's quiet frames (scenes/sapper.ts `warm`), a step a frame: on a slow runner that takes
    // seconds, so the tap waits for the last step (a player needs longer than that to find a hat)
    await madeAhead(page);
    const alone = await draws(page);
    await markAtOpening(page);
    const [x, y] = (await hats())[4];
    await page.mouse.click(x, y);
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  // the scene covers the home whole, so its draw calls are counted alone, not over the home's
  "reels-entry": async (page) => {
    await reelsHome(page, 0);
    // the rare shows' pictures go to the card 1.8 s after the way in began (scenes/reels.ts LATER)
    const over = await putOff(page);
    await markAtOpening(page, 1, "", "reels");
    await tapLabel(page, "reels_sq");
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    await over();
    await reelsReady(page);
    return { open, over: await draws(page) };
  },
  "reels-sale": async (page) => {
    await reelsScene(page, 2);
    const alone = await draws(page);
    await markAtOpening(page);
    await tapLabel(page, "gem");
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, 3 * SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  // the same page over the wheel: it covers the game whole, so its draw calls are counted alone
  "deck-sale": async (page) => {
    await deckSale(page);
    await markAtOpening(page, 1, "", "sale");
    await tapText(page, /^Открыть сундуки$/);
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, 3 * SPAN, FRAMES);
    return { open, over: await draws(page) };
  },
  // the page's question to who closes it untouched
  "sale-ask": async (page) => {
    await deckSale(page);
    await tapText(page, /^Открыть сундуки$/);
    const stands = () => page.evaluate(() => {
      const s = (window as unknown as { __probe: { hook(n: string): { answers: boolean; stands: boolean[] } | undefined } }).__probe.hook("sale");
      return !!s?.answers && s.stands.every(Boolean);
    });
    await expect.poll(stands, { timeout: 60_000, message: "the page answers, its chests stand" }).toBe(true);
    await page.waitForTimeout(1500);
    const alone = await draws(page);
    await markAtOpening(page, 1, "", "sale.asking");
    await tapLabel(page, "close");
    await expect.poll(() => opened(page), { timeout: 30_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "reels-bought": async (page) => {
    await reelsScene(page, 2);
    const alone = await draws(page);
    await tapLabel(page, "gem");
    await expect.poll(async () => (await reels(page))!.sale, { timeout: 60_000 }).toBe(true);
    await page.waitForTimeout(5000);
    // on a slow machine the curtain and the chests take longer than that
    await expect.poll(async () => (await reels(page))!.answers, { timeout: 60_000, message: "the discount's buttons answer" }).toBe(true);
    await markAtOpening(page, 1, "", "reels.bought");
    await tapLabel(page, "all", 60_000); // drawn by software its stage gives a few frames a second
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, 4 * SPAN, FRAMES);
    return { open, over: open.drawsMax - alone };
  },
  "reels-catch": (page) => reelsShow(page, 0, "catch", 4),
  // the way in, the choice nobody makes, the smoke
  "reels-film": (page) => reelsShow(page, 1, "film", 14),
  "reels-big": (page) => reelsShow(page, 5, "big", 4),
  // the results of the demo behind its usual ones: five videos at once
  "reels-board": (page) => reelsShow(page, 10, "board", 2),
  "reels-rules-entry": async (page) => {
    await reelsHome(page, 0, "&reelsIntro=1");
    await markAtOpening(page, 2);
    await tapLabel(page, "reels_sq");
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    await settle(page);
    const withIt = await draws(page);
    await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
    await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 10_000 }).toBe(false);
    await settle(page);
    return { open, over: withIt - (await draws(page)) };
  },
  "reels-rules-help": async (page) => {
    await reelsScene(page, 0);
    await expect.poll(async () => (await reels(page))!.ruled, { timeout: 60_000, message: "the window is made ahead" }).toBe(true);
    const alone = await draws(page);
    await markAtOpening(page);
    await tapLabel(page, "help");
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "reels-rules-page": async (page) => {
    await reelsScene(page, 0);
    await expect.poll(async () => (await reels(page))!.ruled, { timeout: 60_000, message: "the window is made ahead" }).toBe(true);
    await tapLabel(page, "help");
    await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 10_000 }).toBe(true);
    await settle(page);
    const alone = await draws(page);
    await markAtOpening(page, 0, "prizesPage");
    await tapText(page, /^Дальше$/);
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  // the pieces, the coupon, its flight to the way back
  "reels-coupon": (page) => reelsShow(page, 8, "coupon", 10),
  "room-window": async (page) => {
    await nearRoom(page, false, true);
    await markAtOpening(page, 0, "windowOpened");
    const over = await notAtRest(page, "windowOpened");
    await go(page, "room");
    await expect.poll(() => opened(page), { timeout: 30_000 }).toBe(true);
    // its show up to the button (then the room goes on making «?», a step a frame)
    const open = await take(page, SPAN * 2, FRAMES);
    await over();
    const withIt = await draws(page);
    await tapText(page, /^Поехали$/);
    await expect.poll(has(page, "Поехали"), { timeout: 15_000 }).toBe(false);
    await settle(page);
    return { open, over: withIt - (await draws(page)) };
  },
  "room-rules-entry": async (page) => {
    await nearRoom(page, true);
    await markAtOpening(page, 2);
    await go(page, "room");
    await expect.poll(() => opened(page), { timeout: 60_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    await settle(page);
    const withIt = await draws(page);
    await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
    await expect.poll(has(page, "Дальше"), { timeout: 10_000 }).toBe(false);
    await settle(page);
    return { open, over: withIt - (await draws(page)) };
  },
  "room-rules-help": async (page) => {
    await inRoom(page);
    const alone = await draws(page);
    await markAtOpening(page);
    await tapLabel(page, "help");
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "room-rules-page": async (page) => {
    await inRoom(page);
    const alone = await draws(page);
    await tapLabel(page, "help");
    await expect.poll(has(page, "Дальше"), { timeout: 10_000 }).toBe(true);
    await settle(page);
    await markAtOpening(page);
    await tapText(page, /^Дальше$/);
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "prize-super": (page) => prize(page, "superPrize"),
  "prize-full": (page) => prize(page, "fullAccess"),
  shop: (page) => wallet(page, "triesChip", "shop"),
  withdraw: (page) => wallet(page, "starsChip", "withdraw", { stars: 40, withdraw: withdrawBody({ state: "run", left: 12 * 86400, min: 500 }) }),
  // a win, or the window's first day: other sums, other lines
  "withdraw-later": (page) => wallet(page, "starsChip", "withdraw", { stars: 40 }, { stars: 165, withdraw: withdrawBody({ state: "run", left: 21 * 86400, min: 500 }) }),
  "sapper-shop": async (page) => {
    await sapper(page);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("shop")?.made === true), { timeout: 60_000, message: "the shop is made ahead" }).toBe(true);
    await tapText(page, /^Сапёр$/);
    await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
    await play(page);
    await madeAhead(page);
    const alone = await draws(page);
    await markAtOpening(page);
    await tapLabel(page, "triesChip");
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    return { open, over: (await draws(page)) - alone };
  },
  "streak-gift": streakGift,
  "economy-set": (page) => editorSheet(page, /^НАСТРОЙКИ$/, /^ВСТАВИТЬ НАБОР$/),
  "reels-save": (page) => editorSheet(page, /^БАРАБАНЫ$/, /^СОХРАНИТЬ$/, async () => {
    await tapText(page, /^ЛИМИТЫ$/);
    await expect.poll(() => shows(page, /^Барабаны для игроков$/), { timeout: 15_000 }).toBe(true);
    await settle(page);
    const line = (await texts(page)).find((t) => t.text === "Барабаны для игроков")!;
    // the switch at the end of the line: something to save, once the server has judged it (CI 2026-12-24: «СОХРАНИТЬ» was pressed while off)
    const judged = page.waitForResponse((r) => r.url().endsWith("/reels/check"));
    await page.mouse.click(300, line.y + line.h / 2);
    await judged;
    await settle(page);
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, 5000);
  }),
  "peek-studio": async (page) => {
    await install(page);
    await adminServer(page);
    await peekServer(page);
    await openGame(page);
    await homeAtRest(page);
    await openStudio(page, async () => {
      if (CPU) await slowCpu(page, CPU);
      await markAtOpening(page);
    });
    await expect.poll(() => opened(page), { timeout: 10_000 }).toBe(true);
    const open = await take(page, SPAN, FRAMES);
    await mark(page);
    return { open, over: (await take(page, 350)).drawsMax };
  },
};

// The lag of December 2026 that several fixes of the frames' work did not cure: the scene under the window let the picture stand (4 frames a
// second), while the loop went on ticking 60 times a second with 2 ms of work, so everything timed here looked perfect.
test("«КАК ИГРАТЬ» is drawn all the time it is on the screen", async ({ page }) => {
  await sapper(page);
  await markAtOpening(page, 2);
  await tapText(page, /^Сапёр$/);
  await expect.poll(() => opened(page), { timeout: 30_000 }).toBe(true);
  const stands = await take(page, STANDS);
  await mark(page);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  const falls = await take(page, FALLS);
  expect(stands.frames, "the loop ticked").toBeGreaterThan(10);
  expect.soft(stands.stoodMs, "ms the picture stood while the window rises and stands").toBeLessThanOrEqual(STOOD_MS);
  expect.soft(falls.stoodMs, "ms the picture stood while the window falls").toBeLessThanOrEqual(STOOD_MS);
  // and with the window gone the field lives by itself (owner 2026-12-24), drawn 30 times a second between its jumps (the phone's heat)
  await expect.poll(() => page.evaluate(() => {
    const p = (window as unknown as { __probe: Probe }).__probe;
    return p.hook("sapper")?.living ? p.pace().fps : 0;
  }), { timeout: 20_000, intervals: [30], message: "the field lives after the window, at the idle pace between its jumps" }).toBe(30);
});

// The race of 2026-12-22: a player quick to enter on a slow net. The win pictures came while the scene did, and the window sent them to the
// graphics card in its own first frames; and the home, thinking that it rested, built the secret room under the standing window.
test("«КАК ИГРАТЬ» for a quick player on a slow net: nothing is made or sent under it", async ({ page }) => {
  let come!: () => void;
  const net = new Promise<void>((r) => (come = r));
  // (the shop's too: the home fetches them right behind, and they came under the window, CI 2026-12-25)
  await page.route(/\/assets\/(win|shop)\//, async (r) => {
    await net;
    await r.continue();
  });
  await sapper(page, {}, home);
  await markAtOpening(page, 2);
  await tapText(page, /^Сапёр$/);
  await page.waitForTimeout(1500);
  come();
  await expect.poll(() => opened(page), { timeout: 30_000 }).toBe(true);
  // long enough for the home's «rest» (1.8 s without a touch, core/loop.ts) and what followed it
  const open = await take(page, 4000);
  expect.soft(open.uploads, `pictures sent under the window: ${open.uploadList.join(" ")}`).toBe(0);
  expect.soft(open.canvases, "canvases made under the window").toBe(0);
});

// The big win's own sheet is held back: the reels run until it comes, and only then stop on what they give.
test("«Барабаны»: a rare show that comes before its pictures waits for them", DEMO, async ({ page }) => {
  let release = (): void => undefined;
  const held = new Promise<void>((done) => (release = done));
  await page.route(/assets\/reels\/grand-[^/]*\.webp$/, async (r) => {
    await held;
    await r.continue();
  });
  await reelsHome(page, 5);
  await tapLabel(page, "reels_sq");
  await expect.poll(async () => !!(await reels(page)) && (await quiet(page)), { timeout: 60_000 }).toBe(true);
  await tapLabel(page, "gem");
  await page.waitForTimeout(6000);
  const early = (await reels(page))!;
  expect(early, "the reels still run").toMatchObject({ made: false, still: false, big: false });
  release();
  await expect.poll(async () => (await reels(page))!.big, { timeout: 60_000, message: "the big win came with its pictures" }).toBe(true);
  expect((await reels(page))!.made).toBe(true);
});

// He goes while the reels still run: what the spin brought is not lost with it, it comes when he is back: a video by itself, a discount at a tap.
for (const [first, flag] of [[1, "film"], [2, "sale"]] as const)
  test(`«Барабаны»: what a left spin brought waits for the player: ${flag}`, DEMO, async ({ page }) => {
    await reelsScene(page, first);
    await tapLabel(page, "gem");
    await tapLabel(page, "back");
    await expect.poll(async () => !(await reels(page)) && (await quiet(page)), { timeout: 60_000, message: "the home is back" }).toBe(true);
    await settle(page);
    await tapLabel(page, "reels_sq");
    await expect.poll(async () => (await reels(page))?.board, { timeout: 60_000, message: "it waits for no press" }).toBe(flag === "film" ? null : "sale");
    if (flag === "sale") await tapBoard(page);
    await expect.poll(async () => (await reels(page))?.[flag], { timeout: 60_000, message: "it came" }).toBe(true);
  });

// Every result one after another by themselves: a win, a video that nobody chose about, the discount's stage, the gears after the fourth spin, the big win.
// The pictures of a rare show come with the spin that brings it (reelsSent.ts): once the reels stand nothing is sent, in none of the shows, to its end.
test("«Барабаны»: a row of spins makes nothing and sends nothing to the graphics card", DEMO, async ({ page }) => {
  await reelsScene(page, 0);
  await watchSent(page);
  await tapLabel(page, "fast");
  await mark(page);
  const from = Date.now();
  await tapLabel(page, "auto");
  await expect.poll(async () => (await reels(page))!.film, { timeout: 60_000, message: "the video opened" }).toBe(true);
  await expect.poll(async () => (await reels(page))!.film, { timeout: 60_000, message: "nobody chose: it goes to the chat" }).toBe(false);
  await expect.poll(async () => (await reels(page))!.sale, { timeout: 90_000, message: "the discount opened" }).toBe(true);
  // its stage stands: the cross asks, asked again by Back it stays; then it is closed
  await page.waitForTimeout(4000);
  // on a slow machine the curtain and the chests take longer than that
  await expect.poll(async () => (await reels(page))!.answers, { timeout: 60_000, message: "the discount's buttons answer" }).toBe(true);
  for (const button of ["close", "closeSale"]) {
    await tapLabel(page, button);
    await page.waitForTimeout(700);
  }
  await expect.poll(async () => (await reels(page))!.sale, { timeout: 30_000, message: "the discount closed" }).toBe(false);
  // fifty stars and the gears, the spin they are for, nothing, a thousand
  await expect.poll(async () => (await reels(page))!.catch, { timeout: 60_000, message: "the gears jumped out" }).toBe(true);
  await expect.poll(async () => (await reels(page))!.big, { timeout: 60_000, message: "the big win" }).toBe(true);
  await page.waitForTimeout(6000);
  const all = await take(page, Date.now() - from);
  const line = `canvases ${all.canvases}, sent ${all.uploads} (${all.uploadList.join(" ")}), draw calls at most ${all.drawsMax}`;
  console.log(`${line}; frames ${all.frames}, longest work ${all.jsMax} ms, over 16.7 ms ${all.jsOver16}, long tasks ${all.longMs} ms`);
  expect(all.frames, "frames were drawn").toBeGreaterThan(100);
  expect.soft(all.canvases, `${line}\ncanvases made while it is played`).toBe(0);
  const { standing, crowd } = await sent(page);
  expect.soft(standing, `${line}\npictures sent while the reels stand or a show is on`).toEqual([]);
  expect.soft(crowd, `${line}\npictures sent in one frame of the running reels`).toBeLessThanOrEqual(1);
  expect.soft(all.drawsMax, `${line}\ndraw calls of a frame`).toBeLessThanOrEqual(8);
});

// «Тапай, заводи»: tapped to the top, the storm, the dive into the stone. All of it is made with the scene.
test("«Барабаны»: winding the clockwork makes nothing and sends nothing to the graphics card", DEMO, async ({ page }) => {
  await reelsScene(page, 4);
  await mark(page);
  const from = Date.now();
  await tapLabel(page, "gem");
  const { width, height } = page.viewportSize()!;
  // a finger that drums on the reels until they stand
  await expect.poll(async () => {
    await page.mouse.click(width / 2, height * 0.4);
    return (await reels(page))!.still && Date.now() - from > 3000;
  }, { timeout: 60_000, intervals: [100], message: "the reels stand" }).toBe(true);
  const all = await take(page, Date.now() - from);
  const line = `canvases ${all.canvases}, sent ${all.uploads} (${all.uploadList.join(" ")}), draw calls at most ${all.drawsMax}`;
  console.log(`${line}; frames ${all.frames}, longest work ${all.jsMax} ms, over 16.7 ms ${all.jsOver16}`);
  expect(all.frames, "frames were drawn").toBeGreaterThan(30);
  expect.soft(all.canvases, `${line}\ncanvases made while it is wound`).toBe(0);
  expect.soft(all.uploads, `${line}\npictures sent while it is wound`).toBe(0);
  expect.soft(all.drawsMax, `${line}\ndraw calls of a frame`).toBeLessThanOrEqual(8);
});

// The race of 2026-12-23: the home builds its second slide a moment after the slide's pictures come, wherever the player is by then.
test("the home's second slide whose pictures come late: not built under «КАК ИГРАТЬ», but once the player is back", async ({ page }) => {
  let come!: () => void;
  const net = new Promise<void>((r) => (come = r));
  await page.route(/\/assets\/night\//, async (r) => {
    await net;
    await r.continue();
  });
  const slide = () => page.evaluate(() => !!((window as unknown as { __probe: Probe }).__probe.hook("homeRects") as { keyTag?: unknown } | undefined)?.keyTag);
  await sapper(page, {}, home);
  await tapText(page, /^Сапёр$/);
  await expect.poll(has(page, "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => quiet(page), { timeout: 20_000 }).toBe(true);
  await mark(page);
  come();
  const open = await take(page, 4000);
  expect.soft(open.canvases, "canvases made under the window").toBe(0);
  expect(await slide(), "the slide waits for the home").toBe(false);
  await backHome(page);
  await expect.poll(slide, { timeout: 20_000, message: "the slide is built once the player is home" }).toBe(true);
});

// A gift of «Сапёр», or of a play before a reload, waits for its window on the home (`onCard` above).
test("a gift whose window waits: its pictures leave the card with the home, come back with the player, and go once the window is closed", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ held: false, cards: [], streak_days: 3, streak_gift: { kind: "try", amount: 1 } })));
  const back = () => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  const pictures = (on: boolean, when: string) => expect.poll(() => onCard(page, "streak"), { timeout: 30_000, message: `the gifts' pictures on the card ${when}` }).toBe(on);
  await openGame(page);
  await expect.poll(() => isReady(page), { timeout: 60_000 }).toBe(true);
  await pictures(true, "while their window is made");
  await go(page, "profile");
  await pictures(false, "over another screen");
  await back();
  await expect.poll(has(page, "Забрать"), { timeout: 60_000, message: "the gift's window" }).toBe(true);
  expect(await onCard(page, "streak"), "the gifts' pictures on the card in their window").toBe(true);
  await back();
  await pictures(false, "once the window is closed");
});

for (const o of OPENINGS) {
  test(opening(o.id), o.id.startsWith("reels-") ? DEMO : {}, async ({ page }) => {
    const { open, over } = await DRIVERS[o.id](page);
    const line = `${o.id}: canvases ${open.canvases} (${open.canvasMp} MP), sent ${open.uploads} (${open.uploadMp} MP: ${open.uploadList.join(" ")}), draw calls over the screen ${over}, the picture stood ${open.stoodMs} ms`;
    console.log(line + (CPU ? `; ×${CPU}: frames ${open.frames}, longest ${open.jsMax} ms, over 16.7 ms: ${open.jsOver16}, longest gap ${open.gapMax} ms, long tasks ${open.longMs} ms` : ""));
    expect(open.frames, "frames were drawn while it opened").toBeGreaterThanOrEqual(FRAMES);
    if ("covers" in o) expect.soft(open.stoodMs, `${line}\nms the picture under it rested: it is drawn on though nobody sees it`).toBeGreaterThan(STOOD_MS);
    else expect.soft(open.stoodMs, `${line}\nms the picture stood while it opens: the scene under it rests (core/loop.ts keepDrawn)`).toBeLessThanOrEqual(STOOD_MS);
    expect.soft(open.canvases, `${line}\ncanvases made while it opens: a picture baked or a text drawn at the tap. Make it ahead (src/core/ahead.ts)`).toBeLessThanOrEqual(o.budget.canvases);
    expect.soft(open.uploadPx, `${line}\npixels sent to the graphics card while it opens: send them ahead (warm) and keep them through park`).toBeLessThanOrEqual(Math.round(o.budget.uploadMp * 1e6));
    if (!o.budget.uploadMp) expect.soft(open.uploads, `${line}\npictures sent to the graphics card while it opens`).toBe(0);
    if (CPU) expect.soft(open.jsOver16, `${line}\nframes over 16.7 ms while it opens, the processor ×${CPU} slower: ${JSON.stringify(open.worst)}`).toBeLessThanOrEqual(o.budget.slowFrames);
    expect.soft(over, `${line}\ndraw calls it adds to the screen under it`).toBeLessThanOrEqual(o.budget.draws);
  });
}
