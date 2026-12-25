// Every picture of the build made here (without one: of the build the bot serves) can be unpacked, has the size its list of sprites says, and shows something. Most of the
// browser tests get even pictures instead of these (tests/bot/serve.mjs), and only the ones that look at each frame load the real ones.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";

const MADE = resolve(import.meta.dirname, "../../dist-bot/assets");
const ASSETS = existsSync(MADE) ? MADE : resolve(import.meta.dirname, "../../../../src/shop_bot/webapp/next/assets");
const files = readdirSync(ASSETS, { recursive: true, encoding: "utf8" }), pictures = files.filter((f) => f.endsWith(".webp"));
type Atlas = { meta: { image: string; size: { w: number; h: number } } };
const sizes = new Map(files.filter((f) => f.endsWith(".json")).map((f) => {
  const { meta } = JSON.parse(readFileSync(join(ASSETS, f), "utf8")) as Atlas;
  return [join(f, "..", meta.image), [meta.size.w, meta.size.h]] as const;
}));

it("the build has its pictures", () => {
  expect(pictures.length).toBeGreaterThan(50);
  expect([...sizes.keys()].filter((f) => !pictures.includes(f)), "lists of sprites without a picture").toEqual([]);
});

// Six pictures nobody drew pushed it onto a second, almost empty sheet: 13 MiB of the phone's memory (found 2026-12-24).
it("the secret room's pictures lie on one sheet", () => {
  expect(pictures.filter((f) => /^room[\\/]room.*@2x\.webp$/.test(f))).toHaveLength(1);
});

it.each(pictures)("%s is whole", async (f) => {
  const { data, info } = await sharp(join(ASSETS, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (sizes.has(f)) expect([info.width, info.height], "the size its sprites are cut from").toEqual(sizes.get(f));
  let shown = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) shown++;
  expect(shown / (info.width * info.height), "the share of it that is not see-through").toBeGreaterThan(0.01);
});
