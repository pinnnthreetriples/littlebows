import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { enter, server } from "./reelsPage";
import { allFrames, settle } from "./tg";

test("«Барабаны»: the clockwork stays above the bottom safe area", async ({ page, context }) => {
  test.setTimeout(300_000);
  await allFrames(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await server(page, { tries: 0, stars: 45, keys: 0 });
  await enter(page);
  await settle(page);
  // Across the strip under the gold trim the console's foot should be a solid colour.
  const { width, height } = page.viewportSize()!;
  const strip = await page.screenshot({ clip: { x: 0, y: height - 10, width, height: 8 } });
  const { channels } = await sharp(strip).stats();
  for (const channel of channels) expect(channel.max - channel.min).toBeLessThanOrEqual(2);
});
