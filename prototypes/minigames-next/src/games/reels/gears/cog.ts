// One gear of «Лови шестерёнки»: a jewelled wheel with a thickness that sways about an axis of its own, so that its face catches the light now
// and then; its glow and its tail lie under all the gears, the gleam and the ring that says «tap me» over them. A frame only turns what is made.
import { Container, type Sprite } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, lerp, outCubic, TAU } from "../../../fx/curves";
import { spr } from "../parts";

const G = gearsLook.gear, H = G.halo, T = G.tail, C = G.call;

export class Cog {
  /** the wheel itself; what shines under it; what shines over it */
  readonly box = new Container({ label: "gear" });
  readonly under = new Container({ label: "gearGlow" });
  readonly over = new Container({ label: "gearGleam" });
  readonly halo: Sprite;
  readonly tail: Sprite;
  private readonly flats: Container[] = [];
  private readonly faces: Sprite[] = [];
  private readonly gleam: Sprite;
  private readonly shine = new Container({ label: "gleamFlat" });
  private readonly call = spr("rl_bw_hoop");
  private spin = 0;
  private readonly way: number;
  private readonly hz: number;
  readonly near: number;
  constructor(private readonly i: number, n: number) {
    const royal = i % G.royalEvery === G.royalEvery - 1, art = G.art[royal ? 1 : 0], R = G.rim;
    this.way = i % 2 ? 1 : -1;
    this.hz = lerp(G.tiltHz[0], G.tiltHz[1], (i * 0.618) % 1); // not-look: spread evenly over the range
    this.near = lerp(G.far, G.near, i / (n - 1));
    this.halo = spr("rl_glow");
    this.halo.tint = H.tints[royal ? 1 : 0];
    this.tail = spr("rl_fm_streak");
    this.tail.anchor.x = T.ax;
    this.under.addChild(this.halo, this.tail);
    for (let j = 0; j <= R.n; j++) {
      const flat = new Container(), face = spr(art);
      if (j < R.n) face.tint = j ? R.tint : R.dark;
      flat.addChild(face);
      this.flats.push(flat);
      this.faces.push(face);
      this.box.addChild(flat);
    }
    this.gleam = spr(art);
    this.shine.addChild(this.gleam);
    this.over.addChild(this.shine, this.call);
    for (const s of [this.halo, this.tail, this.gleam, this.call]) s.blendMode = "add";
    this.box.cursor = "pointer";
    this.hide();
  }
  hide(): void {
    this.box.visible = this.under.visible = this.over.visible = false;
  }
  /** `x`, `y`: where; `k`: how big; `vx`, `vy`: how fast it goes; `t`: s since it was thrown; `white`: how much it blazes; `asks`: it calls the finger */
  pose(x: number, y: number, k: number, vx: number, vy: number, t: number, dt: number, white: number, asks: boolean): void {
    const { box, under, over, i } = this, R = G.rim, flip = 1 - outCubic(t / G.flipS);
    this.spin += dt * this.way * G.spin;
    const tilt = G.tilt * Math.sin(t * this.hz * 2 + i) + flip * G.flips * TAU, axis = i + t * G.axisHz * this.way, c = Math.cos(tilt), s = Math.sin(tilt), flat = Math.abs(c) < G.flat ? (c < 0 ? -G.flat : G.flat) : c;
    const beat = asks ? ((t + i * 0.37) % C.every) / C.s : 1, size = k * (1 + (asks ? C.swell * bell(beat * 2) : 0)); // not-look: they do not all call at once
    box.visible = under.visible = over.visible = true;
    box.position.set(x, y);
    over.position.set(x, y);
    under.position.set(x, y);
    box.rotation = this.shine.rotation = axis;
    box.scale.set(size);
    over.scale.set(size);
    for (let j = 0; j < this.flats.length; j++) {
      const f = this.flats[j];
      f.x = -s * R.depth * (1 - j / R.n);
      f.scale.x = flat;
      this.faces[j].rotation = this.spin - axis;
    }
    this.shine.scale.x = flat;
    this.gleam.rotation = this.spin - axis;
    const off = (Math.sin(tilt) - G.gleam.at) / G.gleam.w;
    this.gleam.alpha = Math.max(white, G.gleam.a * Math.exp(-off * off));
    this.gleam.visible = this.gleam.alpha > gearsLook.few;
    this.halo.scale.set(H.k * size);
    this.halo.alpha = H.a + H.amp * Math.sin(t * H.hz + i);
    const v = Math.hypot(vx, vy), quick = clamp01((v - T.from) / (T.full - T.from));
    this.tail.visible = quick > gearsLook.few;
    this.tail.rotation = Math.atan2(vy, vx);
    this.tail.scale.set(T.k * size * (0.4 + quick), T.wide * size); // not-look: a slow one keeps a short tail
    this.tail.alpha = T.a * quick;
    this.call.visible = asks && beat < 1;
    this.call.scale.set(lerp(C.from, C.to, outCubic(beat)));
    this.call.alpha = C.a * (1 - beat) * (1 - beat);
  }
  fade(a: number): void {
    this.box.alpha = this.under.alpha = this.over.alpha = a;
  }
}
