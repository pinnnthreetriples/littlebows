// Pictures of the chests' block of two buttons, one folder per look (TRIO_BTN_SHOTS=<folder>): the choice and the way on after a
// sale at the owner's window sizes, each look of the block (?trioBtn=a|b|c, demo only). Not an assertion run.
import { test, expect, type Page } from "./fast";
import { open, settle, texts } from "./helpers";

const OUT = process.env.TRIO_BTN_SHOTS;
const SIZES: [number, number][] = [[390, 844], [320, 480], [390, 423], [844, 390]];
const LOOKS = (process.env.TRIO_LOOKS ?? "x").split(",");
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

async function toTrio(page: Page, look: string): Promise<void> {
  await open(page, `q=high&lang=ru&trio=1&keys=0&bal=500&trioBtn=${look}`);
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  await expect.poll(async () => (await texts(page)).some((t) => !t.off && /^\d+$/.test(t.text.trim())), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(2500);
  await settle(page);
}

for (const look of LOOKS)
  for (const [w, h] of SIZES)
    test.describe(`look ${look} ${w}x${h}`, () => {
      test.use({ viewport: { width: w, height: h } });
      test("choose", async ({ page }) => {
        test.skip(!OUT);
        await toTrio(page, look);
        await page.screenshot({ path: `${OUT}/${look}-${w}x${h}-1-choose.png` });
      });
      test("sold", async ({ page }) => {
        test.skip(!OUT);
        await toTrio(page, look);
        const b = (await texts(page)).find((t) => norm(t.text) === "ПРОДАТЬ")!;
        await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
        await page.waitForTimeout(5000);
        await page.screenshot({ path: `${OUT}/${look}-${w}x${h}-2-sold.png` });
      });
    });
