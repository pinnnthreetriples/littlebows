// «Барабаны» in the page against a made-up server. The bot's build has not got the scene yet, so it is the build that has (demo.ts), opened inside a
// fake Telegram without `?demo`: it talks to the server as the bot's own does.
import { expect, type Page } from "@playwright/test";
import { demo } from "./demo";
import { reelsList } from "./reels";
import { HASH, home, installTelegram, json, mockServer, stateBody, tapLabel } from "./tg";

export interface Report { busy: boolean; film: boolean; sale: boolean; answers: boolean; stars: number; wallet: number }
interface Probe { busy(): boolean; hook(n: string): Report | undefined }
/** what the scene says of itself; undefined: it is not there */
export const reels = (page: Page): Promise<Report | undefined> => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("reels"));
export const until = (page: Page, what: (r: Report) => boolean, message: string): Promise<void> =>
  expect.poll(async () => what((await reels(page))!), { timeout: 60_000, message }).toBe(true);

/** The player's numbers as the server has them, and what waits for him: a test changes both, the state and the list say the same. */
export async function server(page: Page, has: { tries: number; stars: number; keys: number }, waits: Record<string, unknown>[] = []): Promise<void> {
  await installTelegram(page);
  await mockServer(page, stateBody({ reels: true }));
  await page.route("**/api/state", (r) => json(r, stateBody({ reels: true, reelsWaits: waits.length > 0, free: false, tries: has.tries, wallet: { play: 0, out: has.stars }, keys: has.keys })));
  await page.route("**/api/reels", (r) => json(r, reelsList({ waits })));
}
/** From the start to the reels, by their card on the home. */
export async function enter(page: Page): Promise<void> {
  await page.goto(`${await demo()}${HASH}`);
  await home(page);
  await tapLabel(page, "reels_sq");
  await expect.poll(async () => !!(await reels(page)) && !(await page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.busy())), { timeout: 60_000, message: "the reels are on the screen" }).toBe(true);
}
