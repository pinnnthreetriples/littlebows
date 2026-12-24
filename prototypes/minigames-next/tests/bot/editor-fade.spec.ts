// A tab of the owner's editor fades in while the server is asked for what it shows. The answer that comes before the fade's first
// frame (a slow phone, a quick server) draws the tab again: its fade must go on, not leave the tab unseen for good.
import { test, expect } from "@playwright/test";
import { adminServer, openEditor, shows } from "./owner";
import { peekServer } from "./peekServer";
import { holdable, home, openGame, tapText } from "./tg";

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
  expect(await hold.on(), "the answer came before the first frame").toBe(true);
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/), { timeout: 15_000, message: "the tab is seen" }).toBe(true);
});
