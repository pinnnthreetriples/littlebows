// A tab of the owner's editor fades in while the server is asked for what it shows. The answer that comes before the fade's first
// frame (a slow phone, a quick server) draws the tab again: its fade must go on, not leave the tab unseen for good.
import { test, expect, type Page } from "@playwright/test";
import { adminServer, openEditor, shows } from "./owner";
import { peekServer } from "./peekServer";
import { home, openGame, tapText } from "./tg";

/** From the returned call on the game draws nothing for `ms`, as a slow machine does; the page's own count (tg.ts `countFrames`) goes on. */
async function holdable(page: Page): Promise<(ms: number) => Promise<void>> {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), w = window as unknown as { __until: number };
    w.__until = 0;
    window.requestAnimationFrame = (cb) => raf(function wait(t) {
      if (cb.name !== "tick" && performance.now() < w.__until) raf(wait);
      else cb(t);
    });
  });
  return (ms) => page.evaluate((d) => void ((window as unknown as { __until: number }).__until = performance.now() + d), ms);
}

test("a tab whose answer comes before its first frame is seen all the same", async ({ page }) => {
  const hold = await holdable(page);
  await adminServer(page);
  await peekServer(page);
  await openGame(page);
  await home(page);
  await openEditor(page);
  const answered = page.waitForResponse((r) => r.url().includes("/api/admin/peeks?"));
  await hold(1500);
  await tapText(page, /^ПРЕВЬЮ$/);
  await answered;
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/), { timeout: 15_000, message: "the tab is seen" }).toBe(true);
});
