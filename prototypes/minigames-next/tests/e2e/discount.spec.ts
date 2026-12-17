// The home's discount plate (owner 2026-12-15: «плашка Скидка -50% наезжает на колесо, на билет, на двери в комнату …
// должна быть та, которую он реально выиграл»; later «снова поехала и стала кривой»).
//   - Room: on every window size, with each word on the ticket (free / ×N / buy) and with no discount at all, the plate
//     (without it: the game cards that take its place) keeps at least a grid step from the wheel's rim, the ticket, its
//     tag, the door and its key plate, all through the ticket's hop (the home's `homeRects` probe: rectangles round what
//     is drawn). The game cards wear their «СКОРО» tag inside their frame.
//   - Look: on every window size the tag, the clock's pill and the arrow stand on one horizontal axis (±1 px), the title and
//     its ONE plain line share a left edge (±1 px), the line is at least 12 px and never squeezed, the pill is as wide at
//     every second of the clock (digits in cells of one width).
//   - Data: the plate, the «ЛИЧНАЯ СКИДКА» sheet and the tag in it show the player's own discount (demo: ?disc=N,
//     ?disc=0 none, ?disct=N seconds left); one- and three-digit percents fit without squeezing under 0.8; a discount
//     won on the wheel shows at once if it is the bigger one; the plate goes when the time runs out.
import { test, expect, type Page } from "./fast";
import { HASH, QUERY, installTelegram, mockServer, stateBody } from "../bot/tg";
import { open, probe, settle, SIZES, texts, type TextReport } from "./helpers";
import { grid } from "../../src/design/tokens";
import ar from "../../src/i18n/ar";
import de from "../../src/i18n/de";
import en from "../../src/i18n/en";
import es from "../../src/i18n/es";
import fr from "../../src/i18n/fr";
import it from "../../src/i18n/it";
import nl from "../../src/i18n/nl";
import pl from "../../src/i18n/pl";
import pt from "../../src/i18n/pt";
import { ru } from "../../src/i18n/ru";
import tr from "../../src/i18n/tr";
import uk from "../../src/i18n/uk";
import { homeLook } from "../../src/design/parts/home";

const OP = homeLook.offerPlate;

interface Box { x: number; y: number; w: number; h: number }
type Rects = Record<"wheel" | "ticket" | "tag" | "cards", Box> & Record<"plate" | "door" | "keys", Box | null> & { k: number; plateParts: (Record<"tag" | "title" | "sub" | "pill" | "chev", Box | null> & { origin: unknown }) | null };
/** the room between two boxes (negative: they overlap) */
const gap = (a: Box, b: Box) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
const rects = (page: Page) => probe<Rects>(page, "hook", "homeRects");

const TICKETS: [string, string][] = [["free", ""], ["×N", "&free=0&tr=3"], ["buy", "&free=0&tr=0&bal=0"], ["no discount", "&disc=0"]];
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
        expect(!!r.plate, "the plate is there with a discount, not without").toBe(!q.includes("disc=0"));
        expect(r.door, "the door with its keys is on the home").not.toBeNull();
        const under = r.plate ?? r.cards;
        for (const part of ["wheel", "ticket", "tag", "door", "keys"] as const) {
          const g = gap(under, r[part]!);
          if (g < grid.step) bad.push(`${r.plate ? "plate" : "cards"} – ${part}: ${g.toFixed(1)} px @${i}`);
        }
        if (r.plate && gap(r.plate, r.cards) < grid.step) bad.push(`plate – cards: ${gap(r.plate, r.cards).toFixed(1)} px @${i}`);
      }
      await probe(page, "freeze", null);
      expect(errors, "page errors").toEqual([]);
      expect(bad, "parts closer to the plate than a grid step").toEqual([]);
    });

const mid = (b: Box) => b.y + b.h / 2;
for (const [w, h] of SIZES)
  test(`plate look ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&keys=2");
    const r = await rects(page);
    const p = r.plateParts!;
    expect(p, "the plate's parts").toBeTruthy();
    // the tag, the clock's pill and (where there is room) the arrow on one horizontal axis
    const axis = [p.tag!, p.pill!, ...(p.chev ? [p.chev] : [])].map(mid);
    expect(Math.max(...axis) - Math.min(...axis), `centres of the tag, the pill and the arrow: ${axis.map((a) => a.toFixed(1))}`).toBeLessThanOrEqual(1);
    // one left edge for both lines (their origins; the bounds carry the pictures' own padding), a constant step between them
    const o = p.origin as unknown as Record<"title" | "sub", { x: number; y: number }>;
    expect(Math.abs(o.title.x - o.sub.x), "left edges of the title and its line").toBeLessThanOrEqual(1);
    expect(Math.abs(o.sub.y - o.title.y - (OP.subY - OP.titleY)), "the step between the title and its line").toBeLessThanOrEqual(1);
    // one plain line: 12 px at least, never squeezed
    const t = await texts(page);
    const line = find(t, /^на покупку видео$/);
    expect(line, "the line of what it is for").toBeTruthy();
    expect(line!.px, "the line's size on the screen").toBeGreaterThanOrEqual(12);
    expect(line!.squeeze, "the line squeezed").toBe(1);
    expect(find(t, /^СКИДКА/)!.squeeze, "the title squeezed").toBeGreaterThanOrEqual(0.8);
    // the clock's pill keeps its width as the digits change
    const before = p.pill!.w;
    await probe(page, "freeze", 33_000 + 1000 * 7);
    await page.waitForTimeout(400);
    expect(Math.abs((await rects(page)).plateParts!.pill!.w - before), "the pill breathes").toBeLessThanOrEqual(0.5);
    expect(errors, "page errors").toEqual([]);
  });

// The line «на покупку видео» (home.offerSub) is the honesty of the plate (the discount is for one purchase of the regular
// videos): on every window size, with the winners ticker and without it, and whatever the server said of
// the scope, it is on the plate, at least 12 px and never squeezed; the second test is the same line in all twelve languages.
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
    test(`the plate's line «на покупку видео» ${w}x${h} ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      let errors: string[] = [];
      if (!offer) errors = await open(page, "q=low&disc=20&disct=5000");
      else {
        page.on("pageerror", (e) => errors.push(String(e)));
        await installTelegram(page);
        await mockServer(page, { ...stateBody({ offer }), ...extra } as ReturnType<typeof stateBody>);
        await page.goto(`index.html${QUERY}${HASH}`);
        await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
        await settle(page);
      }
      const t = await texts(page);
      expect(find(t, /^СКИДКА −20%$/), "the plate's title").toBeTruthy();
      const line = find(t, /^на покупку видео$/);
      expect(line, "the line of what the discount is for").toBeTruthy();
      expect(line!.px, "the line's size on the screen").toBeGreaterThanOrEqual(12);
      expect(line!.squeeze, "the line squeezed").toBe(1);
      expect(errors, "page errors").toEqual([]);
    });

const SUBS: Record<string, string> = Object.fromEntries(Object.entries({ ru, en, de, es, fr, it, nl, pl, pt, tr, uk, ar }).map(([l, m]) => [l, (m as Record<string, string>)["home.offerSub"]]));
for (const [w, h] of [[320, 480], [390, 844]] as const)
  for (const [lang, sub] of Object.entries(SUBS).filter(([l]) => !process.env.PW_LANGS || process.env.PW_LANGS.split(",").includes(l)))
    test(`the plate's line is there in ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      expect(await open(page, `q=low&disc=20&lang=${lang}`)).toEqual([]);
      const flat = (x: string) => x.replace(/\u00A0/g, " ");
      const line = (await texts(page)).find((x) => flat(x.text) === flat(sub) && !x.off);
      expect(line, `«${sub}» on the plate`).toBeTruthy();
      expect(line!.px, "the line's size on the screen").toBeGreaterThanOrEqual(12);
    });

// Prices in the Mini App are in stars (owner 2026-12-16): the window of a won discount shows the shop's price of the picked
// count (the demo's 80 ★ a video, 3 picked) struck out and with the discount taken off, and no dollar sign anywhere.
for (const [w, h] of [[320, 480], [390, 844]] as const)
  test(`the discount window's prices are in stars ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    expect(await open(page, "q=low&show=2&to=2")).toEqual([]);
    await expect.poll(async () => !!find(await texts(page), /^КУПИТЬ$/), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(3500);
    const t = (await texts(page)).filter((x) => !x.off);
    expect(find(t, /^240$/), "the old price, 3 × 80").toBeTruthy();
    expect(find(t, /^192$/), "the new price, 20 % off").toBeTruthy();
    expect(t.filter((x) => /[$€£]|USD/.test(x.text)).map((x) => x.text), "no currency but stars").toEqual([]);
  });

const find = (t: TextReport[], re: RegExp) => t.find((x) => re.test(x.text) && !x.off);
const tapText = async (page: Page, re: RegExp) => {
  const t = find(await texts(page), re);
  if (!t) throw new Error(`no text ${re}`);
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
};

test("the plate shows the player's discount; none, no plate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await open(page, "q=low")).toEqual([]);
  expect(find(await texts(page), /^СКИДКА −50%$/), "the demo's default").toBeTruthy();
  await open(page, "q=low&disc=25");
  const t = await texts(page);
  expect(find(t, /^СКИДКА −25%$/)).toBeTruthy();
  // «на покупку видео»: ONE line under the title (the exact condition is in the «ЛИЧНАЯ СКИДКА» sheet)
  expect(t.filter((x) => /покупк/.test(x.text) && !x.off).map((x) => x.text)).toEqual(["на покупку видео"]);
  // (the winners ticker's «Л***: скидка 50%» is another player's win, not the player's own discount)
  expect(find(t.filter((x) => !/^[^:]+: /.test(x.text)), /50%/), "no other percent anywhere").toBeFalsy();
  await open(page, "q=low&disc=0");
  expect((await texts(page)).filter((x) => /СКИДКА|покупк/.test(x.text)), "no plate without a discount").toEqual([]);
});

for (const pct of [5, 25, 100])
  for (const [w, h] of [[320, 480], [390, 844]] as const)
    test(`-${pct}% fits the plate and the sheet's tag ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      expect(await open(page, `q=low&disc=${pct}`)).toEqual([]);
      const title = find(await texts(page), new RegExp(`^СКИДКА −${pct}%$`));
      expect(title, "the plate's title").toBeTruthy();
      expect(title!.squeeze, "the plate's title squeezed").toBeGreaterThanOrEqual(0.8);
      await tapText(page, /^СКИДКА/);
      await expect.poll(async () => !!find(await texts(page), /^ЛИЧНАЯ СКИДКА$/), { timeout: 10_000 }).toBe(true);
      await page.waitForTimeout(1500);
      const tag = find(await texts(page), new RegExp(`^[\u2212-]${pct}%$`));
      expect(tag, "the sheet's tag").toBeTruthy();
      expect(tag!.squeeze, "the sheet's tag squeezed").toBeGreaterThanOrEqual(0.8);
    });

/** into the game, one spin (the demo lands on sector `to`), the win window closed, back home */
async function spinHome(page: Page): Promise<void> {
  const depth = () => probe<number>(page, "depth");
  await page.mouse.click(195, 376);
  await expect.poll(depth, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(2000);
  await page.mouse.click(195, 393);
  await expect.poll(depth, { timeout: 30_000 }).toBe(3);
  await page.waitForTimeout(1500);
  await probe(page, "back");
  await expect.poll(depth, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(1500);
  await probe(page, "back");
  await expect.poll(depth, { timeout: 10_000 }).toBe(1);
}

for (const [had, won, shown] of [[10, 20, 20], [50, 20, 50], [0, 20, 20]] as const)
  test(`a ${won}% discount won on the wheel, ${had}% held → the plate says ${shown}%`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // the demo's sector 2 gives 20 % off
    const errors = await open(page, `q=low&tr=5&to=2&disc=${had}`);
    await spinHome(page);
    await expect.poll(async () => find(await texts(page), /^СКИДКА −\d+%$/)?.text, { timeout: 10_000 }).toBe(`СКИДКА −${shown}%`);
    expect(errors).toEqual([]);
  });

test("the plate goes when the discount's time runs out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // a minute on the game's clock (fast.ts runs it 8 times faster)
  const errors = await open(page, "q=low&disc=30&disct=60");
  expect(find(await texts(page), /^СКИДКА −30%$/), "the plate first").toBeTruthy();
  await expect.poll(async () => !!find(await texts(page), /^СКИДКА −30%$/), { timeout: 30_000 }).toBe(false);
  expect((await texts(page)).filter((x) => /СКИДКА/.test(x.text))).toEqual([]);
  expect(errors).toEqual([]);
});
