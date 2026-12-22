// «КАК ИГРАТЬ» of «Сапёр» (owner 2026-12-21): the rules in three lines, each beside a picture of the field's own drawings
// in layers (the hat, three clappers, the bomb), a small line on what a game costs, and «ИГРАТЬ». It opens before the
// first-game lesson for a newcomer and by the «?» beside the arrow for everyone (scenes/sapper.ts). Its look:
// design/parts/sapper.ts `rules`.
// Nothing of it is made in the frame it opens (core/ahead.ts): the scene runs `rulesAhead`'s steps a few a frame as it comes in —
// the letters a word at a time, the baked pictures one by one, a line at a time, each line drawn once unseen — and keeps the lines
// (rulesLines.ts `RulesWindow`) for all its openings. Made in one go at the opening, the window took 476 ms of work in two frames at a processor 4 times
// slower (2026-12-21), and 68 ms again at every later opening.
import { Container, Sprite, type TextureSource } from "pixi.js";
import type { Step } from "../../core/ahead";
import { tex } from "../../core/assets";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { D2R } from "../../fx/curves";
import { Rig } from "../../games/sapper/parts";
import { t as tr } from "../../services/i18n";
import { RulesWindow, wave, type Icon } from "./rulesLines";

const R = sapperLook.rules, A = sapperArt;
const HALF = [0.5, 0.5] as const; // not-look: the middle of a drawing

/** a drawing in layers, its longest side `size`, round its own middle (`mid`, shares of its size) */
function rig(d: { size: readonly number[]; layers: ConstructorParameters<typeof Rig>[0] }, size: number, mid: readonly number[] = HALF): Rig {
  return new Rig(d.layers, size / Math.max(d.size[0], d.size[1]), d.size[0] * mid[0], d.size[1] * mid[1]);
}

/** the hat on its brim: it bobs and leans */
function hatIcon(): Icon {
  const H = R.hat, node = new Container({ label: "rulesHat" }), r = rig(A.up, H.size, A.up.mid);
  node.addChild(r);
  return {
    node,
    tick: (t) => {
      const w = wave(t, H.period);
      r.y = -H.bob * Math.abs(w);
      r.rotation = H.deg * w * D2R;
    },
  };
}

/** three clappers in a row: each lifts and claps its stick in turn */
function clapsIcon(): Icon {
  const C = R.claps, node = new Container({ label: "rulesClaps" }), rigs: Rig[] = [];
  for (const at of C.at) {
    const r = rig(A.prizes.clap, C.size * at[2]);
    r.position.set(at[0] * C.step, at[1]);
    rigs.push(r);
  }
  // the middle one in front
  node.addChild(rigs[0], rigs[2], rigs[1]);
  return {
    node,
    tick: (t) => {
      for (let i = 0; i < rigs.length; i++) {
        const w = Math.max(0, wave(t, C.period, -i * C.lag)), r = rigs[i];
        r.y = C.at[i][1] - C.lift * w;
        const stick = r.one("stick");
        if (stick) stick.rotation = -C.swing * w * D2R;
      }
    },
  };
}

/** the bomb rocks; its flame flickers at the fuse's end */
function bombIcon(): Icon {
  const B = R.bomb, F = B.flame, node = new Container({ label: "rulesBomb" }), r = rig(A.bomb, B.size);
  const k = B.size / Math.max(A.bomb.size[0], A.bomb.size[1]), end = A.bomb.path[A.bomb.path.length - 1];
  const flame = new Sprite(tex(A.bomb.flame.art));
  flame.anchor.set(0.5);
  const fk = F.size / Math.max(flame.texture.width, flame.texture.height);
  flame.position.set((end[0] - A.bomb.size[0] / 2) * k, (end[1] - A.bomb.size[1] / 2) * k);
  r.addChild(flame);
  node.addChild(r);
  return {
    node,
    tick: (t) => {
      r.rotation = B.deg * wave(t, B.period) * D2R;
      flame.scale.set(fk * (F.lo + (F.hi - F.lo) * (0.5 + 0.5 * wave(t, F.period))));
    },
  };
}

const rules = new RulesWindow({
  title: () => tr("sapper.rules.title"),
  tone: "legend",
  lines: () => [[hatIcon, "sapper.rules.hats"], [clapsIcon, "sapper.rules.three"], [bombIcon, "sapper.rules.bomb"]],
  go: () => tr("sapper.rules.go"),
  cost: () => tr("sapper.rules.cost"),
});
export const rulesLetters = (q: Step[]): void => rules.letters(q);
export const rulesAhead = (q: Step[]): void => rules.ahead(q);
export const rulesSources = (): TextureSource[] => rules.sources();
export const dropRules = (): void => rules.drop();
export const openSapperRules = (): Promise<void> => rules.open(["sapper"], (s) => s.close());
