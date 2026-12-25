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
type Box2 = { x: number; y: number; w: number; h: number };
type Hook = { chests: { x: number; y: number }[]; buttons: { sell: Box2; all: Box2 }; boxes: Box[]; hint: Box; outcome: string | null; title: string };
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
      // each button says inside what it costs or gives: the price «120» with its star, the reward «+1» with the key, on a line clear of
      // its word; the buttons are at least 44 px tall, and stand clear of the chests and the podium
      const bt = (await hook(page))!.buttons;
      expect(Math.min(bt.sell.h, bt.all.h), "a button under 44 px").toBeGreaterThanOrEqual(44);
      const wide = Math.max(...(await hook(page))!.boxes.map((c) => c.y + c.h));
      expect(Math.min(bt.sell.y - bt.sell.h / 2, bt.all.y - bt.all.h / 2), "the buttons on the chests").toBeGreaterThanOrEqual(wide);
      const words = t.filter((x) => ["ПРОДАТЬ", "ОТКРЫТЬ ВСЕ"].includes(norm(x.text)));
      const badges = t.filter((x) => /^\d+$/.test(x.text.trim()) || x.text.trim() === "+1");
      expect(badges.length, "the price and the reward").toBe(2);
      const hit = (a: { box: Box }, b: { box: Box }) => Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x) > 0 && Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y) > 0;
      expect(badges.flatMap((b) => words.filter((w) => hit(b, w)).map((w) => `${b.text} on ${w.text}`)), "a badge over a word").toEqual([]);
      expect(t.filter((x) => /^все 3 видео$|^\+1 ключ$/i.test(x.text.trim())), "the old lines under the buttons").toEqual([]);
      // the bubble stands above the chests, clear of their crowns
      const hk = (await hook(page))!;
      const crowns = Math.min(...hk.boxes.map((b) => b.y));
      expect(hk.hint.y + hk.hint.h, "the bubble over a crown").toBeLessThanOrEqual(crowns);
    });

const shots = !!process.env.TRIO_SHOTS;
test.describe("the three ways", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 3 : 1 });
  const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `docs/review/trio/${name}.png` }) : Promise.resolve());
  /** the outcome is on the screen: its title, and its button if it has one (on a slow machine later than any fixed wait) */
  const told = async (page: Page, title: string, button?: string) => {
    await expect.poll(async () => norm((await hook(page))!.title), { timeout: 20_000 }).toBe(title);
    if (button) await expect.poll(async () => (await texts(page)).some((t) => norm(t.text) === button), { timeout: 20_000, message: button }).toBe(true);
  };

  test("a tap on a chest opens it, the others fade", async ({ page }) => {
    const errors = await toTrio(page);
    await shot(page, "1-choose");
    const at = (await hook(page))!.chests[1];
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(1200);
    await shot(page, "2-open-one");
    await page.waitForTimeout(1500);
    await told(page, "ТВОЁ ВИДЕО", "К КОЛЕСУ");
    expect((await hook(page))?.outcome).toBe("one");
    await shot(page, "3-open-one-done");
    expect(errors).toEqual([]);
  });

  test("«open all» with enough tries opens the three", async ({ page }) => {
    const errors = await toTrio(page, "&tr=10");
    await tapWord(page, "Открыть все");
    await page.waitForTimeout(2600);
    await told(page, "ВСЕ ТВОИ");
    const hk = (await hook(page))!;
    expect(hk.outcome).toBe("all");
    // the three open chests whole on the screen
    expect(hk.boxes.filter((b) => b.x < 0 || b.x + b.w > 390).length, "a chest cut by the edge").toBe(0);
    await shot(page, "4-open-all");
    expect(errors).toEqual([]);
  });

  test("«open all» with too few tries opens the shop of tries", async ({ page }) => {
    const errors = await toTrio(page, "&tr=2");
    await tapWord(page, "Открыть все");
    await expect.poll(async () => (await texts(page)).some((t) => norm(t.text) === "ПОПЫТКИ" && !t.off), { timeout: 20_000, message: "the shop of tries" }).toBe(true);
    expect((await hook(page))?.outcome).toBe(null);
    await shot(page, "5-need-tries");
    expect(errors).toEqual([]);
  });

  test("«sell» gives a key and leads to the room", async ({ page }) => {
    const errors = await toTrio(page, "&keys=0");
    await tapWord(page, "ПРОДАТЬ");
    await page.waitForTimeout(2600);
    await told(page, "КЛЮЧ ТВОЙ", "В КОМНАТУ");
    expect((await hook(page))?.outcome).toBe("sell");
    await shot(page, "6-sold");
    expect(errors).toEqual([]);
  });
});

// A choice made while the entrance still plays (the owner's sale, twice: «НАЖМИ НА СУНДУК», «120», and the lines under the buttons stayed
// over the outcome): the entrance tween raised the hint and the buttons again after the reveal had faded them.
test.describe("a choice right after the screen comes", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [action, bal] of [["sell", ""], ["all", "&tr=10"], ["one", ""]] as const)
    test(`${action}: no hint, price or reward is left over the outcome`, async ({ page }) => {
      await open(page, `q=high&trio=1${action === "sell" ? "&keys=0" : ""}${bal}`);
      await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"));
      // at once: the hook exists from the first frame of the entrance, the buttons are still coming in
      const hk = (await hook(page))!;
      const at = action === "sell" ? hk.buttons.sell : action === "all" ? hk.buttons.all : hk.chests[1];
      await page.mouse.click(at.x, at.y);
      await expect.poll(async () => (await hook(page))?.outcome, { timeout: 15_000 }).toBe(action);
      await page.waitForTimeout(3500);
      const t = (await texts(page)).map((x) => norm(x.text));
      expect(t.filter((x) => /БЕСПЛАТНО|НАЖМИ/.test(x)), "the hint").toEqual([]);
      expect(t.filter((x) => /^\d+$/.test(x)), "the price").toEqual([]);
      expect(t.filter((x) => x === "ПРОДАТЬ" || x === "Открыть все"), "the two buttons").toEqual([]);
      // «+1» is the big one beside the key after a sale, never the small one on a button
      expect(t.filter((x) => x === "+1").length, "the reward").toBe(action === "sell" ? 1 : 0);
    });
});
