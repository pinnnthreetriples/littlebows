// The tab «БАРАБАНЫ» of the owner's editor as a test works with it: it is opened, a line is brought into view, a chance is typed.
import { expect, type Page } from "@playwright/test";
import { openEditor } from "./owner";
import { sees, shows } from "./ownerList";
import { home, openGame, settle, tapText, texts, type Hit } from "./tg";

const plain = (s: string): string => s.replace(/\s+/g, " ");
export async function openReels(page: Page): Promise<void> {
  await openGame(page);
  await home(page);
  await openEditor(page);
  await tapText(page, /^БАРАБАНЫ$/);
  await sees(page, /^ПРИЗЫ И ШАНСЫ, %$/);
  await settle(page);
}
/** scrolls until the text stands well inside the screen */
export async function bring(page: Page, re: RegExp): Promise<{ x: number; y: number }> {
  let at = { x: 0, y: 0 };
  const view = page.viewportSize()!;
  await expect.poll(async () => {
    const t = (await texts(page)).find((x) => re.test(plain(x.text)) && !x.off);
    if (!t) return false;
    at = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
    if (at.y > 60 && at.y < view.height - 40) return true;
    await page.mouse.move(view.width / 2, view.height / 2);
    await page.mouse.wheel(0, at.y - view.height / 2);
    await settle(page);
    return false;
  }, { timeout: 30_000, message: `the line ${re}` }).toBe(true);
  return at;
}
/** taps the box at the end of the line, `left` px from the last one's middle, and types */
async function type(page: Page, line: RegExp, left: number, n: string): Promise<void> {
  const { y } = await bring(page, line);
  await page.mouse.click(page.viewportSize()!.width - 64 - left, y);
  await sees(page, /^ГОТОВО$/, "the keys");
  await page.keyboard.type(n);
}
/** types the chance of the prize whose first line is `prize`: its two boxes stand 80 px apart */
export const chance = (page: Page, prize: RegExp, side: "free" | "bought", n: string): Promise<void> => type(page, prize, side === "free" ? 80 : 0, n);
/** types a number of «ЛИМИТЫ» */
export const limit = (page: Page, name: RegExp, n: string): Promise<void> => type(page, name, 0, n);
export const take = async (page: Page): Promise<void> => {
  await page.keyboard.press("Enter");
  await expect.poll(() => shows(page, /^ГОТОВО$/), { timeout: 15_000, message: "the keys are gone" }).toBe(false);
  await settle(page);
};
export const sent = (hits: Hit[], method: string) => hits.filter((h) => h.method === method).map((h) => h.body);
