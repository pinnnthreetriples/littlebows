// The wand: it flies in from the side, swings back, touches the hat and goes. One for the field.
import { glow } from "../../fx/textures";
import { D2R } from "../../fx/curves";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import type { Hat } from "./hat";
import { mote, stars, type Field } from "./field";
import { Body, glint, light, play, Rig } from "./parts";
import type { Track } from "../../design/parts/sapper";

const L = sapperLook.wand, A = sapperArt.wand, K = A.k;
/** from the grip to the star */
const REACH = (A.grip - A.star) * K;

export class Wand extends Body {
  private rig = new Rig(A.layers, K, A.size[0] / 2, A.grip);
  private glow = light(glow(), L.glow.size, L.glow.size);
  private glint = glint("fx_glint", L.glint.size);
  constructor(private field: Field) {
    super({ label: "wand" });
    for (const s of [this.glow, this.glint]) s.stand(0, -REACH);
    this.addChild(this.rig, this.glow, this.glint);
    this.visible = false;
  }

  /** It comes to the hat and touches it `L.contact` s later. */
  touch(tl: gsap.core.Timeline, at: number, hat: Hat): void {
    // over the right column it comes from the left: from the right it would come from outside the screen
    const dir = hat.col === 2 ? -1 : 1, turn = L.deg * dir;
    const P = { x: hat.x + dir * L.touch.x, y: hat.y + L.touch.y };
    const grip = { x: P.x - REACH * Math.sin(turn * D2R), y: P.y + REACH * Math.cos(turn * D2R) };
    this.rest();
    this.rig.rest();
    this.stand(grip.x, grip.y);
    this.dx = L.from.x * dir;
    this.dy = L.from.y;
    this.deg = L.from.deg * dir;
    this.alpha = 0;
    this.visible = true;
    play(tl, this, mirrored(L.fly, dir), at);
    play(tl, this, L.rise, at);
    play(tl, this.rig.one("tip"), mirrored(L.tip, dir), at);
    play(tl, this.glow, L.glow.track, at);
    play(tl, this.glint, L.glint.track, at);
    // the trail along the swing, the sparks of the touch
    const back = (L.fly[1][2].deg ?? 0) * dir * D2R, T = L.trail;
    const from = { x: grip.x + REACH * Math.sin(back), y: grip.y - REACH * Math.cos(back) };
    for (let i = 0; i < T.n; i++) {
      const u = (i + 0.5) / T.n;
      tl.call(() => mote(this.field, from.x + (P.x - from.x) * u, from.y + (P.y - from.y) * u - Math.sin(u * Math.PI) * T.bow), [], at + T.from + u * T.time);
    }
    tl.call(() => stars(this.field, P.x, P.y, 10), [], at + L.contact);
    play(tl, hat.body, L.touched, at + L.contact);
    const last = L.fly[L.fly.length - 1];
    tl.set(this, { visible: false }, at + last[0] + last[1]);
  }
}
/** the same motion from the other side */
const mirrored = (t: Track, dir: number): Track => (dir > 0 ? t : t.map(([a, d, to, e]) => [a, d, { ...to, ...(to.dx === undefined ? {} : { dx: -to.dx }), ...(to.deg === undefined ? {} : { deg: -to.deg }) }, e]));
