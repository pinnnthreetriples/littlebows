// The home's discount plate (owner 2026-12-15: «плашка Скидка -50% наезжает на колесо, на билет, на двери в комнату …
// должна быть та, которую он реально выиграл»; later «снова поехала и стала кривой»).
//   - Room: on every window size, with each word on the ticket (free / ×N / buy) and with no discount at all, the plate
//     (without it: the game cards that take its place) keeps at least `comp.gap` (12 px) from the wheel's rim, the ticket, its
//     tag, all through the ticket's hop (the home's `homeRects` probe: rectangles round what
//     is drawn). The game cards wear their «СКОРО» tag inside their frame.
//   - Look: on every window size the tag, the clock's pill and the arrow stand on one horizontal axis (±1 px), the title and
//     its ONE plain line share a left edge (±1 px), the line is at least 12 px and never squeezed, the pill is as wide at
//     every second of the clock (digits in cells of one width).
//   - Data: the plate, the «ЛИЧНАЯ СКИДКА» sheet and the tag in it show the player's own discount (demo: ?disc=N,
//     none without it, ?disct=N seconds left); one- and three-digit percents fit without squeezing under 0.8; a discount
//     won on the wheel shows at once if it is the bigger one; the plate goes when the time runs out.
import { test, expect, type Page } from "./fast";
import { HASH, QUERY, installTelegram, mockServer, stateBody } from "../bot/tg";
import { open, probe, settle, SIZES, texts, type TextReport } from "./helpers";
import { arrangeOf } from "../../src/core/layout";
import { grid } from "../../src/design/tokens";
import { homeLook } from "../../src/design/parts/home";


interface Box { x: number; y: number; w: number; h: number }
type Rects = Record<"wheel" | "ticket" | "tag" | "cards", Box> & Record<"plate", Box | null> & { k: number; plateParts: (Record<"tag" | "title" | "pill" | "chev", Box | null> & { origin: unknown }) | null };
/** the room between two boxes (negative: they overlap) */
const gap = (a: Box, b: Box) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
const rects = (page: Page) => probe<Rects>(page, "hook", "homeRects");

const TICKETS: [string, string][] = [["free", "&disc=50"], ["×N", "&disc=50&free=0&tr=3"], ["buy", "&disc=50&free=0&tr=0&bal=0"], ["no discount", ""]];
for (const [w, h] of SIZES)
  for (const [name, q] of TICKETS)
    test(`plate room ${w}x${h} ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page, `q=low&keys=2${q}`);
      const bad: string[] = [];
      // ten moments over the ticket's hop (3.6 s)
      for (let i = 0; i < 10; i++) {
        await probe(page, "freeze", 33_000 + i * 360);
        await page.waitForTimeout(400);
        const r = await rects(page);
        expect(!!r.plate, "the plate is there with a discount, not without").toBe(q.includes("disc="));
        const under = r.plate ?? r.cards;
        for (const part of ["wheel", "ticket", "tag"] as const) {
          const g = gap(under, r[part]!);
          if (g < homeLook.comp.gap) bad.push(`${r.plate ? "plate" : "cards"} – ${part}: ${g.toFixed(1)} px @${i}`);
        }
        if (r.plate && gap(r.plate, r.cards) < grid.step) bad.push(`plate – cards: ${gap(r.plate, r.cards).toFixed(1)} px @${i}`);
      }
      await probe(page, "freeze", null);
      expect(errors, "page errors").toEqual([]);
      expect(bad, "parts closer to the plate than comp.gap").toEqual([]);
    });

/** the plate's title: «Скидка −50%», in the narrow panel beside the wheel «−50%» alone (its clock and arrow stay, the letters stay large) */
const titleIn = (w: number, h: number, pct: number) => new RegExp(arrangeOf(w, h) === "split" ? `^(Скидка )?−${pct}%$` : `^Скидка −${pct}%$`);
const mid = (b: Box) => b.y + b.h / 2;
for (const [w, h] of SIZES)
  test(`plate look ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&keys=2&disc=50");
    // the tag swings: its box is measured at the moment it hangs straight
    await probe(page, "freeze", Math.round(homeLook.offerBar.tagPeriod * 13 * 1000));
    await page.waitForTimeout(400);
    const r = await rects(page);
    const p = r.plateParts!;
    expect(p, "the plate's parts").toBeTruthy();
    // the tag, the title (its origin is the line's middle; the bounds carry the picture's own padding), the clock's pill and
    // (where there is room) the arrow on one horizontal axis
    const o = p.origin as unknown as { title: { x: number; y: number } };
    const axis = [...[p.tag!, p.pill!, ...(p.chev ? [p.chev] : [])].map(mid), o.title.y];
    expect(Math.max(...axis) - Math.min(...axis), `centres of the tag, the pill, the arrow and the title: ${axis.map((a) => a.toFixed(1))}`).toBeLessThanOrEqual(1);
    const t = await texts(page);
    const title = find(t, titleIn(w, h, 50));
    expect(title, "the plate's title").toBeTruthy();
    expect(title!.squeeze, "the title squeezed").toBeGreaterThanOrEqual(0.8);
    // the clock's pill keeps its width as the digits change
    const before = p.pill!.w;
    await probe(page, "freeze", 33_000 + 1000 * 7);
    await page.waitForTimeout(400);
    expect(Math.abs((await rects(page)).plateParts!.pill!.w - before), "the pill breathes").toBeLessThanOrEqual(0.5);
    expect(errors, "page errors").toEqual([]);
  });

// The plate is the title alone (owner 2026-12-17: «"на покупку видео" удали»; the «ЛИЧНАЯ СКИДКА» window says what it is
// for): on every window size, with the winners ticker and without it, and whatever the server said of the scope.
const SERVED_FEED = [
  { who: "Зи***", kind: "videos", n: 3 }, { who: "Кр***", kind: "discount", n: 20 }, { who: "", kind: "tries", n: 2 },
  { who: "Бо***", kind: "keys", n: 1 }, { who: "Ля***", kind: "stars", n: 50 }, { who: "Ни***", kind: "videos", n: 10 },
];
const OFFER = { percent: 20, left: 5000, scope: "video", won: true, options: [], tip: null, videos_url: "" };
const { scope: _scope, ...BARE } = OFFER;
const WAYS: [string, Record<string, unknown> | null, Record<string, unknown> | null][] = [
  ["demo, with the ticker", null, null],
  ["served, with the ticker", OFFER, { wins_feed: SERVED_FEED }],
  ["served, no ticker", OFFER, {}],
  ["served, no scope, no ticker", BARE, {}],
  ["served, no scope, with the ticker", BARE, { wins_feed: SERVED_FEED }],
];
for (const [w, h] of SIZES)
  for (const [name, offer, extra] of WAYS)
    test(`the plate is its title alone ${w}x${h} ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      let errors: string[] = [];
      if (!offer) errors = await open(page, "q=low&disc=20&disct=5000");
      else {
        page.on("pageerror", (e) => errors.push(String(e)));
        await installTelegram(page);
        await mockServer(page, { ...stateBody({ offer }), ...extra } as ReturnType<typeof stateBody>);
        await page.goto(`index.html${QUERY}${HASH}`);
        await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
        // the home's parts come in once the loading screen is off the page
        await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
        await settle(page);
      }
      const t = await texts(page);
      expect(find(t, titleIn(w, h, 20)), "the plate's title").toBeTruthy();
      expect(find(t, /покупк/), "no second line").toBeFalsy();
      expect(errors, "page errors").toEqual([]);
    });

// (the coupon's window, `&coupon`: a plain discount comes as three chests, with no prices in the win window)
// Prices in the Mini App are in stars (owner 2026-12-16): the window of a won discount shows the shop's price of the picked
// count (the demo's 80 ★ a video, 3 picked) struck out and with the discount taken off, and no dollar sign anywhere.
for (const [w, h] of [[320, 480], [390, 844]] as const)
  test(`the discount window's prices are in stars ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    // ?show opens the window without a spin (no win is credited): the 25 % is given as held, so the window has its price
    expect(await open(page, "q=low&show=2&to=2&disc=25&coupon")).toEqual([]);
    await expect.poll(async () => !!find(await texts(page), /^Купить$/), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(3500);
    const t = (await texts(page)).filter((x) => !x.off);
    expect(find(t, /^240$/), "the old price, 3 × 80").toBeTruthy();
    expect(find(t, /^180$/), "the new price, 25 % off").toBeTruthy();
    expect(t.filter((x) => /[$€£]|USD/.test(x.text)).map((x) => x.text), "no currency but stars").toEqual([]);
  });

const find = (t: TextReport[], re: RegExp) => t.find((x) => re.test(x.text) && !x.off);
/** the text once it is there: the home's and the sheet's parts come in one after another, on a busy machine for seconds */
async function come(page: Page, re: RegExp, what: string): Promise<TextReport> {
  let t: TextReport | undefined;
  await expect.poll(async () => !!(t = find(await texts(page), re)), { timeout: 20_000, message: what }).toBe(true);
  return t!;
}
const tapText = async (page: Page, re: RegExp) => {
  let t = find(await texts(page), re);
  if (!t) throw new Error(`no text ${re}`);
  // the plate may lie below the fold of a low window (the first screen belongs to the wheel): the home scrolls to it
  const vh = page.viewportSize()!.height;
  for (let i = 0; i < 8 && t.y + t.h > vh; i++) {
    await page.mouse.move(vh / 2, vh / 2);
    await page.mouse.wheel(0, vh / 2);
    await page.waitForTimeout(600);
    t = find(await texts(page), re)!;
  }
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
};

test("the plate shows the player's discount; none, no plate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // without ?disc the demo player has no discount: no plate until one is won
  expect(await open(page, "q=low")).toEqual([]);
  expect((await texts(page)).filter((x) => /^Скидка/.test(x.text)), "no plate by default").toEqual([]);
  await open(page, "q=low&disc=25");
  await come(page, /^Скидка −25%$/, "the plate");
  await settle(page);
  const t = await texts(page);
  // the title alone (the exact condition is in the «ЛИЧНАЯ СКИДКА» sheet)
  expect(t.filter((x) => /покупк/.test(x.text) && !x.off).map((x) => x.text)).toEqual([]);
  // (the winners ticker's «скидка 50%», its win apart from the name, is another player's win, not the player's own discount)
  expect(find(t.filter((x) => !/^скидка\s\d+%$/.test(x.text)), /50%/), "no other percent anywhere").toBeFalsy();
  await open(page, "q=low&disc=0");
  expect((await texts(page)).filter((x) => /Скидка|покупк/.test(x.text)), "no plate without a discount").toEqual([]);
});

for (const pct of [5, 25, 100])
  for (const [w, h] of [[320, 480], [390, 844]] as const)
    test(`-${pct}% fits the plate and the sheet's tag ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      expect(await open(page, `q=low&disc=${pct}`)).toEqual([]);
      const title = await come(page, new RegExp(`^Скидка −${pct}%$`), "the plate's title");
      expect(title.squeeze, "the plate's title squeezed").toBeGreaterThanOrEqual(0.8);
      await settle(page);
      await tapText(page, /^Скидка/);
      await come(page, /^Личная скидка$/i, "the sheet");
      const tag = await come(page, new RegExp(`^[\u2212-]${pct}%$`), "the sheet's tag");
      expect(tag.squeeze, "the sheet's tag squeezed").toBeGreaterThanOrEqual(0.8);
    });

/** into the game, one spin (the demo lands on sector `to`), the win window closed, back home */
/** `atWin`: called while the win window is open */
async function spinHome(page: Page, atWin?: () => Promise<void>): Promise<void> {
  const depth = () => probe<number>(page, "depth");
  await page.mouse.click(195, 376);
  await expect.poll(depth, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(2000);
  await page.mouse.click(195, 393);
  await expect.poll(depth, { timeout: 30_000 }).toBe(3);
  await page.waitForTimeout(1500);
  await atWin?.();
  await probe(page, "back");
  await expect.poll(depth, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(1500);
  // the game keeps the player till the win window has left (scenes/home.ts backFromGame), then a Back takes: pressed until it does
  await expect.poll(async () => {
    if ((await depth()) > 1) await probe(page, "back");
    return depth();
  }, { timeout: 10_000 }).toBe(1);
}

for (const [had, won, shown] of [[10, 25, 25], [50, 25, 50], [0, 25, 25]] as const)
  test(`a ${won}% coupon won on the wheel, ${had}% held → the plate says ${shown}%`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // the demo's sector 2 gives 25 % off, here as the coupon: only that one is kept and shown on the plate
    const errors = await open(page, `q=low&tr=5&to=2&disc=${had}&coupon`);
    // the win window: with a bigger discount in hand the prices are that one's, and the row over the counts says so
    const row = shown > won ? `Цены с твоей −${shown}%` : "Сколько видео?";
    await spinHome(page, () => expect.poll(async () => !!(await texts(page)).find((x) => x.text === row), { timeout: 10_000 }).toBe(true));
    await expect.poll(async () => find(await texts(page), /^Скидка −\d+%$/)?.text, { timeout: 10_000 }).toBe(`Скидка −${shown}%`);
    expect(errors).toEqual([]);
  });

test("the plate goes when the discount's time runs out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Jump past expiry once the home is ready. Loading also consumes time on the accelerated clock.
  const errors = await open(page, "q=low&disc=30&disct=3600");
  await come(page, /^Скидка −30%$/, "the plate first");
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() + 3_600_000;
  });
  await expect.poll(async () => !!find(await texts(page), /^Скидка −30%$/), { timeout: 10_000 }).toBe(false);
  expect((await texts(page)).filter((x) => /Скидка/.test(x.text))).toEqual([]);
  expect(errors).toEqual([]);
});
