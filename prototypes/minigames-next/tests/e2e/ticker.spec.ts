// The home's winners ticker shows the server's feed of the latest wins (`wins_feed` of /api/state) and nothing else:
// fewer than 5 lines, or no field (an older server), and there is no ticker at all; the demo has its own feed.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, installTelegram, mockServer, stateBody } from "../bot/tg";
import { open, settle, texts } from "./helpers";

type Win = { who: string; kind: string; n: number };
/** a line of the ticker: «who: what» of any prize kind (the player's other texts on the home have no colon) */
const LINE = /^.+: .*(видео|попыт|скидка|ключ|★)/;
const lines = async (page: Page) => (await texts(page)).filter((t) => LINE.test(t.text) && !t.off);

const FEED: Win[] = [
  { who: "Зи***", kind: "videos", n: 3 }, { who: "Кр***", kind: "discount", n: 20 }, { who: "", kind: "tries", n: 2 },
  { who: "Бо***", kind: "keys", n: 1 }, { who: "Ля***", kind: "stars", n: 50 }, { who: "Ни***", kind: "videos", n: 10 },
];

/** the page opened the way the bot does, not as the demo: the server is mocked, its state with the given feed field */
async function openServed(page: Page, feed: Win[] | undefined): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await installTelegram(page);
  await mockServer(page, { ...stateBody(), ...(feed === undefined ? {} : { wins_feed: feed }) } as ReturnType<typeof stateBody>);
  await page.goto(`index.html${QUERY}${HASH}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
  await settle(page);
}

test("no wins_feed in the state: no ticker, nothing made up", async ({ page }) => {
  await openServed(page, undefined);
  expect(await lines(page)).toEqual([]);
  expect((await texts(page)).some((t) => /Последние выигрыши/.test(t.text) && !t.off)).toBe(false);
});

test("fewer than 5 lines: no ticker", async ({ page }) => {
  await openServed(page, FEED.slice(0, 4));
  expect(await lines(page)).toEqual([]);
});

test("5 lines or more: the ticker's texts are only the feed's", async ({ page }) => {
  await openServed(page, FEED);
  const seen = new Set<string>();
  // the run moves: look a few times over its lap
  for (let i = 0; i < 8; i++) {
    for (const t of await lines(page)) {
      seen.add(t.text);
      expect(t.px, `${t.text}: the size on the screen`).toBeGreaterThanOrEqual(12);
    }
    await page.waitForTimeout(700);
  }
  expect(seen.size, "lines seen").toBeGreaterThan(0);
  const allowed = [/^Зи\*\*\*: 3 видео$/, /^Кр\*\*\*: скидка 20%$/, /^Игрок: 2 попытки$/, /^Бо\*\*\*: 1 ключ$/, /^Ля\*\*\*: \+50 ★ в секретной комнате$/, /^Ни\*\*\*: 10 видео$/];
  for (const s of seen) expect(allowed.some((re) => re.test(s.replace(/\u00A0/g, " "))), `a made-up line: ${s}`).toBe(true);
});

test("the demo shows its own feed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await open(page, "q=low")).toEqual([]);
  expect((await lines(page)).length).toBeGreaterThan(0);
});
