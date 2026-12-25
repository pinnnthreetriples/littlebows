// The owner's list of screens (the editor's tab «ЭКРАНЫ») for tests/bot: the start with it, the crown, a button of the list.
import { expect, type Page } from "@playwright/test";
import { adminServer } from "./owner";
import { home, json, openGame, settle, stateBody, tapText, texts } from "./tg";

export const LONG = { timeout: 30_000 };
/** the crown's answer to a tap when the scene under it does not end */
const WAIT = "Подожди, пока игра закончится";
const lines = async (page: Page): Promise<string[]> => (await texts(page)).map((t) => t.text.replace(/\s+/g, " "));
export const shows = async (page: Page, re: RegExp): Promise<boolean> => (await lines(page)).some((t) => re.test(t));
/** Waits for the text; a failure says what was on the page instead of it. */
export const sees = (page: Page, re: RegExp, what = String(re)) => expect.poll(async () => {
  const all = await lines(page);
  return all.some((t) => re.test(t)) ? "seen" : `not seen among: ${all.join(" | ")}`;
}, { ...LONG, message: what }).toBe("seen");
/** the crown at the left edge, on a 390×844 screen; it comes by itself with the owner's file, a moment after the home */
export async function list(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    type Node = { label?: string; visible: boolean; children: Node[] };
    return (window as unknown as { __probe: { stage(): Node } }).__probe.stage().children.some((c) => c.label === "crown" && c.visible);
  }), { ...LONG, message: "the crown on the page" }).toBe(true);
  // The crown waits under five seconds for the scene to end, then asks to wait: on a slow machine a bought chest opens for longer
  // (CI 2026-12-25). It is tapped again each time it asks, as the owner would; else one tap is enough.
  let asked = -1;
  await expect.poll(async () => {
    const all = await lines(page);
    if (all.some((t) => /^ЭКРАНЫ$/.test(t))) return "seen";
    const now = await page.evaluate((wait) => (window as unknown as { __toasts: string[] }).__toasts.filter((t) => t === wait).length, WAIT);
    if (now > asked) {
      asked = now;
      await page.mouse.click(14, 253);
    }
    return `not seen among: ${all.join(" | ")}`;
  }, { ...LONG, message: "the list of screens" }).toBe("seen");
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
  await page.route("**/api/admin/practice", (r) => json(r, { peeks: [], chest_price: 6, video_stars: 60 }));
  await openGame(page);
  await home(page);
}
