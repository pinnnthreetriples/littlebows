// The withdrawal of stars (demo: &wd=none|run|ready, &wdleft=<days>, &wdask=1, the stars that can be taken out from &out). Every window size ×
// ru, de, ar: the profile with its «К ВЫВОДУ» tile and the sheet it opens in each state — no text off the screen, under the game's
// rule (legible) or on another text. Then the flows on the phone: «ВЫВЕСТИ» takes the whole balance once (a double tap
// too), writes «Вывод звёзд» into the history and shows the result; under the least withdrawal there is no such button;
// the last day's sheet opens by itself on the home. WD_SHOTS=1 also saves pictures for the owner's review.
import { IntlMessageFormat } from "intl-messageformat";
import { test, expect, type Page } from "./fast";
import { clashes, open, probe, settle, SIZES, texts, type TextReport } from "./helpers";
import { legible } from "../../src/design/tokens";
import { MESSAGES, type Lang } from "./langs";

const flat = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
const msg = (lang: Lang, key: string, v: Record<string, string | number> = {}) => String(new IntlMessageFormat(MESSAGES[lang][key], lang).format(v));
const SHOTS = !!process.env.WD_SHOTS;

/** the texts of the top layer (the sheet over the page, or the page) */
async function shown(page: Page): Promise<TextReport[]> {
  const all = await texts(page);
  const top = Math.max(...all.map((t) => t.layer));
  return all.filter((t) => t.layer === top);
}
function faults(where: string, list: TextReport[]): string[] {
  const broken = (x: TextReport) => x.off || x.over > 0.5 || x.px < legible.px || x.squeeze < legible.squeeze;
  return [...list.filter(broken).map((x) => `${where}: ${x.text} ${x.px}px ×${x.squeeze}${x.off ? " off the screen" : ""}`), ...clashes(list).map((c) => `${where}: ${c}`)];
}
/** waits for a text (its start, as the player reads it) on the top layer */
async function waitFor(page: Page, text: string): Promise<TextReport> {
  const want = flat(text);
  const find = async () => (await shown(page)).find((t) => flat(t.text).startsWith(want) && !t.off);
  await expect.poll(async () => !!(await find()), { timeout: 30_000, message: `«${text}» on the screen` }).toBe(true);
  await page.waitForTimeout(1500);
  await settle(page);
  return (await find())!;
}
async function tap(page: Page, text: string): Promise<void> {
  let t = await waitFor(page, text);
  // on a low screen the way to the withdrawal stands under the screen's lower edge (the stars' card is tall): up to it
  const view = page.viewportSize()!;
  if (t.y + t.h > view.height) {
    await page.mouse.move(view.width / 2, view.height / 2);
    await page.mouse.wheel(0, t.y + t.h - view.height + 40);
    t = await waitFor(page, text);
  }
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
}
/** the terms: a link under the button, laid out word by word (a tap on its first word) */
const openTerms = (page: Page, lang: Lang): Promise<void> => tap(page, MESSAGES[lang]["wd.terms"].split(" ")[0]);
async function toProfile(page: Page, query: string, lang: Lang): Promise<string[]> {
  const errors = await open(page, `q=high&intro=0&lang=${lang}&${query}`);
  await probe(page, "go", "profile");
  await waitFor(page, MESSAGES[lang]["wd.title"]);
  return errors;
}

const STATES: [string, string, string][] = [
  ["none", "wd=none&play=0&out=600", "wd.none"],
  ["run", "wd=run&wdleft=14&play=0&out=600", "wd.left"],
  ["last", "wd=run&wdleft=0.5&play=0&out=600", "wd.left"],
  ["ready", "wd=ready&play=0&out=600", "wd.can"],
  ["short", "wd=ready&play=0&out=60", "wd.need"],
];

const LANGS = (process.env.PW_LANGS ?? "ru,de,ar").split(",") as Lang[];
for (const lang of LANGS)
  for (const [w, h] of SIZES)
    test(`withdraw ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const bad: string[] = [];
      for (const [name, query, key] of STATES) {
        const errors = await toProfile(page, query, lang);
        expect(errors, "page errors").toEqual([]);
        bad.push(...faults(`profile ${name}`, await shown(page)));
        await tap(page, MESSAGES[lang]["wd.title"]);
        await waitFor(page, msg(lang, key, { d: 21 }));
        const on = await shown(page);
        bad.push(...faults(`sheet ${name}`, on));
        if (name === "ready") {
          // the result: «ВЫВЕСТИ 600 ★» (side by side on a low screen: «ВЫВЕСТИ»)
          const go = on.find((t) => flat(t.text).startsWith(flat(MESSAGES[lang]["wd.go.short"])));
          expect(go, "«ВЫВЕСТИ»").toBeTruthy();
          await page.mouse.click(go!.x + go!.w / 2, go!.y + go!.h / 2);
          await waitFor(page, MESSAGES[lang]["wd.done"]);
          bad.push(...faults("sheet done", await shown(page)));
          continue;
        }
        // the terms on the second page, and «НАЗАД» to the lines
        await openTerms(page, lang);
        await waitFor(page, msg(lang, "wd.term4"));
        bad.push(...faults(`terms ${name}`, await shown(page)));
        await tap(page, MESSAGES[lang]["page.back"]);
        await waitFor(page, msg(lang, key, { d: 21 }));
      }
      expect(bad).toEqual([]);
    });

test.describe("the flows", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `docs/review/withdraw/${name}.png` }) : Promise.resolve());

  test("every state, for the review", async ({ page }) => {
    test.skip(!SHOTS, "pictures only");
    for (const [name, query, key] of STATES) {
      await toProfile(page, query, "ru");
      await shot(page, `profile-${name}`);
      await tap(page, MESSAGES.ru["wd.title"]);
      await waitFor(page, msg("ru", key, { d: 21 }));
      await shot(page, `sheet-${name}`);
    }
  });

  test("«ВЫВЕСТИ» takes the whole balance once and writes the history", async ({ page }) => {
    const errors = await toProfile(page, "wd=ready&play=0&out=600", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    const go = await waitFor(page, msg("ru", "wd.go", { n: "600" }).replace("★", "")); // its star is the drawn one
    // a double tap: one withdrawal, and its result stays. (With no wait of the test's own between the taps: on the night's slow
    // machine 0.12 s came out as up to 1.7 s of the game's time, a tap of its own that rightly presses the result's button.)
    await page.mouse.dblclick(go.x + go.w / 2, go.y + go.h / 2);
    await waitFor(page, MESSAGES.ru["wd.done"]);
    // the number counts up to it
    await expect.poll(async () => (await shown(page)).map((t) => flat(t.text)), { timeout: 30_000, message: "the sum taken out" }).toContain("600");
    await shot(page, "sheet-done");
    await tap(page, MESSAGES.ru["deck.toWheel"]);
    // back on the home: its wallet says 0; the profile's history has one «Вывод звёзд»
    await expect.poll(async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["home.superPrize"])), { timeout: 30_000 }).toBe(true);
    // the way home has ended before the next one starts
    await page.waitForTimeout(1500);
    await probe(page, "go", "profile");
    await waitFor(page, "−600");
    const t = await shown(page);
    // (the button over the history says «ВЫВОД ЗВЁЗД» too: the row is told by its sum)
    expect(t.filter((x) => flat(x.text) === "−600").length, "one withdrawal in the history").toBe(1);
    await shot(page, "profile-after");
    expect(errors).toEqual([]);
  });

  test("under the least withdrawal there is nothing to take out", async ({ page }) => {
    await toProfile(page, "wd=ready&play=0&out=60", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    await waitFor(page, MESSAGES.ru["wd.need"]);
    const t = await shown(page);
    expect(t.some((x) => flat(x.text).startsWith(flat(MESSAGES.ru["wd.go.short"]))), "a «ВЫВЕСТИ» button").toBe(false);
    expect(t.some((x) => flat(x.text) === flat(MESSAGES.ru["wd.ok"])), "«ПОНЯТНО»").toBe(true);
  });

  test("«правилам Telegram» in the terms opens Telegram's rules on the 21 days", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __opened: string[] }).__opened = [];
      window.open = (u?: string | URL) => ((window as unknown as { __opened: string[] }).__opened.push(String(u)), null);
    });
    const errors = await toProfile(page, "wd=run&wdleft=14&play=0&out=600", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    await waitFor(page, MESSAGES.ru["wd.left"]);
    await openTerms(page, "ru");
    await tap(page, "правилам");
    expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual(["https://telegram.org/tos/content-creator-rewards#4-1-balance"]);
    expect(errors).toEqual([]);
  });

  test("the last day's sheet opens by itself on the home, once", async ({ page }) => {
    const errors = await open(page, "q=high&intro=0&wd=ready&play=0&out=600&wdask=1");
    await waitFor(page, msg("ru", "wd.festive", { n: 21 }));
    expect((await shown(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["wd.always"])), "the line under the buttons").toBe(true);
    await shot(page, "home-day21");
    // not now: Back closes it, the stars stay
    await probe(page, "back");
    await expect.poll(async () => new Set((await texts(page)).map((t) => t.layer)).size, { timeout: 30_000 }).toBe(1);
    await probe(page, "go", "profile");
    await waitFor(page, MESSAGES.ru["wd.title"]);
    await probe(page, "back");
    await page.waitForTimeout(4000);
    expect((await texts(page)).some((t) => flat(t.text) === flat(msg("ru", "wd.festive", { n: 21 }))), "shown again").toBe(false);
    expect(errors).toEqual([]);
  });
});

test.describe("«ОКНО ОТКРЫТО» in the room", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });

  test("plays once on the way in, the wheel waits, it ends in the stars chip", async ({ page }) => {
    const errors = await open(page, "q=high&intro=0&wd=none&wdnew=1&keys=2&bal=600");
    await probe(page, "go", "room");
    const on = async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["wd.opened"]));
    await expect.poll(on, { timeout: 30_000, intervals: [50], message: "«ОКНО ОТКРЫТО»" }).toBe(true);
    // its moments for the review, in the game's time from the ribbon's first frame (run with PW_FAST=1)
    if (SHOTS) for (const [wait, name] of [[700, "room-open-1"], [800, "room-open-2"], [600, "room-open-3"], [650, "room-open-4"]] as const) {
      await page.waitForTimeout(wait);
      await page.screenshot({ path: `docs/review/withdraw/${name}.png` });
    }
    await tap(page, MESSAGES.ru["wd.start"]);
    await expect.poll(async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["wd.opened"])), { timeout: 30_000, message: "it ends" }).toBe(false);
    const spin = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { hands: boolean; asked: number } } }).__probe.hook("roomSpinShow"));
    expect(spin.asked, "no spin under it").toBe(0);
    // once a window: in again, nothing
    await probe(page, "back");
    await page.waitForTimeout(3000);
    await probe(page, "go", "room");
    await page.waitForTimeout(6000);
    expect((await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["wd.opened"])), "a second time").toBe(false);
    // and the window counts the days: the profile's «К ВЫВОДУ» opens the sheet that says so
    await probe(page, "go", "profile");
    await tap(page, MESSAGES.ru["wd.title"]);
    await waitFor(page, MESSAGES.ru["wd.left"]);
    expect((await shown(page)).some((t) => flat(t.text) === flat(msg("ru", "wd.daysOf", { n: 21, d: 21 }))), "21 days left").toBe(true);
    expect(errors).toEqual([]);
  });

  test("only «ПОЕХАЛИ» ends it, and the room's guide opens after it", async ({ page }) => {
    const errors = await open(page, "q=high&intro=0&wd=none&wdnew=1&keys=2&bal=600&roomIntro=1");
    await probe(page, "go", "room");
    const start = await waitFor(page, MESSAGES.ru["wd.start"]);
    if (SHOTS) await page.screenshot({ path: "docs/review/withdraw/room-open-go.png" });
    // a tap beside the button and a long wait: it stays
    await page.mouse.click(20, start.y + start.h / 2);
    await page.waitForTimeout(10_000);
    const opened = async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["wd.opened"]));
    expect(await opened(), "it stays").toBe(true);
    await page.mouse.click(start.x + start.w / 2, start.y + start.h / 2);
    await expect.poll(opened, { timeout: 15_000, message: "it ends" }).toBe(false);
    await waitFor(page, MESSAGES.ru["intro.next"]);
    expect(errors).toEqual([]);
  });
});
