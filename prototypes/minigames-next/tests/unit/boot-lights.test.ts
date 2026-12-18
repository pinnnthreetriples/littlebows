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
    expect(html.indexOf('class="dark"'), "the dark is over the stage").toBeGreaterThan(html.lastIndexOf('class="b"'));
  });

  it("the start is dark and the light only grows to full", () => {
    expect(B.steps.start).toBeLessThan(0.1);
    expect(B.steps.home).toBe(1);
    const css = bootCss();
    expect(css).toContain("opacity:var(--d,1)");
    expect(css).toContain(`transition:opacity ${B.dark.moveS}s linear`);
  });

  it("the curtains do not open any more", () => {
    const html = bootHtml(), css = bootCss();
    expect(html).not.toContain('class="ch');
    expect(css).not.toContain(".open");
  });
});
