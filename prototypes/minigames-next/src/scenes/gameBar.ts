// The top row of a game's screen (the wheel, «Сапёр», the secret room), one for all three: the wallet at its end and, where the game has
// rules, «?» past the wallet, at the margin (owner 2026-12-21); at its start the back arrow, where Telegram has no Back of its own
// (ui/pixi/back.ts), else its room is the wallet's too. On a screen too narrow for them all the wallet ends at the margin and «?» stands
// under its end. Right-to-left: the other way round.
import { areas, type Layout } from "../core/layout";
import { homeLook as H } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { uiLook } from "../design/parts/ui";

export interface GameBar {
  /** the arrow's middle, where there is one */
  back: { x: number; y: number };
  /** the wallet row's origin, and how wide it may grow (ui/pixi/walletRow.ts `room`) */
  wallet: { x: number; y: number; room: number };
  /** the middle of «?» */
  help: { x: number; y: number };
}

/** `start`: the wallet row's left end in its own units (its right one is the stars chip's width); `help`: the size of «?» (0: none); `arrow`: there is a back arrow. */
export function gameBar(l: Layout, start: number, help = 0, arrow = true): GameBar {
  const { bar } = areas(l, { head: H.starsChip.h }), gap = H.walletRow.gap, mid = bar.y + bar.h / 2, edge = playLook.back.edge, right = bar.x + bar.w;
  // beside «?» half the chips' gap is enough room by the arrow: a 360 px phone has the three in the row
  const free = arrow ? bar.w - edge - uiLook.back.size / 2 - (help ? gap / 2 : gap) : bar.w;
  const fits = free - help - gap >= H.starsChip.w - start, taken = help && fits ? help + gap : 0;
  return {
    back: { x: l.rtl ? right - edge : bar.x + edge, y: mid },
    wallet: { x: l.rtl ? bar.x + taken - start : right - taken - H.starsChip.w, y: bar.y, room: free - taken },
    help: { x: l.rtl ? bar.x + help / 2 : right - help / 2, y: fits ? mid : bar.y + bar.h + gap + help / 2 },
  };
}
