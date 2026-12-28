// The page of the three chests (games/chest/saleLayout.ts) in every window: nothing stands on anything else, and no button lies over a chest or its price: a tap meant for one would buy.
import { describe, expect, it } from "vitest";
import { saleLook } from "../../src/design/parts/sale";
import { uiLook } from "../../src/design/parts/ui";
import { touch } from "../../src/design/tokens";
import { saleLayout, type Box } from "../../src/games/chest/saleLayout";
import { WINDOWS } from "../windows";

const FRAME = uiLook.lampButton.frame.h, WIDE = 250;
const top = (b: Box): number => b.y - b.h / 2, foot = (b: Box): number => b.y + b.h / 2;
/** two buttons as they are seen (their gold frames) stand clear of each other */
const apart = (a: Box, b: Box): boolean => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= ((a.h + b.h) / 2) * FRAME;

describe.each([["a discount", false], ["a won video", true]] as const)("%s", (_, two) => {
  it.each(WINDOWS.map(([w, h]) => [w, h]))("%i×%i", (w, h) => {
    const l = saleLayout(w, h, WIDE, two), chestTop = Math.min(...l.at.map((p, i) => p.y - l.sizes[i] / 2));
    expect(l.sign.y).toBeGreaterThanOrEqual(0);
    expect(l.sign.y + l.sign.h, "the sign on the chests").toBeLessThanOrEqual(chestTop + 1);
    expect(foot(l.tags[0]), "a button over the prices").toBeLessThanOrEqual(top(l.all) + (l.all.h * (1 - FRAME)) / 2);
    expect(l.tags[1].x - l.tags[0].x, "the prices apart").toBeGreaterThan(l.tags[0].w);
    expect(l.foot).toBeLessThanOrEqual(top(l.all));
    for (const b of [l.all, l.lower]) {
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(w);
      expect(foot(b)).toBeLessThanOrEqual(h);
      expect(b.h).toBeGreaterThanOrEqual(touch.min);
    }
    if (two) expect(apart(l.all, l.lower), "the two buttons").toBe(true);
    expect(l.sizes[0]).toBeGreaterThanOrEqual(saleLook.layout.chest.min);
  });
});
