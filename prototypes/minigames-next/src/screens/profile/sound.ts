// The profile's two switches, «Музыка» and «Звуки».
import { Container } from "pixi.js";
import { accent, soundOn, turnSound, type Part } from "../../core/sound";
import { profileLook } from "../../design/parts/profile";
import { uiLook } from "../../design/parts/ui";
import { t as tr } from "../../services/i18n";
import { screenHit } from "../../ui/pixi/hit";
import { label, pressable, type Label } from "../../ui/pixi/kit";
import { Toggle } from "../../ui/pixi/toggle";

const S = profileLook.layout.sound, T = uiLook.toggle;
const WORDS = { music: "profile.music", effects: "profile.sounds" } as const;

/** `side`: how far the words and the switches keep from the card's edge and its middle */
export interface SoundBlock { root: Container; setW(w: number, side: number): void; texts(): void }
/** `free`: the tap is a tap, not the end of a scroll */
export function soundBlock(free: () => boolean): SoundBlock {
  const root = new Container({ label: "sound" });
  let half = 0, margin = 0;
  const halves = (["music", "effects"] as const).map((part: Part) => {
    const node = new Container({ label: part }), word: Label = label(" ", "row"), sw = new Toggle(soundOn(part));
    node.addChild(word, sw);
    pressable(node, () => {
      if (!free()) return;
      const on = !soundOn(part);
      if (!on) accent("wood");
      turnSound(part, on);
      sw.turn(on);
      if (on) accent("clasp");
    }, { tone: 0 });
    node.y = S.h / 2;
    root.addChild(node);
    return { part, node, word, sw };
  });
  const place = (): void => halves.forEach(({ part, node, word, sw }, i) => {
    // (its origin is its middle: a press shrinks it in its place)
    const end = half / 2 - margin;
    node.x = (i + 0.5) * half;
    sw.x = end - T.w / 2;
    word.text = tr(WORDS[part]);
    word.scale.set(Math.min(1, (2 * end - T.w - S.gap) / word.textWidth));
    word.x = -end;
    screenHit(node, { x: -half / 2, y: -S.h / 2, w: half, h: S.h });
  });
  return {
    root,
    setW(w, side) {
      half = w / 2;
      margin = side;
      place();
    },
    texts: () => void (half && place()),
  };
}
