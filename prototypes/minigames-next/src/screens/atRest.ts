// What the home fetches and makes ahead once it rests (main.ts, `untilIdle`), a piece of its own: the start does not download it.
import { aheadAtRest } from "../core/ahead";
import { acquire, behind, release } from "../core/assets";
import { untilIdle } from "../core/loop";
import { activeScene, navBusy } from "../core/nav";
import { cta } from "../design/tokens";
import { reelsOpen, sapperOpen } from "../services/game";
import { lampBakes, violetGlassSteps } from "../ui/pixi/lampButton";
import { warmLetters } from "../ui/pixi/kit";
import { PlateLine, type NoticeKind } from "../ui/pixi/plateLine";
import { forgetWays } from "../ui/pixi/smooth";
import { fetchSheets, prizesAtRest } from "./sheets";

export function homeRests(): void {
  // the pieces the home opens: the win window, the chest and its deck, the withdrawal's sheet, the way into the room
  void import("../games/wheel/win").catch(() => undefined);
  void import("../games/chest/open").catch(() => undefined);
  void import("../fx/portal").catch(() => undefined);
  void import("../ui/noticeShow").catch(() => undefined);
  fetchSheets();
  // the violet glass of the pay buttons is made pixel by pixel: in one go it stopped the first such window for 110–150 ms on a slow phone
  aheadAtRest((q) => void q.push(...violetGlassSteps()));
  const sheets = sheetsAhead().catch(() => undefined);
  prizesAtRest();
  // «Сапёр» shows «КАК ИГРАТЬ» at every entry: its letters and baked pictures are made while the home rests, a step a frame
  const rules = sapperOpen() ? import("./sheets/sapperRules").then((m) => aheadAtRest(m.rulesLetters), () => undefined) : undefined;
  // «Барабаны», where they are open to him: their piece of the page and what they paint by code (scenes/reels.ts), behind the rules
  if (reelsOpen()) void Promise.all([sheets, rules]).then(() => import("../scenes/reels")).then((m) => m.reelsAtRest(), () => undefined);
  // the plates of the short messages, the last: before the rules they kept a quick player's «КАК ИГРАТЬ» from being made in time (CI 2026-12-22)
  void Promise.all([sheets, rules]).then(() => aheadAtRest((q) => void q.push(...plateSteps(), forgetWays)));
}

const PLATES: readonly NoticeKind[] = ["stars", "tries", "done", "wait", "net", "alert", "soon"];
/** The pictures and the letters of every plate, a kind a step: the first one shown makes nothing. */
const plateSteps = (): (() => void)[] => [
  () => warmLetters("row"),
  ...PLATES.map((k) => () => new PlateLine(k, "").destroy({ children: true })),
];

/** What every sheet is made of: its frame, its button (three widths in the whole game, design/tokens.ts `cta`); and the two windows of the
 *  wallet, the first thing a player taps: the shop of tries (its small sheet of pictures stays on the graphics card) and the withdrawal's */
async function sheetsAhead(): Promise<void> {
  await behind("win", "shop");
  // the line may have stood while the player went into a game: the pictures go to the graphics card on the home, not under his «КАК ИГРАТЬ»
  await untilIdle(() => activeScene()?.id === "home" && !navBusy());
  const [{ Sheet }, w, shop] = await Promise.all([import("./sheets/base"), import("./sheets/withdraw"), import("./sheets/shop"),
    acquire("win", "atRest", undefined, true), acquire("shop", "home", undefined, true)]);
  release("win", "atRest");
  aheadAtRest((q) => {
    q.push(() => {
      const dry = Sheet.dry({ title: "", tone: "epic" });
      q.push(...dry.frameSteps(), () => dry.drop());
      for (const { w } of Object.values(cta)) q.push(...lampBakes(Sheet.ctaW(w)));
      for (const { w } of [cta.main, cta.compact]) q.push(...lampBakes(Sheet.ctaW(w), true).slice(0, 1));
      shop.shopSpare.keep(q);
      w.withdrawSpare.keep(q);
    });
  });
}
