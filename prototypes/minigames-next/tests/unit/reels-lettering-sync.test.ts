// Keeps the baked reels lettering (art/rl_abc.png, rl_bw_*, rl_dw, rl_dl, rl_ar_win, rl_ar_lit) in sync with
// the app's live lettering recipe (type-set.ts `win` + parts/ui.ts `sticker.dressed` and `sticker.glyph`).
// tools/lettering.py `recipe_hash()` hashes the same canonical JSON; tools/make-words.py prints it for reelsAbc.ts.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { typeSet } from "../../src/design/type-set";
import { uiLook } from "../../src/design/parts/ui";
import { hex, type ColorName } from "../../src/design/tokens";
import { abcLook } from "../../src/design/parts/reelsAbc";

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = canonical((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

function recipeHash(): string {
  const colorNames = [...new Set<ColorName>([...typeSet.win.fill, typeSet.win.stroke, typeSet.win.under, "ink6", "gold3", "white"])].sort();
  const colors = Object.fromEntries(colorNames.map((name) => [name, hex(name)]));
  const payload = {
    weight: typeSet.win.weight,
    track: typeSet.win.track,
    fill: typeSet.win.fill,
    stroke: typeSet.win.stroke,
    under: typeSet.win.under,
    colors,
    dressed: uiLook.sticker.dressed,
    glyph: uiLook.sticker.glyph,
    fillTop: uiLook.sticker.fillTop,
    fillBottom: uiLook.sticker.fillBottom,
    wordGap: uiLook.sticker.wordGap,
    shadow: uiLook.sticker.shadow,
    hot: uiLook.sticker.hot,
  };
  return createHash("sha256").update(JSON.stringify(canonical(payload)), "utf8").digest("hex").slice(0, 12);
}

describe("reels baked lettering matches live recipe", () => {
  it("abcLook.recipe matches typeSet.win + uiLook.sticker", () => {
    const expected = recipeHash();
    expect(
      abcLook.recipe,
      `Reels lettering is out of sync with src/design (expected recipe "${expected}"). Re-run tools/make-words.py, tools/make-sum.py, tools/make-show.py, and tools/home_theatre.py nought.`,
    ).toBe(expected);
  });
});
