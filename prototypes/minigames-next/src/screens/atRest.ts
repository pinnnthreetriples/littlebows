// What the home fetches and makes ahead once it rests (main.ts, `untilIdle`), a piece of its own: the start does not download it.
import { aheadAtRest } from "../core/ahead";
import { acquire, release } from "../core/assets";
import { cta } from "../design/tokens";
import { sapperOpen } from "../services/sapper";
import { lampBakes, violetGlassSteps } from "../ui/pixi/lampButton";
import { plateSteps } from "../ui/pixi/plateLine";
import { fetchSheets } from "./sheets";

export function homeRests(): void {
  // the pieces the home opens: the win window, the chest and its deck, the withdrawal's sheet, the way into the room
  void import("../games/wheel/win").catch(() => undefined);
  void import("../games/chest/open").catch(() => undefined);
  void import("../fx/portal").catch(() => undefined);
  fetchSheets();
  // the violet glass of the pay buttons is made pixel by pixel: in one go it stopped the first such window for 110–150 ms on a slow phone
  aheadAtRest((q) => void q.push(...violetGlassSteps()));
  // the plates of the short messages: a message comes in the middle of something else
  aheadAtRest((q) => void q.push(...plateSteps()));
  void sheetsAhead().catch(() => undefined);
  // «Сапёр» shows «КАК ИГРАТЬ» at every entry: its letters and baked pictures are made while the home rests, a step a frame
  if (sapperOpen()) void import("./sheets/sapperRules").then((m) => aheadAtRest(m.rulesLetters), () => undefined);
}

/** What every sheet is made of: its frame, its button (three widths in the whole game, design/tokens.ts `cta`); and the words of the
 *  withdrawal's, the longest of them */
async function sheetsAhead(): Promise<void> {
  const [{ Sheet }, w] = await Promise.all([import("./sheets/base"), import("./sheets/withdraw"), acquire("win", "atRest", undefined, true)]);
  release("win", "atRest");
  aheadAtRest((q) => {
    q.push(() => {
      const dry = Sheet.dry({ title: "", tone: "epic" }), inner = dry.inner;
      q.push(...dry.frameSteps(), () => dry.drop());
      for (const { w } of Object.values(cta)) q.push(...lampBakes(Sheet.ctaW(w)));
      for (const { w } of [cta.main, cta.compact]) q.push(...lampBakes(Sheet.ctaW(w), true).slice(0, 1));
      q.push(...w.withdrawAhead(inner));
    });
  });
}
