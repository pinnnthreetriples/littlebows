// What the tests of the shop «ПОПЫТКИ» share: the ways to pay by their words, the shop opened with a wallet, the server that sells from the account.
import { expect, type Page } from "@playwright/test";
import { home, installTelegram, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, watch } from "./tg";
import type { TextReport } from "../e2e/helpers";

export const BUY = "/api/tries/buy";
export const OWN = /^Со счёта$/i, CRYPTO = /^Крипто$/i, STARS = /^Звёздами$/i, SURE = /^Купить$/i, LEFT = /^Останется$/i;
export const ONE = /^×\s?1$/, TEN = /^×\s?10$/, HUNDRED = /^×\s?100$/;
/** the price of ten tries (tg.ts PACKS) */
export const PRICE = 220;

const flat = (t: TextReport): string => t.text.replace(/\s+/g, " ").trim();
export const seen = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(flat(t)));
export const comes = (page: Page, re: RegExp) => expect.poll(() => seen(page, re), { timeout: 20_000, message: `${re} on the screen` }).toBe(true);
export const goes = (page: Page, re: RegExp) => expect.poll(() => seen(page, re), { timeout: 20_000, message: `${re} is gone` }).toBe(false);
/** the texts with a digit on the line of the word, after it */
export async function beside(page: Page, word: RegExp): Promise<string[]> {
  const all = (await texts(page)).filter((t) => !t.off).map((t) => ({ y: t.y + t.h / 2, x: t.x, text: flat(t) })), at = all.find((t) => word.test(t.text))!;
  return all.filter((t) => t.x > at.x && Math.abs(t.y - at.y) < 16 && /\d/.test(t.text)).map((t) => t.text);
}

export const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
export const invoices = async (page: Page) => (await tgCalls(page)).filter(([name]) => name === "openInvoice");
type Node = { label?: string; children?: Node[] };
/** how many containers with this label stand on the stage */
export const count = (page: Page, label: string) => page.evaluate((label) => {
  const seek = (n: Node): number => (n.label === label ? 1 : 0) + (n.children ?? []).reduce((a, k) => a + seek(k), 0);
  return seek((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
}, label);

export type State = ReturnType<typeof stateBody>;
type Over = NonNullable<Parameters<typeof stateBody>[0]>;
/** The shop stands open over the home; the ways to pay: the account, crypto and Telegram's stars, unless `methods` says otherwise. */
export async function shop(page: Page, wallet: { play: number; out: number }, { methods = ["cryptobot", "stars"], version, ...over }: Over & { methods?: string[]; version?: string } = {}): Promise<{ w: ReturnType<typeof watch>; state: State }> {
  const w = watch(page);
  await installTelegram(page, { version });
  const state = stateBody({ tries: 2, free: false, wallet, account: true, ...over });
  state.tries.methods = methods;
  await mockServer(page, state);
  await openGame(page);
  await home(page);
  await page.mouse.click(367, 37);
  await comes(page, HUNDRED);
  await settle(page);
  return { w, state };
}
/** from the shop to the page that asks once more, for ten tries */
export async function toSure(page: Page): Promise<void> {
  await tapText(page, TEN);
  await comes(page, OWN);
  await settle(page);
  await tapText(page, OWN);
  await comes(page, LEFT);
  await settle(page);
}
/** what the server took and gave */
export function sold(state: State, n: number, price: number): void {
  const play = Math.min(state.wallet.play, price);
  state.wallet.play -= play;
  state.wallet.out -= price - play;
  state.stars -= price;
  state.tries.balance += n;
}
/** The page comes back to the player: it reads the state again (not twice within 3 s, services/game/sync.ts `onReturn`). */
export async function returned(page: Page): Promise<void> {
  await page.waitForTimeout(3100);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}
