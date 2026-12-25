// The one back button of the game (owner 2026-12-14): the round gold arrow `bt_back`, drawn with `bt_next`, the cross and
// the plus. Every screen with a way back uses it: the game, the secret room, the profile, the owner's editor, and (drawn
// under its DOM button) the page of the previews. tests/unit/back-button.test.ts keeps it the only one.
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { touch } from "../../design/tokens";
import { pressable, sharpPic } from "./kit";

export type BackArrow = Container & { arrow: Container };

/** The back arrow; right-to-left mirrors its `arrow` (scale.x). Without `onTap` it is only a picture (the previews' DOM
 *  button over it takes the tap). */
export function backArrow(onTap?: () => void): BackArrow {
  const B = uiLook.back;
  const c = new Container({ label: "back" }) as BackArrow;
  const arrow = new Container();
  arrow.addChild(sharpPic("bt_back", B.size));
  c.addChild(arrow);
  c.arrow = arrow;
  if (onTap) pressable(c, onTap, { hit: { ...B.hit }, tone: touch.tone.away }); // (every way back sounds the same: core/nav.ts `back`)
  return c;
}
