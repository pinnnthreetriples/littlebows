// The deck's choice refused by the server (contract C6, row "Deck commit refused with a status (e.g. 409 TOO_LATE)"):
// the server's message is shown with the exit buttons, the state is read again, no endless retry.
import { test, expect, type Page } from "@playwright/test";
import { allFrames, backHome, home, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, tapText, texts, toasts, watch } from "./tg";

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

test("a card let go and swiped at once keeps its choice's tag: the way back does not wipe it", async ({ page }) => {
  await allFrames(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПРОДАТЬ"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  // the «sold» tag of every card, its lowest since the choice was made
  await page.evaluate(() => {
    type Card = { tags?: { s: { alpha: number } }; body?: unknown; children?: Card[] };
    const w = window as unknown as { __probe: { stage(): Card; hook(n: string): { sold: number } | undefined }; __tag: number[]; __seen: boolean };
    const cards: Card[] = [];
    const walk = (c: Card): void => (c.tags && c.body && cards.push(c), (c.children ?? []).forEach(walk));
    walk(w.__probe.stage());
    w.__tag = [];
    let since = 0;
    const look = (): void => {
      if (w.__probe.hook("deck")?.sold) {
        since ||= performance.now();
        w.__tag.push(Math.max(...cards.map((c) => c.tags!.s.alpha)));
      }
      w.__seen = since > 0 && performance.now() - since > 2000;
      if (!w.__seen) requestAnimationFrame(look);
    };
    look();
  });
  // a short drag to the right, let go: the card springs back; the finger takes it again on the way and flicks it left
  await page.mouse.move(CARD.x, CARD.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(CARD.x + 7 * i, CARD.y);
  await page.waitForTimeout(200);
  // the second gesture is made in the page: sent from here one by one, on a busy machine the card was back (0.5 s) before it was flicked
  await page.evaluate(async ({ x, y }) => {
    const cv = document.querySelector("canvas")!, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const send = (type: string, at: number, buttons: number): void =>
      void cv.dispatchEvent(new PointerEvent(type, { clientX: at, clientY: y, buttons, button: type === "pointermove" ? -1 : 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
    send("pointerup", x + 56, 0);
    await wait(30);
    send("pointermove", x, 0);
    send("pointerdown", x, 1);
    for (let i = 1; i <= 4; i++) {
      await wait(10);
      send("pointermove", x - 32 * i, 1);
    }
    send("pointerup", x - 128, 0);
  }, CARD);
  await page.mouse.up(); // the browser's own button, down since the first drag
  const tag = () => page.evaluate(() => (window as unknown as { __tag: number[] }).__tag);
  await page.waitForFunction(() => (window as unknown as { __seen: boolean }).__seen, null, { timeout: 15_000 });
  expect(Math.min(...(await tag())), "the sold card's tag stays lit").toBe(1);
});

// Chests left undecided open by themselves a moment after the start. A tap on the wheel in that moment paid for a spin whose prize was
// never shown: the old chests opened over it, and their choice went to the server for the new play.
test("a tap on the wheel right after the start does not spin over the chests that are about to open", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 3 }));
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await page.route("**/api/play", (r) => json(r, playBody({ play_id: 99 })));
  await openGame(page);
  await page.waitForFunction(() => "__probe" in window);
  const opened = async () => (await texts(page)).some((t) => t.text === "ПРОДАТЬ");
  for (let i = 0; i < 60 && !(await opened()); i++) {
    await page.mouse.click(195, 376);
    await page.waitForTimeout(150);
  }
  await expect.poll(opened, { timeout: 40_000, message: "the chests" }).toBe(true);
  expect(w.count("/api/play"), "no play while they are on their way").toBe(0);
});

// The deck's «В КОМНАТУ» ends the play in the room: the gift of the day opened there, over the room, and flew to a counter of the home.
test("the gift of the day waits while the deck leads on into the room, and opens on the home", async ({ page }) => {
  test.slow(); // a spin, its deck, the way into the room and back
  const state = stateBody({ tries: 0 }), w = watch(page);
  await installTelegram(page);
  await mockServer(page, state);
  await page.addInitScript(() => localStorage.setItem("lbRoom.found", "1"));
  await page.route("**/api/play", (r) => {
    // the gift's try is all the player has now
    state.tries.balance = 1;
    state.games[0].free_available = false;
    return json(r, playBody({ videos: 1, cards: [{ id: 1, name: "Видео №1", peek: null }], tries: 1, streak_bonus: 1, streak_days: 3, streak_gift: { kind: "try", amount: 1 } }));
  });
  await page.route("**/api/play/choose", (r) => json(r, { keys: (state.keys = 2) }));
  const sees = (re: RegExp) => async () => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(sees(/^Открыть( сундук)?$/i), { timeout: 60_000, message: "the win window" }).toBe(true);
  await tapText(page, /^Открыть( сундук)?$/i);
  await tapText(page, /^Продать$/i, 40_000);
  await tapText(page, /^В комнату$/i, 40_000);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("roomHub")), { timeout: 40_000, message: "the room" }).toBe(true);
  // measures that nothing opens over the room: a fixed wait on purpose
  await page.waitForTimeout(6000);
  expect(await sees(/^ДНИ ПОДРЯД$/)(), "the gift's window over the room").toBe(false);
  // one step back is the wheel: the gift's try can be spent there already (counted as none, the next spin would cost stars)
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(sees(/^1$/), { timeout: 20_000, message: "the try in the wheel's counter" }).toBe(true);
  await backHome(page);
  await expect.poll(sees(/^ДНИ ПОДРЯД$/), { timeout: 30_000, message: "the gift's window on the home" }).toBe(true);
  await tapText(page, /^Забрать$/);
  await expect.poll(sees(/^ДНИ ПОДРЯД$/), { timeout: 10_000 }).toBe(false);
  await expect.poll(sees(/^1$/), { timeout: 15_000, message: "the try is in its counter" }).toBe(true);
});
