// The loading screen is the room's light coming up (design/boot-css.ts): one lit stage under one layer of darkness that
// thins with the real loading. No curtains that part, no flare.
import { describe, expect, it } from "vitest";
import { bootBulbs, bootCss, bootHtml } from "../../src/design/boot-css";
import { bootLook as B } from "../../src/design/parts/boot";

describe("loading light", () => {
  it("the stage is the home's two pictures with all the portal's bulbs lit, and one dark layer over everything", () => {
    const html = bootHtml();
    expect(bootBulbs.length).toBeGreaterThan(10);
    expect(html.match(/class="b"/g)).toHaveLength(bootBulbs.length);
    expect(html.match(/data-p="bg_(curtain|portal)"/g)).toHaveLength(2);
    expect(html.indexOf('class="dark"'), "the dark is over the pictures").toBeGreaterThan(html.lastIndexOf('data-p="bg_'));
    expect(html.indexOf('class="dark"'), "the bulbs shine over the dark").toBeLessThan(html.indexOf('class="b"'));
  });

  it("the bulbs come on one after another with the loading, the garland on top before the pillars, the last one at the end", () => {
    const k = [...bootHtml().matchAll(/data-k="([\d.]+)" style="left:([\d.]+)%;top:([\d.]+)%"/g)].map((m) => ({ k: +m[1], v: +m[3] }));
    expect(k).toHaveLength(bootBulbs.length);
    expect(Math.max(...k.map((b) => b.k))).toBe(1);
    const lowest = k.reduce((a, b) => (b.v > a.v ? b : a)), highest = k.reduce((a, b) => (b.v < a.v ? b : a));
    expect(highest.k).toBeLessThan(lowest.k);
    expect(bootCss(), "dark until the chase lights them").toContain("#lb-boot .b{opacity:0");
    expect(B.chase.cap).toBeLessThan(1);
  });

  it("the start is dark and the light only grows to full", () => {
    expect(B.steps.start).toBeLessThan(0.1);
    expect(B.steps.home).toBe(1);
    const css = bootCss();
    expect(css).toContain(`opacity:${B.dark.from}}`);
    expect(B.dark.atCap).toBeLessThan(B.dark.from);
    expect(B.dark.atCap).toBeGreaterThan(0);
  });

  it("the curtains do not open any more", () => {
    const html = bootHtml(), css = bootCss();
    expect(html).not.toContain('class="ch');
    expect(css).not.toContain(".open");
  });
});
