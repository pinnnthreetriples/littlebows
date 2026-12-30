// The withdrawal of stars (demo: &out=<won>, &wdavail=<available>, &wddep=1, &wdwag=<wager>, &wdpend=<pending>).
// Every window size × ru, de, ar: the profile with its «ВЫВОД ЗВЁЗД» button and the sheet it opens in each state —
// no text off the screen, under the game's rule (legible) or on another text. Then the flows on the phone: «ВЫВЕСТИ»
// takes the available balance once (a double tap too), writes «Вывод звёзд» into the history and shows the result;
// partial withdrawal shows the remaining balance; under the least withdrawal there is no such button.
// WD_SHOTS=1 also saves pictures for the owner's review.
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
  ["ready", "play=0&out=600", "wd.can"],
  ["partial", "play=0&out=1200&wdavail=700", "wd.can"],
  ["short", "play=0&out=60", "wd.saved"],
  ["blocked", "play=0&out=600&wddep=1", "wd.wager"],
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
        await waitFor(page, msg(lang, key));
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
        await waitFor(page, msg(lang, "wd.term2").slice(0, 12));
        bad.push(...faults(`terms ${name}`, await shown(page)));
        await tap(page, MESSAGES[lang]["page.back"]);
        await waitFor(page, msg(lang, key));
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
      await waitFor(page, msg("ru", key));
      await shot(page, `sheet-${name}`);
    }
  });

  test("«ВЫВЕСТИ» takes the balance once and writes the history", async ({ page }) => {
    const errors = await toProfile(page, "play=0&out=600", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    const go = await waitFor(page, msg("ru", "wd.go", { n: "600" }).replace("★", "")); // its star is the drawn one
    await page.mouse.dblclick(go.x + go.w / 2, go.y + go.h / 2);
    await waitFor(page, MESSAGES.ru["wd.done"]);
    await expect.poll(async () => (await shown(page)).map((t) => flat(t.text)), { timeout: 30_000, message: "the sum taken out" }).toContain("600");
    await shot(page, "sheet-done");
    await tap(page, MESSAGES.ru["deck.toWheel"]);
    await expect.poll(async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES.ru["home.superPrize"])), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(1500);
    await probe(page, "go", "profile");
    await waitFor(page, "−600");
    const t = await shown(page);
    expect(t.filter((x) => flat(x.text) === "−600").length, "one withdrawal in the history").toBe(1);
    await shot(page, "profile-after");
    expect(errors).toEqual([]);
  });

  test("under the least withdrawal there is nothing to take out", async ({ page }) => {
    await toProfile(page, "play=0&out=60", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    await waitFor(page, MESSAGES.ru["wd.saved"]);
    const t = await shown(page);
    expect(t.some((x) => flat(x.text).startsWith(flat(MESSAGES.ru["wd.go.short"]))), "a «ВЫВЕСТИ» button").toBe(false);
    expect(t.some((x) => flat(x.text) === flat(MESSAGES.ru["wd.ok"])), "«ПОНЯТНО»").toBe(true);
  });

  test("«правилам Telegram» in the terms opens Telegram's Stars rules", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __opened: string[] }).__opened = [];
      window.open = (u?: string | URL) => ((window as unknown as { __opened: string[] }).__opened.push(String(u)), null);
    });
    const errors = await toProfile(page, "play=0&out=600", "ru");
    await tap(page, MESSAGES.ru["wd.title"]);
    await waitFor(page, MESSAGES.ru["wd.can"]);
    await openTerms(page, "ru");
    await tap(page, "правилам");
    expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual(["https://telegram.org/tos/content-creator-rewards#4-1-balance"]);
    expect(errors).toEqual([]);
  });
});
