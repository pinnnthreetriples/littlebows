// The owner's list of screens (the editor's tab «ЭКРАНЫ») for tests/bot: the start with it, the crown, a button of the list.
import { expect, type Page } from "@playwright/test";
import { adminServer } from "./owner";
import { home, json, openGame, settle, stateBody, tapText, texts } from "./tg";

export const LONG = { timeout: 30_000 };
export const shows = async (page: Page, re: RegExp): Promise<boolean> => (await texts(page)).some((t) => re.test(t.text.replace(/\s+/g, " ")));
export const sees = (page: Page, re: RegExp, what = String(re)) => expect.poll(() => shows(page, re), { ...LONG, message: what }).toBe(true);
/** the crown at the left edge, on a 390×844 screen */
export async function list(page: Page): Promise<void> {
  await page.mouse.click(14, 253);
  await sees(page, /^ЭКРАНЫ$/, "the list of screens");
  await settle(page);
}
/** scrolls the list to the button and taps it */
export async function open(page: Page, re: RegExp): Promise<void> {
  await expect.poll(async () => {
    const t = (await texts(page)).find((x) => re.test(x.text));
    if (!t) return false;
    if (t.y > 60 && t.y + t.h < 780) return true;
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, t.y - 420);
    await settle(page);
    return false;
  }, { ...LONG, message: `the button ${re}` }).toBe(true);
  await tapText(page, re);
}
export async function start(page: Page, storage: Record<string, string>, state = stateBody({ admin: true, tries: 7, stars: 30, free: false })): Promise<void> {
  await page.addInitScript((o) => Object.entries(o).forEach(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v)), storage);
  await adminServer(page, state);
  await page.route("**/api/admin/practice", (r) => json(r, { peeks: [], chest_price: 120, video_stars: 60 }));
  await openGame(page);
  await home(page);
}
