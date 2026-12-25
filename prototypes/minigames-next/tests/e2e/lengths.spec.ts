// Long words on every screen in all twelve languages (the home has its own check: matrix.spec.ts). On the 390 × 844 phone and
// the smallest window, each language walks the screens a player sees; every text there must keep the game's own rule
// (design/tokens.ts `legible`): whole on the screen, 12 px at least, never squeezed harder than `legible.squeeze`.
// LENGTHS_OUT=<folder> also writes every text's numbers and a picture of each screen there (for a review).
import { appendFileSync, mkdirSync } from "node:fs";
import { test, expect, type Page } from "./fast";
import { clashes, nightSpot, open, probe, settle, texts, type TextReport } from "./helpers";
import { legible } from "../../src/design/tokens";
import { MESSAGES, type Lang } from "./langs";

const LANGS = (process.env.PW_LANGS?.split(",") ?? Object.keys(MESSAGES)) as Lang[];
const SIZES: [number, number][] = [[390, 844], [320, 480]];
const OUT = process.env.LENGTHS_OUT;
if (OUT) mkdirSync(OUT, { recursive: true });

const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** taps the middle of the first visible part called `label` */
async function tapPart(page: Page, label: string): Promise<void> {
  const find = () => page.evaluate((name) => {
    interface Node { label?: string; visible: boolean; children: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
    const find = (n: Node): Node | null => {
      if (!n.visible) return null;
      if (n.label === name) return n;
      for (const c of n.children) { const r = find(c); if (r) return r; }
      return null;
    };
    const b = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())?.getBounds();
    return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  }, label);
  // the home's parts come in one after another
  await expect.poll(async () => !!(await find()), { timeout: 30_000, message: `the part «${label}» on the screen` }).toBe(true);
  const at = await find();
  await page.mouse.click(at!.x, at!.y);
  await page.waitForTimeout(1500);
  await settle(page);
}
/** waits for a word by its key and taps it */
async function tapWord(page: Page, lang: Lang, key: string): Promise<void> {
  const word = flat(MESSAGES[lang][key]), short = flat(MESSAGES[lang][`${key}.short`] ?? word);
  const at = async () => (await texts(page)).find((t) => [word, short].includes(flat(t.text)) && !t.off);
  await expect.poll(async () => !!(await at()), { timeout: 30_000, message: `«${word}» (${key}) on the screen` }).toBe(true);
  await settle(page);
  let t = (await at())!;
  // on a low window the word may lie below the screen of a page that scrolls: a tap there would hit nothing
  const { width, height } = page.viewportSize()!;
  for (let i = 0; i < 8 && t.y + t.h > height; i++) {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, height / 2);
    await page.waitForTimeout(600);
    t = (await at())!;
  }
  expect(t.y + t.h, `«${word}» (${key}) scrolled onto the screen`).toBeLessThanOrEqual(height);
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
}

/** waits until the sheet or the page with this title stands alone (the one before it has left); `over`: a sheet whose title may be
 *  the very word of the button under it, so only the word above the page counts */
async function shows(page: Page, lang: Lang, key: string, over = false): Promise<void> {
  const word = flat(MESSAGES[lang][key]);
  await expect.poll(async () => (await texts(page)).filter((t) => flat(t.text) === word && !t.off && (!over || t.layer > 0)).length, { timeout: 30_000, message: `«${word}» (${key}) on the screen` }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  await settle(page);
}
/** back to the home, the sheet or the page gone */
async function home(page: Page): Promise<void> {
  await probe(page, "back");
  await expect.poll(async () => new Set((await texts(page)).map((t) => t.layer)).size, { timeout: 30_000, message: "the sheet has left" }).toBe(1);
  await page.waitForTimeout(800);
}

type Look = (screen: string) => Promise<void>;
const WALKS: Record<string, (page: Page, lang: Lang, look: Look, q: string) => Promise<void>> = {
  async windows(page, lang, look, q) {
    for (const [name, query] of [["video", "show=0"], ["tries", "show=1"], ["discount", "show=2"], ["miss", "show=3"]] as const) {
      await open(page, `${q}&${query}&free=0&tr=2`);
      await page.waitForTimeout(6000);
      await settle(page);
      await look(`win ${name}`);
    }
  },
  async sheets(page, lang, look, q) {
    await open(page, `${q}&bal=15&disc=50`);
    await tapPart(page, "triesChip");
    await shows(page, lang, "shop.title");
    await look("shop");
    await home(page);
    await tapPart(page, "offer");
    await shows(page, lang, "offer.title");
    await look("offer");
    await home(page);
    await tapPart(page, "starsChip");
    await shows(page, lang, "wd.title");
    await look("withdraw");
    await home(page);
    await tapPart(page, "avatar");
    await shows(page, lang, "profile.title");
    await look("profile");
    // the owner has the top-up open
    await open(page, `${q}&bal=15&topup`);
    await tapPart(page, "avatar");
    await shows(page, lang, "profile.title");
    await tapWord(page, lang, "profile.topup");
    await shows(page, lang, "topup.title", true);
    await look("topup");
  },
  async almost(page, lang, look, q) {
    for (const [bal, title] of [[3, "almost.noTries"], [22, "almost.title"]] as const) {
      await open(page, `${q}&tr=0&free=0&bal=${bal}`);
      await tapPart(page, "wheel");
      // the home's tiles are gone: the game is on
      await expect.poll(async () => (await texts(page)).some((t) => flat(t.text) === flat(MESSAGES[lang]["home.superPrize"])), { timeout: 30_000 }).toBe(false);
      await page.waitForTimeout(2000);
      await settle(page);
      if (bal === 3) await look("game");
      await tapPart(page, "wheel");
      await shows(page, lang, title);
      await look(`almost ${bal}`);
    }
  },
  async deck(page, lang, look, q) {
    await open(page, `${q}&keys=0&show=0&cards=3`);
    await tapWord(page, lang, "win.open");
    await expect.poll(async () => (await texts(page)).some((t) => /^1\s*\/\s*3$/.test(t.text)), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(2500);
    await look("deck");
    for (const key of ["deck.sell", "deck.keep", "deck.keep"]) {
      await tapWord(page, lang, key);
      await page.waitForTimeout(2500);
    }
    await page.waitForTimeout(4000);
    await settle(page);
    await look("summary");
  },
  async room(page, lang, look, q) {
    await open(page, `${q}&keys=2&secret`);
    { const s = await nightSpot(page); await page.mouse.click(s.x, s.y); }
    await page.waitForTimeout(8000);
    await settle(page);
    await look("room");
    await open(page, `${q}&keys=0&secret`);
    { const s = await nightSpot(page); await page.mouse.click(s.x, s.y); }
    await shows(page, lang, "room.title", true);
    await look("lure");
    await open(page, `${q}&keys=0`);
    await page.evaluate(() => localStorage.removeItem("lbRoom.found"));
    { const s = await nightSpot(page); await page.mouse.click(s.x, s.y); }
    await shows(page, lang, "room.needKey", true);
    await look("no key");
  },
  async trio(page, _lang, look, q) {
    await open(page, `${q}&trio=1`);
    await page.waitForTimeout(4000);
    await settle(page);
    await look("trio");
  },
};

for (const lang of LANGS)
  for (const [w, h] of SIZES)
    for (const [name, walk] of Object.entries(WALKS))
      test(`${name} ${lang} ${w}x${h}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        const bad: string[] = [];
        await walk(page, lang, async (screen) => {
          // the screen under an open sheet has its own turn
          const shown = async () => {
            const all = await texts(page);
            return all.filter((x) => x.layer === Math.max(...all.map((y) => y.layer)));
          };
          const t = await shown();
          if (OUT) {
            await page.screenshot({ path: `${OUT}/${screen.replace(/ /g, "-")}-${lang}-${w}x${h}.png` });
            appendFileSync(`${OUT}/texts.jsonl`, t.map((x) => JSON.stringify({ screen, lang, size: `${w}x${h}`, ...x })).join("\n") + "\n");
          }
          const broken = (x: TextReport) => x.off || x.over > 0.5 || x.px < legible.px || x.squeeze < legible.squeeze;
          const faults = (list: TextReport[]) => [...list.filter(broken).map((x) => `${screen}: ${x.text} ${x.px}px ×${x.squeeze}${x.over ? ` ${x.over} px too long` : ""}${x.off ? " off the screen" : ""}`), ...clashes(list).map((c) => `${screen}: ${c}`)];
          // a word that pops in is small for a moment (the tags on a card the hint's hand drags), on a slow machine a long one: a fault
          // is there in every look
          let stay = faults(t);
          for (let i = 0; i < 6 && stay.some((f) => !f.includes("«")); i++) {
            await page.waitForTimeout(700);
            const names = new Set((await shown()).filter(broken).map((x) => x.text));
            stay = stay.filter((f) => f.includes("«") || [...names].some((n) => f.includes(n)));
          }
          bad.push(...stay);
        }, `q=low&lang=${lang}`);
        expect(bad, "texts cut, too long, on each other, under 12 px or squeezed too hard").toEqual([]);
      });
