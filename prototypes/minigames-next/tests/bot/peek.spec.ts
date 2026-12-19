// The blurred preview on the deck's cards (owner 2026-12-19): only a single won video shows its piece; two and more are
// dealt without one, so their pieces are never even asked for.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, texts } from "./tg";

const counter = async (page: Page) => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).find((t) => /^\d+ \/ \d+$/.test(t)) ?? "";
const piece = (n: number) => `/media/peeks/piece-${n}.webp`;

/** an undecided deck of `n` cards, each with a piece: the home opens it by itself. Returns the pieces asked for. */
async function deckOf(page: Page, n: number): Promise<string[]> {
  const asked: string[] = [];
  page.on("request", (r) => new URL(r.url()).pathname.startsWith("/media/peeks/") && asked.push(new URL(r.url()).pathname));
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/media/peeks/**", (r) => r.fulfill({ status: 404, body: "" }));
  const cards = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Видео №${i + 1}`, peek: piece(i + 1) }));
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: n, product_name: `${n} видео`, cards })));
  await openGame(page);
  await home(page);
  await expect.poll(() => counter(page), { timeout: 40_000 }).toBe(`1 / ${n}`);
  // the pieces are asked for as the cards are dealt: a moment for a late one
  await page.waitForTimeout(2000);
  return asked;
}

test("a deck of three: no piece is asked for", async ({ page }) => {
  expect(await deckOf(page, 3)).toEqual([]);
});

test("a single video: its piece is asked for", async ({ page }) => {
  expect(await deckOf(page, 1)).toContain(piece(1));
});
