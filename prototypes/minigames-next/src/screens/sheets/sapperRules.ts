// «КАК ИГРАТЬ» of «Сапёр» (owner 2026-12-21): the rules in three lines, each beside a picture of the field's own drawings
// in layers (the hat, three clappers, the bomb), a small line on what a game costs, and «ИГРАТЬ». It opens before the
// first-game lesson for a newcomer and by the «?» beside the arrow for everyone (scenes/sapper.ts). Its look:
// design/parts/sapper.ts `rules`.
// Nothing of it is made in the frame it opens (core/ahead.ts): the scene runs `rulesAhead`'s steps a few a frame as it comes in —
// the letters a word at a time, the baked pictures one by one, a line at a time, each line drawn once unseen — and keeps the lines
// (`Rules`) for all its openings. Made in one go at the opening, the window took 476 ms of work in two frames at a processor 4 times
// slower (2026-12-21), and 68 ms again at every later opening.
import { Container, Sprite, type TextureSource } from "pixi.js";
import type { Step } from "../../core/ahead";
import { tex, warm } from "../../core/assets";
import { homeLook } from "../../design/parts/home";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { D2R } from "../../fx/curves";
import { Rig } from "../../games/sapper/parts";
import { t as tr } from "../../services/i18n";
import { wordsOf } from "../../ui/intro/words";
import { sharpPic, warmWord } from "../../ui/pixi/kit";
import { lampBakes } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";
import { ctaW, Rules, wave, type Icon } from "./rulesLines";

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

const TITLE = (): string => tr("sapper.rules.title");
const LINES = [[hatIcon, "sapper.rules.hats"], [clapsIcon, "sapper.rules.three"], [bombIcon, "sapper.rules.bomb"]] as const;

const make = (): Rules => new Rules(LINES, tr("sapper.rules.go"), tr("sapper.rules.cost"));
let kept: Rules | null = null;
/** the pictures the sheet's frame draws (its ribbon, panel and cross), as the last dry sheet had them */
let frame: TextureSource[] = [];
/** The letters of the window's words and its baked pictures, a small step each, put at the end of the queue `q`: they need no picture of the game itself, so the home
 *  makes them while it rests (main.ts), and the scene only what is still missing (the scene's own «?» button is one of the pictures). */
export function rulesLetters(q: Step[]): void {
  for (const key of ["sapper.rules.hats", "sapper.rules.three", "sapper.rules.bomb", "sapper.rules.cost"] as const)
    for (const w of wordsOf(tr(key))) for (const p of w.pieces) q.push(() => warmWord(p.gold || p.link ? "hot" : "text", p.text));
  // a sheet that is never shown: its ribbon's letters are drawn with it, its frame's pictures a step each, then the button's
  q.push(() => {
    const dry = Sheet.dry({ title: TITLE(), tone: "legend" });
    q.unshift(...dry.frameSteps(), ...lampBakes(ctaW()), () => void sharpPic("cx_base", homeLook.starsChip.h).destroy(), () => {
      frame = dry.frameSources();
      dry.drop();
    });
  });
}

/** The whole window in steps, put at the end of the queue `q` (the scene runs them as it comes in): the letters and the baked pictures
 *  the home has not made, then the lines one by one, each drawn once unseen. `rulesReady` says when the last has run. */
export function rulesAhead(q: Step[]): void {
  kept?.destroy();
  const r = (kept = make());
  rulesLetters(q);
  LINES.forEach((_, i) => q.push(() => r.line(i), () => r.draw(i)));
  q.push(() => r.note(), () => r.draw(LINES.length), () => r.button(), () => r.draw(LINES.length + 1));
  // what the lines draw is on the graphics card before the sheet shows them, a picture a step
  q.push(() => q.unshift(...rulesSources().map((s) => () => warm([s]))));
}
/** the window is made: opening it makes nothing but the sheet's own frame */
export const rulesReady = (): boolean => !!kept?.whole;
/** the pictures the made window draws: the scene keeps them on the graphics card (core/assets.ts park) */
export const rulesSources = (): TextureSource[] => [...(kept?.sources() ?? []), ...frame];
/** The scene goes: the lines go with it (their pictures are the scene's). */
export function dropRules(): void {
  kept?.destroy();
  kept = null;
}

export async function openSapperRules(): Promise<void> {
  const s = await Sheet.open({ title: TITLE(), tone: "legend", bundles: ["sapper"] });
  // the scene made the lines ahead; opened without it (or before it had the time), they are made here, in one go
  const r = (kept ??= make());
  r.finish();
  r.onGo = () => s.close();
  const h = r.lay(s);
  s.content.addChild(...r.rows);
  s.keep(...r.rows);
  s.tick(r.tick);
  s.present(h, r.rows);
  await s.done;
}
