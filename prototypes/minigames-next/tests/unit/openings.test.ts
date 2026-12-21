// Every window (a sheet) and every screen (a scene) of the game has a check of what its opening costs
// (tests/perf/openings.ts → tests/bot/open-budget.spec.ts), or stands in the list of those that were there before the check.
// That list is frozen here: a new window cannot be added to it, only checked.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPENINGS, UNCHECKED } from "../perf/openings";

const SRC = join(__dirname, "../../src");
/** as it was on 2026-12-21: this list only loses lines */
const FROZEN = new Set([
  "scenes/home.ts", "scenes/room.ts", "screens/profile.ts", "screens/staking.ts", "screens/editor.ts", "screens/samples.ts",
  "screens/sheets/freeVideo.ts", "screens/sheets/key.ts", "screens/sheets/lure.ts", "screens/sheets/offer.ts", "screens/sheets/shop.ts",
  "screens/sheets/stake.ts", "screens/sheets/stakeIntro.ts", "screens/sheets/telegramOnly.ts", "screens/sheets/topup.ts",
  "screens/sheets/topupOwn.ts", "screens/sheets/withdraw.ts", "screens/sheets/payChoice.ts",
]);

/** the files that open something: a sheet (`Sheet.open(`) or a scene (`implements Scene`) */
function openers(): string[] {
  const out: string[] = [];
  for (const dir of ["scenes", "screens", "screens/sheets"])
    for (const f of readdirSync(join(SRC, dir)))
      if (f.endsWith(".ts") && /\bSheet\.open\(|\bimplements Scene\b/.test(readFileSync(join(SRC, dir, f), "utf8"))) out.push(`${dir}/${f}`);
  return out.sort();
}

describe("opening checks", () => {
  const checked = new Set<string>(OPENINGS.flatMap((o) => o.src));
  it("every window and screen has an opening check", () => {
    const missing = openers().filter((f) => !checked.has(f) && !UNCHECKED.includes(f));
    expect(missing, "a new window or screen: add it to OPENINGS in tests/perf/openings.ts with a driver in tests/bot/open-budget.spec.ts (docs/CODE-RULES.md «A new window or screen»)").toEqual([]);
  });
  it("the list of unchecked ones only shrinks", () => {
    expect(UNCHECKED.filter((f) => !FROZEN.has(f)), "a new file cannot be put among the unchecked: write its check").toEqual([]);
    expect(UNCHECKED.filter((f) => checked.has(f)), "it has a check now: take it out of UNCHECKED").toEqual([]);
    expect([...UNCHECKED, ...checked].filter((f) => !existsSync(join(SRC, f))), "a file that is gone").toEqual([]);
  });
  it("a budget is zero unless a dated ceiling says why not", () => {
    const loose = OPENINGS.filter((o) => (o.budget.canvases > 0 || o.budget.uploadMp > 0 || o.budget.slowFrames > 0) && !("ceiling" in o && /20\d\d-\d\d-\d\d/.test(String(o.ceiling))));
    expect(loose.map((o) => o.id)).toEqual([]);
  });
});
