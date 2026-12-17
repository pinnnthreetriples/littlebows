// The deck's choice refused by the server (contract C6, row "Deck commit refused with a status (e.g. 409 TOO_LATE)"):
// the server's message is shown with the exit buttons, the state is read again, no endless retry.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, texts, toasts, watch } from "./tg";

/** the facing card of the deck on a 390×844 screen (as tests/e2e/deck.spec.ts) */
const CARD = { x: 195, y: 425 };
const TOO_LATE = { error: "TOO_LATE", message: "Время на выбор вышло, видео уже в чате." };
const counter = async (page: Page) => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).find((t) => /^\d+ \/ \d+$/.test(t)) ?? "";

async function swipe(page: Page, dx: number): Promise<void> {
  await page.mouse.move(CARD.x, CARD.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(CARD.x + (dx * i) / 12, CARD.y + i);
    await page.waitForTimeout(40);
  }
  await page.mouse.up();
}

test("409 TOO_LATE on the deck's choice: the server's message is shown, state read again, no endless retry", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  // a deck left undecided (3 videos): the home opens it by itself
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await page.route("**/api/play/choose", (r) => json(r, TOO_LATE, 409));
  await openGame(page);
  await home(page);
  await expect.poll(() => counter(page), { timeout: 40_000 }).toBe("1 / 3");
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПРОДАТЬ"), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  // every card decided (sold, kept, sold); the summary then sends the choice
  for (const [i, dx] of [-150, 150, -150].entries()) {
    // the next card takes the finger once the last one has flown off: swipe again if it did not take it
    for (let n = 0; n < 3 && w.count("/api/play/choose") === 0 && (await counter(page)) === `${i + 1} / 3`; n++) {
      await swipe(page, dx);
      await page.waitForTimeout(1500);
    }
  }
  await expect.poll(() => w.count("/api/play/choose"), { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  const sent = w.of("/api/play/choose")[0].at;
  const stateSince = () => w.of("/api/state").filter((h) => h.at >= sent).length;
  // the message: on the canvas (the probe's texts) or in the page's toast
  const shown = async () => [...(await texts(page)).map((t) => t.text.replace(/\s+/g, " ")), ...(await toasts(page))].join(" | ");
  await expect.poll(shown, { timeout: 15_000 }).toContain(TOO_LATE.message);
  await expect.poll(stateSince, { timeout: 10_000, message: "/api/state read again after the refusal" }).toBeGreaterThan(0);
  const asked = w.count("/api/play/choose");
  // measures that the refusal is not retried by itself: a fixed wait on purpose
  await page.waitForTimeout(5_000);
  expect(w.count("/api/play/choose"), "no endless retry of a refused choice").toBe(asked);
});
