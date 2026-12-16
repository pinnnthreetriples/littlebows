// The window matrix (SPEC §5): every size × all twelve languages. Each run saves a picture for the report and fails on:
// page errors, any text off the screen or longer than its place, any text too small to read — the game's own rule
// (design/tokens.ts `legible`: letters never under 12 px on the screen, never squeezed harder than 0.75). The other
// screens: lengths.spec.ts.
import { test, expect } from "./fast";
import { clashes, open, SIZES, texts } from "./helpers";
import { legible } from "../../src/design/tokens";
import { MESSAGES } from "./langs";

const LANGS = process.env.PW_LANGS?.split(",") ?? Object.keys(MESSAGES);

for (const lang of LANGS)
  for (const [w, h] of SIZES)
    test(`home ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page, `lang=${lang}&q=low&keys=2`);
      await page.screenshot({ path: `docs/shots/matrix/${lang}-${w}x${h}.png` });
      const t = await texts(page);
      const off = t.filter((x) => x.off).map((x) => `${x.text} @${x.x},${x.y} ${x.w}x${x.h}`);
      const small = (x: (typeof t)[number]) => x.px < legible.px || x.squeeze < legible.squeeze || x.over > 0.5;
      const squeezed = t.filter(small).map((x) => `${x.text} ${x.px}px ×${x.squeeze}${x.over ? ` ${x.over} px too long` : ""}`);
      expect(errors, "page errors").toEqual([]);
      expect(off, "texts off the screen").toEqual([]);
      expect(squeezed, "texts too small to read").toEqual([]);
      expect(clashes(t), "texts on each other").toEqual([]);
    });
