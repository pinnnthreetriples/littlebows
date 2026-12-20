// The home's winners ticker shows the server's feed of the latest wins (`wins_feed` of /api/state) and nothing else:
// fewer than 5 lines, or no field (an older server), and there is no ticker at all; the demo has its own feed.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, installTelegram, mockServer, stateBody } from "../bot/tg";
import { open, settle, texts } from "./helpers";

type Win = { who: string; kind: string; n: number };
/** the ticker's lines on the screen: each is its own labels (the name, the hiding asterisks, the prize) read in a row,
 *  the asterisks glued to the name, the prize after a space; with the size of its letters on the screen */
const lines = async (page: Page): Promise<{ text: string; px: number }[]> => {
  // read in one go: the ticker moves between two reads
  const { rows, shown } = await page.evaluate(() => {
    type Node = { label?: string; text?: string; visible: boolean; children?: Node[]; getBounds: () => { x: number; y: number } };
    type Probe = { stage(): Node; texts(): { text: string; x: number; y: number; px: number; off: boolean }[] };
    const probe = (window as unknown as { __probe: Probe }).__probe;
    const out: { text: string; x: number; y: number }[][] = [];
    const walk = (c: Node): void => {
      if (!c.visible) return;
      if (c.label === "feedLine") {
        out.push((c.children ?? []).filter((k) => typeof k.text === "string").map((k) => {
          const b = k.getBounds();
          return { text: k.text as string, x: Math.round(b.x), y: Math.round(b.y) };
        }));
        return;
      }
      (c.children ?? []).forEach(walk);
    };
    walk(probe.stage());
    return { rows: out, shown: probe.texts().filter((t) => !t.off) };
  });
  return rows
    .map((parts) => {
      const on = parts.map((p) => shown.find((t) => t.text === p.text && Math.abs(t.x - p.x) <= 2 && Math.abs(t.y - p.y) <= 2));
      if (on.some((t) => !t)) return null;
      const text = parts.map((p, i) => (i && !/^\*+$/.test(p.text) ? " " : "") + p.text).join("");
      return { text, px: Math.min(...on.map((t) => t?.px ?? 0)) };
    })
    .filter((l): l is { text: string; px: number } => l !== null);
};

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
  // the home's parts come in once the loading screen is off the page
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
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
  const allowed = [/^Зи\*\*\* \+3 видео$/, /^Кр\*\*\* скидка 20%$/, /^Игрок \+2 попытки$/, /^Бо\*\*\* \+1 ключ$/, /^Ля\*\*\* \+50 ★$/, /^Ни\*\*\* \+10 видео$/];
  for (const s of seen) expect(allowed.some((re) => re.test(s.replace(/\u00A0/g, " "))), `a made-up line: ${s}`).toBe(true);
});

test("the demo shows its own feed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await open(page, "q=low")).toEqual([]);
  expect((await lines(page)).length).toBeGreaterThan(0);
});
