// The «tap here» hint: its words on the game's capsule plate, the plate as wide as the words and their side room. The gold
// words never lie right on the rays or the wheel, where gold on gold is not read.
import type { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { capsule } from "./frames";
import { Sticker } from "./sticker";

const H = uiLook.hint;

/** Puts the plate and its words into `into`, around its origin. */
export function hintPlate(into: Container, text: string, o: { letters?: boolean; hot?: boolean } = {}): Sticker {
  const word = new Sticker({ text, role: "head", fit: H.maxW - H.pad * 2, ...o });
  const w = word.textWidth + H.pad * 2, plate = capsule(w, H.h);
  plate.position.set(-w / 2, -H.h / 2);
  into.addChild(plate, word);
  return word;
}
