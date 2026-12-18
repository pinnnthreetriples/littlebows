// The loading screen is the light coming on (design/boot-css.ts): nothing lights to «all» before the game is up, and the
// curtains are two halves, each its own layers.
// The way of the light never passes `steps.pics` + `creep.share` of what is left of it until the step `home`, so a light that
// waits for more than that waits for the game; the last light waits for exactly that.
import { describe, expect, it } from "vitest";
import { bootBulbs, bootCss, bootHtml } from "../../src/design/boot-css";
import { bootLook as B } from "../../src/design/parts/boot";

const reach = B.steps.pics + (1 - B.steps.pics) * B.creep.share;
const ats = (html: string): number[] => [...html.matchAll(/data-at="([\d.]+)"/g)].map((m) => Number(m[1]));

describe("loading light", () => {
  it("it has lights, the last of them waits for the game, something is lit at the start", () => {
    const own = ats(bootHtml());
    expect(own.length).toBeGreaterThan(10);
    expect(Math.max(...own), "the last light waits for the game").toBeGreaterThan(reach);
    expect(own.every((a) => a <= 1)).toBe(true);
    expect(Math.min(...own), "something is lit at the start").toBeLessThan(B.steps.lang);
  });

  it("the arch's bulbs are all there and the garland waits for the game", () => {
    expect(bootBulbs.length).toBeGreaterThan(10);
    expect(Math.max(...bootBulbs.map((b) => b.at))).toBeGreaterThan(reach);
  });

  it("the curtain is two halves of its own, with folds and the shadow of their edge, over which the portal stands", () => {
    const html = bootHtml();
    expect(html.match(/class="ch c[lr]"/g)).toHaveLength(2);
    expect(html.match(/class="fd"/g)).toHaveLength(2);
    expect(html.match(/class="eg"/g)).toHaveLength(2);
    expect(html.indexOf('data-p="bg_portal"'), "the portal over the curtain").toBeGreaterThan(html.lastIndexOf('class="ch cr"'));
    expect(bootCss()).toContain("#lb-boot.open .ch{transform:scaleX(");
  });

  it("the finale is brighter than any step: the flare, the swelling bulbs, the spotlights", () => {
    const css = bootCss();
    expect(css).toContain("#lb-boot.fin .wash");
    expect(css).toContain(`scale(${B.finale.swell})`);
    expect(B.finale.wash.peak).toBeGreaterThan(B.finale.wash.rest);
    expect(css).toContain("#lb-boot.fin .spot");
  });
});
