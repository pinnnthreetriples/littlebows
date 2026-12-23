// The one back button of the game (owner 2026-12-14): the round gold arrow `bt_back`, drawn with `bt_next`, the cross and
// the plus. Every screen with a way back uses it: the game, the secret room, the profile, the owner's editor, and (drawn
// under its DOM button) the page of the previews. tests/unit/back-button.test.ts keeps it the only one. «Барабаны» give it a
// face of their own violet enamel (`face`): the same button, only its picture is of the theatre.
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { pressable, sharpPic } from "./kit";

export type BackArrow = Container & { arrow: Container };

/** The back arrow; right-to-left mirrors its `arrow` (scale.x). Without `onTap` it is only a picture (the previews' DOM
 *  button over it takes the tap). */
export function backArrow(onTap?: () => void, face?: Container): BackArrow {
  const B = uiLook.back;
  const c = new Container({ label: "back" }) as BackArrow;
  const arrow = new Container();
  arrow.addChild(face ?? sharpPic("bt_back", B.size));
  c.addChild(arrow);
  c.arrow = arrow;
  if (onTap) pressable(c, onTap, { hit: { ...B.hit } });
  return c;
}
