// The «tap here» hint: its words on the game's capsule plate, the plate as wide as the words and their side room. The gold
// words never lie right on the rays or the wheel, where gold on gold is not read.
import { Container, type Sprite } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { capsule } from "./frames";
import { pic } from "./kit";
import type { Sheen } from "./sheen";
import { isRtlText, Sticker } from "./sticker";

const H = uiLook.hint;

/** Puts the plate and its words into `into`, around its origin; `light`: the running light over them. */
export function hintPlate(into: Container, text: string, light?: Sheen): Sticker {
  const word = new Sticker({ text, role: "head", fit: H.maxW - H.pad * 2 });
  const w = word.textWidth + H.pad * 2, plate = capsule(w, H.h);
  plate.position.set(-w / 2, -H.h / 2);
  into.addChild(plate, word);
  if (light) into.addChild(light.box(-w / 2, -H.h / 2, w, H.h));
  return word;
}

/** The same plate with words that change; a «★» at their end is the drawn star of a price. Origin: its middle. */
export class HintPlate extends Container {
  private plate = capsule(H.h * 2, H.h);
  private word: Sticker;
  private star: Sprite = pic("rb_star", H.star);
  private v = "";
  /** `shown`: the plate's scale on the screen; `room`: the width it may take (a small window draws it small, its words keep their size) */
  constructor(shown: number, private room: number = H.maxW) {
    super({ label: "hintPlate" });
    this.word = new Sticker({ text: "", role: "head", shown });
    this.addChild(this.plate, this.word, this.star);
  }
  get text(): string {
    return this.v;
  }
  set text(v: string) {
    this.say(v);
  }
  /** new words, with their shorter wording for a plate too narrow for them */
  say(v: string, short?: string): void {
    if (v === this.v) return;
    this.v = v;
    const price = v.endsWith("★"), tail = price ? H.starGap + H.star : 0;
    this.word.setFit(this.room - H.pad * 2 - tail);
    this.word.say(price ? v.slice(0, -1).trim() : v, short);
    const w = this.word.textWidth + tail, dir = isRtlText(v) ? -1 : 1;
    this.star.visible = price;
    this.word.x = (-dir * tail) / 2;
    this.star.x = (dir * (w - H.star)) / 2;
    this.plate.resize(w + H.pad * 2, H.h);
    this.plate.position.set(-w / 2 - H.pad, -H.h / 2);
  }
}
