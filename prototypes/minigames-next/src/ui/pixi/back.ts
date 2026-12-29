// The game's own ways out: the back arrow (owner 2026-12-14: the round gold arrow `bt_back`, drawn with `bt_next`, the cross and the
// plus) and the close cross. Inside Telegram a screen has neither (owner 2026-12-26): the game takes the whole screen there, Telegram's
// own «Назад» stands over it and does the same (core/nav.ts), and two ways back one under the other spoiled the look. They are for where
// Telegram draws none: the web version of the bot, an old client. So a screen asks for `ownArrow` / `ownCross` and gets null when it needs
// none; nothing is made, no place is kept. tests/unit/back-button.test.ts holds every screen to it.
import { Container } from "pixi.js";
import type { Step } from "../../core/ahead";
import { hasBack } from "../../core/telegram";
import { uiLook } from "../../design/parts/ui";
import { touch } from "../../design/tokens";
import { pressable, sharpPic } from "./kit";

export type BackArrow = Container & { arrow: Container };

/** The back arrow, wherever the game is; right-to-left mirrors its `arrow` (scale.x). */
export function backArrow(onTap: () => void): BackArrow {
  const B = uiLook.back;
  const c = new Container({ label: "back" }) as BackArrow;
  const arrow = new Container();
  arrow.addChild(sharpPic("bt_back", B.size));
  c.addChild(arrow);
  c.arrow = arrow;
  pressable(c, onTap, { hit: { ...B.hit }, tone: touch.tone.away }); // (every way back sounds the same: core/nav.ts `back`)
  return c;
}
/** The way back of a screen: null where Telegram has its own. */
export const ownArrow = (onTap: () => void): BackArrow | null => (hasBack() ? null : backArrow(onTap));

export type CloseCross = Container & { sign: Container };

/** The close cross: the round frame `base` px wide with the × (`sign`: it flips) `size` px wide in it. What a tap does is its window's. */
export function closeCross(base: number, size: number, name: string): CloseCross {
  const c = new Container({ label: name }) as CloseCross;
  c.sign = new Container({ label: "closeX" });
  c.sign.addChild(sharpPic("cx_x", size));
  c.addChild(sharpPic("cx_base", base), c.sign);
  return c;
}
/** The cross of a window: null where Telegram's Back closes it. */
export const ownCross = (base: number, size: number, name: string): CloseCross | null => (hasBack() ? null : closeCross(base, size, name));
/** its pictures drawn ahead of the window, one a step; none where there is no cross */
export const crossSteps = (base: number, size: number): Step[] =>
  hasBack() ? [] : [() => void sharpPic("cx_base", base).destroy(), () => void sharpPic("cx_x", size).destroy()];
