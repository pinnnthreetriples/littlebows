// The window matrix (SPEC §5): every size × three scripts (Cyrillic, long German, Arabic right-to-left). Each run
// saves a picture for the report and fails on: page errors, any text off the screen, any text whose letters end up
// under 8.5 px on the screen (a translation too long for its button, or a window too small).
import { test, expect } from "@playwright/test";
import { open, texts } from "./helpers";

// independent pages: with PW_WORKERS > 1 they run side by side
test.describe.configure({ mode: "parallel" });

const SIZES: [number, number][] = [[320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];
const LANGS = (process.env.PW_LANGS ?? "ru,de,ar").split(",");

for (const lang of LANGS)
  for (const [w, h] of SIZES)
    test(`home ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page, `lang=${lang}&q=low&keys=2`);
      await page.screenshot({ path: `docs/shots/matrix/${lang}-${w}x${h}.png` });
      const t = await texts(page);
      const off = t.filter((x) => x.off).map((x) => `${x.text} @${x.x},${x.y} ${x.w}x${x.h}`);
      // too small to read: letters under 8.5 CSS px on the screen (a long translation squeezed, or a tiny window)
      const squeezed = t.filter((x) => x.px < 8.5).map((x) => `${x.text} ${x.px}px ×${x.squeeze}`);
      expect(errors, "page errors").toEqual([]);
      expect(off, "texts off the screen").toEqual([]);
      expect(squeezed, "texts too small to read").toEqual([]);
    });
