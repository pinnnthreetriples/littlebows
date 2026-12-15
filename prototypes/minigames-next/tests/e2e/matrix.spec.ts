// The window matrix (SPEC §5): every size × three scripts (Cyrillic, long German, Arabic right-to-left). Each run
// saves a picture for the report and fails on: page errors, any text off the screen, any text too small to read.
// Russian is held to the game's own rule on every size (design/tokens.ts `legible`: letters never under 11 px on the
// screen, never squeezed harder than 0.75); the other languages, not yet reworked for it, to letters of 8.5 px at least
// (a translation too long for its button, or a window too small).
import { test, expect } from "./fast";
import { open, texts } from "./helpers";
import { legible } from "../../src/design/tokens";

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
      // too small to read: Russian under legible.px or squeezed under legible.squeeze, the others under 8.5 CSS px
      const small = lang === "ru" ? (x: (typeof t)[number]) => x.px < legible.px || x.squeeze < legible.squeeze : (x: (typeof t)[number]) => x.px < 8.5;
      const squeezed = t.filter(small).map((x) => `${x.text} ${x.px}px ×${x.squeeze}`);
      expect(errors, "page errors").toEqual([]);
      expect(off, "texts off the screen").toEqual([]);
      expect(squeezed, "texts too small to read").toEqual([]);
    });
