// The newbie's three chests (?demo&trio=1: the chests wait at the start, as after a reload). Every window size of the
// matrix × ru, de, ar (the other languages on two sizes: lengths.spec.ts): no text off the screen, letters never under the
// game's rule (legible), the Russian main words 16 px at least; and the three ways: a tap on a chest, «ОТКРЫТЬ ВСЕ» (too few stars → the top-up sheet; enough → all three),
// «ПРОДАТЬ» (a key, and the way into the room). TRIO_SHOTS=1 also saves density-3 pictures for the owner's review.
import { test, expect, type Page } from "./fast";
import { open, settle, texts } from "./helpers";
import { legible } from "../../src/design/tokens";

const SIZES: [number, number][] = [[320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];
const MAIN = ["ВЫБЕРИ СУНДУК", "ОТКРЫТЬ ВСЕ", "ПРОДАТЬ"];
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
type Box = { x: number; y: number; w: number; h: number };
type Hook = { chests: { x: number; y: number }[]; boxes: Box[]; hint: Box; outcome: string | null; title: string };
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio") as Hook | undefined);

async function toTrio(page: Page, query = ""): Promise<string[]> {
  const errors = await open(page, `q=high&trio=1${query}`);
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  // the buttons come in last, with the price on the green one (on a busy machine later than a fixed wait)
  await expect.poll(async () => (await texts(page)).some((t) => !t.off && /^\p{Nd}+$/u.test(t.text.trim())), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(2500);
  await settle(page);
  return errors;
}
async function tapWord(page: Page, word: string): Promise<void> {
  const b = (await texts(page)).find((t) => norm(t.text) === word);
  expect(b, word).toBeTruthy();
  await page.mouse.click(b!.x + b!.w / 2, b!.y + b!.h / 2);
}

const LANGS = (process.env.PW_LANGS ?? "ru,de,ar").split(",");
for (const lang of LANGS)
  for (const [w, h] of SIZES)
    test(`trio ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = await toTrio(page, `&lang=${lang}`);
      await page.screenshot({ path: `docs/shots/trio/${lang}-${w}x${h}.png` });
      const t = await texts(page);
      const off = t.filter((x) => x.off).map((x) => `${x.text} @${x.x},${x.y}`);
      const tiny = (x: (typeof t)[number]) => x.px < legible.px || x.squeeze < legible.squeeze || x.over > 0.5;
      const small = t.filter(tiny).map((x) => `${x.text} ${x.px}px ×${x.squeeze}`);
      expect(errors, "page errors").toEqual([]);
      expect(off, "texts off the screen").toEqual([]);
      expect(small, "texts too small to read").toEqual([]);
      if (lang !== "ru") return;
      const main = t.filter((x) => MAIN.includes(norm(x.text)));
      expect(main.map((x) => norm(x.text)).sort(), "the main words").toEqual([...MAIN].sort());
      expect(main.filter((x) => x.px < 16).map((x) => `${x.text} ${x.px}px`), "main words under 16 px").toEqual([]);
      // the price is on the green button, as big as its word (its star is a picture, as everywhere)
      const price = t.find((x) => /^\d+$/.test(x.text.trim()));
      expect(price?.px ?? 0, "the price on the button").toBeGreaterThanOrEqual(16);
      // the bubble stands above the chests, clear of their crowns
      const hk = (await hook(page))!;
      const crowns = Math.min(...hk.boxes.map((b) => b.y));
      expect(hk.hint.y + hk.hint.h, "the bubble over a crown").toBeLessThanOrEqual(crowns);
    });

const shots = !!process.env.TRIO_SHOTS;
test.describe("the three ways", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 3 : 1 });
  const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `docs/review/trio/${name}.png` }) : Promise.resolve());

  test("a tap on a chest opens it, the others fade", async ({ page }) => {
    const errors = await toTrio(page);
    await shot(page, "1-choose");
    const at = (await hook(page))!.chests[1];
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(1200);
    await shot(page, "2-open-one");
    await page.waitForTimeout(1500);
    expect((await hook(page))?.outcome).toBe("one");
    expect(norm((await hook(page))!.title)).toBe("ТВОЁ ВИДЕО");
    expect((await texts(page)).some((t) => norm(t.text) === "К КОЛЕСУ")).toBe(true);
    await shot(page, "3-open-one-done");
    expect(errors).toEqual([]);
  });

  test("«open all» with enough stars opens the three", async ({ page }) => {
    const errors = await toTrio(page, "&bal=500");
    await tapWord(page, "ОТКРЫТЬ ВСЕ");
    await page.waitForTimeout(2600);
    const hk = (await hook(page))!;
    expect(hk.outcome).toBe("all");
    expect(norm(hk.title)).toBe("ВСЕ ТВОИ");
    // the three open chests whole on the screen
    expect(hk.boxes.filter((b) => b.x < 0 || b.x + b.w > 390).length, "a chest cut by the edge").toBe(0);
    await shot(page, "4-open-all");
    expect(errors).toEqual([]);
  });

  test("«open all» with too few stars opens the top-up sheet", async ({ page }) => {
    const errors = await toTrio(page, "&bal=15");
    await tapWord(page, "ОТКРЫТЬ ВСЕ");
    await page.waitForTimeout(1200);
    expect((await hook(page))?.outcome).toBe(null);
    await shot(page, "5-need-stars");
    expect(errors).toEqual([]);
  });

  test("«sell» gives a key and leads to the room", async ({ page }) => {
    const errors = await toTrio(page, "&keys=0");
    await tapWord(page, "ПРОДАТЬ");
    await page.waitForTimeout(2600);
    expect((await hook(page))?.outcome).toBe("sell");
    expect(norm((await hook(page))!.title)).toBe("КЛЮЧ ТВОЙ");
    expect((await texts(page)).some((t) => norm(t.text) === "В КОМНАТУ")).toBe(true);
    await shot(page, "6-sold");
    expect(errors).toEqual([]);
  });
});
