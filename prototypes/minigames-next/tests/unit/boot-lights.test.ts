// The loading screen is the light coming on (design/boot-css.ts): whatever variant, nothing lights to «all» before the game is up.
// The way of the light never passes `steps.pics` + `creep.share` of what is left of it until the step `home`, so a light that
// waits for more than that waits for the game; the last light of every variant waits for exactly that.
import { describe, expect, it } from "vitest";
import { bootBulbs, bootCss, bootHtml } from "../../src/design/boot-css";
import { bootLook as B } from "../../src/design/parts/boot";

const reach = B.steps.pics + (1 - B.steps.pics) * B.creep.share;
const ats = (html: string): number[] => [...html.matchAll(/data-at="([\d.]+)"/g)].map((m) => Number(m[1]));

describe("loading light", () => {
  for (const v of B.variants) {
    it(`variant ${v}: it has lights, the last of them waits for the game, something is lit at the start`, () => {
      const html = bootHtml([v]);
      const own = v === 1 ? ats(html) : ats(html.slice(html.indexOf(`class="v${v}"`)));
      expect(own.length).toBeGreaterThan(B.variants.length);
      expect(Math.max(...own), "the last light waits for the game").toBeGreaterThan(reach);
      expect(own.every((a) => a <= 1)).toBe(true);
      expect(Math.min(...own), "something is lit at the start").toBeLessThan(B.steps.lang);
    });
  }

  it("the page of one variant carries nothing of the others", () => {
    expect(bootHtml([3])).not.toContain('class="v2"');
    expect(bootCss([3])).not.toContain(".v2 ");
    expect(bootHtml([1, 2, 3])).toContain('class="v2"');
  });

  it("the arch's bulbs are all there and the garland waits for the game", () => {
    expect(bootBulbs.length).toBeGreaterThan(B.variants.length * 10);
    expect(Math.max(...bootBulbs.map((b) => b.at))).toBeGreaterThan(reach);
  });
});
