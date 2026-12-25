// The wheels' glass, rim and hub are painted once into the wheels' own pictures, and then their sheets' pixels are given back
// (core/assets.ts `letGo`): a picture of them drawn anywhere else would be an empty place on the screen, without an error.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { art } from "../../src/design/art";

const SRC = join(__dirname, "../../src");
/** where they are listed, chosen and painted */
const PAINTERS = ["design/art.ts", "design/catalog.ts", "design/parts/wheel.ts", "games/wheel/view.ts"];
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.startsWith("lab/") && !PAINTERS.includes(f));

it("nobody but the wheel names the pictures whose pixels go once it is painted", () => {
  const painted = Object.entries(art).filter(([name, a]) => a.bundle === "wheel" || name.startsWith("nw_sector_")).map(([name]) => name);
  expect(painted.length).toBeGreaterThan(15);
  // («rim» is a word of other lists too: as a picture it is asked for by tex, pic, blit or smooth)
  const asked = new RegExp(`(?:tex|pic|blit|smooth)\\((?:\\w+, ?)?"(?:${painted.join("|")})"|"(?:${painted.filter((n) => n !== "rim").join("|")})"`);
  expect(files.filter((f) => asked.test(readFileSync(join(SRC, f), "utf8")))).toEqual([]);
});
