// The keep envelope (owner's approved mock-up, 2026-12-14): it rises under the kept card, the card slides between its
// back and front, the flap folds down, the wax seal stamps, the envelope pops and flies to the «ОСТАВИТЬ» button.
// The parts sit in the deck's sorted layer around the card (open flap and back under it, front, closed flap and seal
// over it). One envelope per kept card; it destroys itself when it lands.
import { cue } from "../../core/sound";
import gsap from "gsap";
import { Container } from "pixi.js";
import { stopTweens } from "../../core/tweens";
import { ease } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { pic } from "../../ui/pixi/kit";
import { D2R } from "../../fx/curves";
import { spray, type Env } from "./common";
import type { VideoCard } from "./card";

const E = deckLook.layout.envelope, K = deckLook.motion.keep;

/** plays the whole keep on `card` at the deck's card centre `foc` (scale s); flies to `to`; `z` = the card's layer */
export function keepInEnvelope(env: Env, layer: Container, card: VideoCard, foc: { x: number; y: number }, s: number, face: number, to: { x: number; y: number }, z: number, onLand: () => void): gsap.core.Timeline {
  const w = E.w * s, top = foc.y + E.dy * s;
  // the parts, each positioned by its top-left, then pivoted on the envelope's middle so the whole flies as one
  const back = pic("env_back", w, 0, 0), front = pic("env_front", w, 0, 0), open = pic("env_flap_open", w, 0, 0);
  const closed = pic("env_flap_closed", w, 0.5, 0), seal = pic("env_seal", E.seal * s);
  const x0 = foc.x - w / 2, mid = { x: foc.x, y: top + back.height / 2 };
  back.position.set(x0, top);
  front.position.set(x0, top + back.height - front.height);
  open.position.set(x0, top - open.height + E.flapLap * s);
  closed.position.set(foc.x, top);
  seal.position.set(foc.x, top + closed.height - E.sealUp * s + seal.height / 2);
  const under = new Container(), over = new Container();
  under.addChild(open, back);
  over.addChild(front, closed, seal);
  for (const c of [under, over]) {
    c.pivot.set(mid.x, mid.y);
    c.position.set(mid.x, mid.y);
  }
  under.zIndex = z - 1;
  over.zIndex = z + 1;
  layer.addChild(under, over);
  closed.scale.y = 0;
  closed.alpha = 0;
  seal.alpha = 0;
  const sealK = seal.scale.x;
  seal.scale.set(sealK * K.seal.from);
  const both = [under, over];
  const tl = gsap.timeline({
    onComplete: () => env.run(() => {
      for (const c of both) {
        stopTweens(c, c.scale);
        c.destroy({ children: true });
      }
      onLand();
    }),
  });
  for (const c of both) tl.fromTo(c, { y: mid.y + K.rise.dy * s, alpha: 0 }, { y: mid.y, alpha: 1, duration: K.rise.t, ease: ease.pop }, 0);
  tl.to(card, { x: foc.x, y: foc.y + K.lift.dy * s, rotation: 0, duration: K.lift.t, ease: ease.out }, 0);
  tl.to(card.scale, { x: face * K.lift.s, y: face * K.lift.s, duration: K.lift.t, ease: ease.out }, 0);
  tl.to(card, { y: foc.y + K.sink.dy * s, duration: K.sink.t, ease: ease.in }, K.sink.at);
  tl.to(back.scale, { y: back.scale.y * K.squash.sy, duration: K.squash.t, yoyo: true, repeat: 1 }, K.squash.at);
  tl.set(open, { alpha: 0 }, K.flap.at);
  tl.set(closed, { alpha: 1 }, K.flap.at);
  tl.to(closed.scale, { y: closed.scale.x, duration: K.flap.t, ease: ease.in }, K.flap.at);
  tl.set(card, { alpha: 0 }, K.hide);
  cue(tl, "stamp", K.seal.at + K.seal.t);
  tl.to(seal, { alpha: 1, duration: K.seal.t, ease: ease.inStrong }, K.seal.at);
  tl.to(seal.scale, { x: sealK, y: sealK, duration: K.seal.t, ease: ease.inStrong }, K.seal.at);
  tl.call(() => env.run(() => spray(env, K.glints.n, "fx_glint", mid.x, mid.y + K.glints.dy * s, K.glints.k)), [], K.glints.at);
  for (const c of both) {
    tl.to(c.scale, { x: K.pop.s, y: K.pop.s, duration: K.pop.t, yoyo: true, repeat: 1 }, K.glints.at);
    tl.to(c, { x: to.x, y: to.y, rotation: K.fly.rot * D2R, duration: K.fly.t, ease: ease.in }, K.fly.at);
    tl.to(c.scale, { x: K.fly.s, y: K.fly.s, duration: K.fly.t, ease: ease.in }, K.fly.at);
  }
  return tl;
}
