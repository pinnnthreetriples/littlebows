// The wheel's frame is half of the home's work: it is not counted while nobody sees the wheel, and goes on once it is seen again.
import { test, expect, type Page } from "@playwright/test";
import { homeAtRest, installTelegram, mockServer, openGame } from "./tg";

interface Node { label?: string; alpha: number; visible: boolean; children: Node[] }
/** the lamps of the home's wheel as its last frame left them, and whether the wheel is on the screen */
const wheel = (page: Page) =>
  page.evaluate(() => {
    const all = (n: Node, label: string): Node[] => [...(n.label === label ? [n] : []), ...n.children.flatMap((c) => all(c, label))];
    const root = all((window as unknown as { __probe: { stage(): Node } }).__probe.stage(), "wheel")[0];
    const lamps: number[] = [], walk = (n: Node): void => void (lamps.push(n.alpha), n.children.forEach(walk));
    all(root, "lights").forEach(walk);
    return { seen: root.visible, lamps };
  });
const lampsMove = async (page: Page): Promise<void> => {
  const a = await wheel(page);
  expect(a.seen).toBe(true);
  await expect.poll(async () => (await wheel(page)).lamps, { message: "the lamps twinkle" }).not.toEqual(a.lamps);
};
async function swipe(page: Page, from: number, to: number): Promise<void> {
  await page.mouse.move(from, 376);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) await page.mouse.move(from + ((to - from) * i) / 14, 376 + i / 4);
  await page.mouse.up();
}

test("the night slide: the hidden wheel stands, and lives again on the way back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await homeAtRest(page);
  await lampsMove(page);
  await swipe(page, 330, 60);
  await expect.poll(async () => (await wheel(page)).seen, { message: "the wheel has rolled away" }).toBe(false);
  const a = await wheel(page);
  await page.waitForTimeout(800);
  expect((await wheel(page)).lamps, "no frame of the hidden wheel").toEqual(a.lamps);
  await swipe(page, 60, 330);
  await expect.poll(async () => (await wheel(page)).seen, { message: "the wheel is back" }).toBe(true);
  await lampsMove(page);
});
