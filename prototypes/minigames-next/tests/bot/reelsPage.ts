// «Барабаны» in the page against a made-up server.
import { expect, type Page, type Route } from "@playwright/test";
import { reelsList } from "./reels";
import { home, installTelegram, json, mockServer, NO_TRIES, openGame, stateBody, tapLabel, tapText } from "./tg";

export interface Report { busy: boolean; still: boolean; made: boolean; board: string | null; coupon: boolean; stars: number; tickets: number; wallet: number; grid: string[][]; buyBtn?: boolean; demoBanner?: boolean; spinMode?: string; resultMode?: string; nextAction?: string }
interface Probe { busy(): boolean; hook(n: string): Report | undefined }
/** what the scene says of itself; undefined: it is not there */
export const reels = (page: Page): Promise<Report | undefined> => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("reels"));
export const until = (page: Page, what: (r: Report) => boolean, message: string): Promise<void> =>
  expect.poll(async () => what((await reels(page))!), { timeout: 60_000, message }).toBe(true);

/** what the red page of the three chests says of itself (games/chest/sale.ts: a discount, one won video), in any of the games; undefined: it is not there */
export interface Sale { state: string; title: string; bought: number; taken: number[]; looked: number[]; asking: boolean; canBuy: boolean; cross: { x: number; y: number } | null; tags: { x: number; y: number; shown: boolean }[]; buttons: { word: string }[] }
export const sale = (page: Page): Promise<Sale | undefined> => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): Sale | undefined } }).__probe.hook("sale"));
export const saleStands = (page: Page): Promise<void> => expect.poll(async () => !!(await sale(page)), { timeout: 60_000, message: "the page of the discount" }).toBe(true);
export const readyToBuy = (page: Page) => expect.poll(async () => (await sale(page))?.canBuy, { timeout: 30_000, message: "the remaining chests can be bought" }).toBe(true);
/** The chest is opened by its price, to look in. Tapped again until it is: the page takes no tap while it comes in. */
export async function openChest(page: Page, i: number): Promise<void> {
  await saleStands(page);
  await expect(async () => {
    const s = (await sale(page))!;
    if (!s.looked.includes(i) && s.tags[i].shown) await page.mouse.click(s.tags[i].x, s.tags[i].y);
    await expect.poll(async () => (await sale(page))?.looked, { timeout: 3000 }).toContain(i);
  }).toPass({ timeout: 60_000 });
}
/** This one chest is opened, and the button buys it. */
export async function buyChest(page: Page, i: number): Promise<void> {
  await saleStands(page);
  const had = (await sale(page))!.bought;
  await openChest(page, i);
  await tapText(page, /^Забрать это$/, 60_000);
  await expect.poll(async () => (await sale(page))?.bought, { timeout: 60_000 }).toBe(had + 1);
}
/** The page is gone. */
export const saleGone = (page: Page): Promise<void> => expect.poll(async () => !!(await sale(page)), { timeout: 60_000, message: "the page of the chests is gone" }).toBe(false);
/** The chests of one won video on a server: the first is free, the two others cost 3 tries each, all the three can be sold for a key. What he has taken is remembered. */
export function videoChests(tries: () => number, offer?: object): (r: Route) => Promise<void> {
  let taken: number[] = [];
  return (r) => {
    const { action, chest, chests } = r.request().postDataJSON() as { action: string; chest: number | null; chests?: number[] };
    if (action === "sell") return json(r, { outcome: "sell", chest: null, keys: 1, tries: tries(), rest: null, taken: [], offer });
    if (action === "skip") return json(r, { outcome: "one", chest: taken[0] ?? null, keys: 0, tries: tries(), rest: "gone", taken });
    const want = chests ?? [chest!], cost = 3 * (want.length - (taken.length ? 0 : 1));
    if (tries() < cost) return json(r, NO_TRIES, 400);
    taken = [...taken, ...want].sort();
    return json(r, { outcome: "one", chest: taken[0], keys: 0, tries: tries() - cost, rest: taken.length === 3 ? "taken" : "held", taken, offer });
  };
}
/** The player's numbers as the server has them (`last`: the number of his newest spin), and what waits for him: a test changes both, the state and the list
 *  say the same. */
export async function server(page: Page, has: { tries: number; stars: number; keys: number; last?: string }, waits: Record<string, unknown>[] = [], first = false): Promise<void> {
  await installTelegram(page);
  // he has seen «КАК ИГРАТЬ» before, unless the test is about his first entry
  if (!first) await page.addInitScript(() => localStorage.setItem("lbReelsIntro.done", "1"));
  await mockServer(page, stateBody({ reels: true }));
  await page.route("**/api/state", (r) => json(r, stateBody({ reels: true, reelsWaits: waits.length > 0, free: false, tries: has.tries, wallet: { play: 0, out: has.stars }, keys: has.keys })));
  await page.route("**/api/reels", (r) => json(r, reelsList({ waits, last: has.last ?? null })));
}
/** From the start to the reels, by their card on the home. */
export async function enter(page: Page): Promise<void> {
  await openGame(page);
  await home(page);
  await enterAgain(page);
}
export async function enterAgain(page: Page): Promise<void> {
  await tapLabel(page, "reels_sq");
  await expect.poll(async () => !!(await reels(page)) && !(await page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.busy())), { timeout: 60_000, message: "the reels are on the screen" }).toBe(true);
}
/** The board that stands is answered by its button. It hears nothing in its first moments (design/parts/reelsStates.ts `deafS`), by the game's own clock,
 *  which a slow machine makes run behind: he taps again until it goes, as a player does. */
export async function tapBoard(page: Page, button: "boardMain" | "boardOther" = "boardMain"): Promise<void> {
  const says = async (): Promise<string | null | undefined> => (await reels(page))?.board, board = await says();
  expect(board, "a board stands").toBeTruthy();
  await expect(async () => {
    if ((await says()) !== board) return;
    await tapLabel(page, button);
    await expect.poll(says, { timeout: 3000, message: "the board is answered" }).not.toBe(board);
  }).toPass({ timeout: 60_000 });
}
/** A prize that came by itself waits for one tap on its board: it is given. */
export async function answerCall(page: Page, board: "sale" | "gears"): Promise<void> {
  await until(page, (r) => r.board === board, `the board calls: ${board}`);
  await tapBoard(page);
}
/** From now on: did the star on the console leap while the reels ran, did it leap when they stood? A win that is told too soon moves it. */
export async function watchStar(page: Page): Promise<() => Promise<{ running: boolean; standing: boolean }>> {
  await page.evaluate(() => {
    interface Node { label?: string; children?: Node[]; scale: { x: number }; texture?: unknown }
    const w = window as unknown as { __probe: Probe & { stage(): Node }; __star: { running: boolean; standing: boolean } };
    const find = (n: Node, label: string): Node | null => (n.label === label ? n : (n.children ?? []).reduce<Node | null>((got, c) => got ?? find(c, label), null));
    const pictures = find(w.__probe.stage(), "plate:stars")!.children!.filter((c) => c.texture), rest = pictures.map((c) => c.scale.x);
    w.__star = { running: false, standing: false };
    const look = (): void => {
      const r = w.__probe.hook("reels");
      if (r && pictures.some((c, i) => Math.abs(c.scale.x / rest[i] - 1) > 0.02)) w.__star[r.still ? "standing" : "running"] = true;
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.evaluate(() => (window as unknown as { __star: { running: boolean; standing: boolean } }).__star);
}
