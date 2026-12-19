// Wide windows on sharp screens (an unfolded phone, a tablet, Telegram Desktop in full screen): the profile and the
// owner's editor draw rows and cards as wide as the column, and on a 2× screen such a piece is larger than an atlas
// page. The atlas threw on it: the profile's history stayed empty and the editor blank. Both screens open here without
// a page error, with the history's rows and the editor's cards drawn, as wide as the column.
import type { Browser, Page } from "@playwright/test";
import { expect, fast, test } from "./fast";
import { open, settle } from "./helpers";
import { grid } from "../../src/design/tokens";

// width, height, device px per CSS px
const WINDOWS: [number, number, number][] = [[600, 960, 2], [820, 1180, 2], [1366, 700, 1]];

interface Node { label?: string; visible: boolean; children: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
const stageOf = "(window.__probe.stage())";

/** the box of the first visible part called `label` */
const part = (page: Page, label: string) => page.evaluate(([name, stage]) => {
  const find = (n: Node): Node | null => {
    if (!n.visible) return null;
    if (n.label === name) return n;
    for (const c of n.children) { const r = find(c); if (r) return r; }
    return null;
  };
  const b = find(eval(stage) as Node)?.getBounds();
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
}, [label, stageOf] as const);

async function tapPart(page: Page, label: string): Promise<void> {
  await expect.poll(async () => !!(await part(page, label)), { timeout: 30_000, message: `the part «${label}» on the screen` }).toBe(true);
  const b = (await part(page, label))!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.waitForTimeout(1500);
  await settle(page);
}

async function wide(browser: Browser, w: number, h: number, dpr: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await fast(ctx);
  return ctx.newPage();
}

for (const [w, h, dpr] of WINDOWS)
  test(`the profile and the editor draw at ${w}×${h} @${dpr}×`, async ({ browser }) => {
    const page = await wide(browser, w, h, dpr);
    const errors = await open(page, "lang=ru&q=high&owner&bal=15");
    // rows and cards are as wide as the column, and the column is the tablet's at most
    const col = Math.min(w, grid.tabletColumn) - 2 * grid.margin;
    const width = async (label: string) => Math.round((await part(page, label))?.w ?? 0);
    await tapPart(page, "avatar");
    // a row stands inside the history panel: narrower than the column by the panel's padding. On a low window the history
    // starts under the screen's lower edge (the stars' card is tall), and a row far under it is not drawn: up to it and back
    await expect.poll(() => width("gear"), { timeout: 30_000, message: "the profile" }).toBeGreaterThan(0);
    await settle(page);
    await page.mouse.move(w / 2, h / 2);
    await page.mouse.wheel(0, h / 2);
    await expect.poll(() => width("row"), { timeout: 30_000, message: "a row of the profile's history" }).toBeGreaterThan(col / 2);
    expect(await width("row"), "a row inside the column").toBeLessThan(col);
    await page.mouse.wheel(0, -h);
    await settle(page);
    await tapPart(page, "gear");
    await expect.poll(() => width("tab"), { timeout: 30_000, message: "the editor's cards" }).toBe(col);
    await settle(page);
    expect(errors, "page errors on the profile and the editor").toEqual([]);
    await page.context().close();
  });
