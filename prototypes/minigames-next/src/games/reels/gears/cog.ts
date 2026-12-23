// One gear of «Лови шестерёнки»: a gold wheel with a thickness that sways about an axis of its own; its face grows darker as it turns from the
// lamp and flashes when it looks at it. The crowned ones do not spin: they rock with the crown up. The glow and the tail lie under all the
// gears, the gleam and the ring that says «tap me» over them. A frame only turns what is made.
import { Container, type Sprite } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, lerp, mixTint, outCubic, TAU } from "../../../fx/curves";
import { spr } from "../parts";

const G = gearsLook.gear, H = G.halo, T = G.tail, C = G.call, L = G.light, R = G.rim, Q = G.royal;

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
  readonly royal: boolean;
  /** it stands on its edge and rolls: 1, it does not sway any more */
  calm = 0;
  readonly near: number;
  constructor(private readonly i: number, n: number) {
    const royal = (this.royal = i % G.royalEvery === G.royalEvery - 1), art = G.art[royal ? 1 : 0];
    this.way = i % 2 ? 1 : -1;
    this.hz = lerp(G.tiltHz[0], G.tiltHz[1], (i * 0.618) % 1); // not-look: spread evenly over the range
    this.near = royal ? Q.near : lerp(G.far, G.near, i / (n - 1));
    this.halo = spr("rl_glow");
    this.halo.tint = H.tints[royal ? 1 : 0];
    this.tail = spr("rl_fm_streak");
    this.tail.anchor.x = T.ax;
    this.under.addChild(this.halo, this.tail);
    for (let j = 0; j <= R.n; j++) {
      const flat = new Container(), face = spr(j < R.n ? "rl_ct_rim" : art);
      if (j < R.n) face.tint = mixTint(R.dark, R.tint, j / (R.n - 1));
      flat.addChild(face);
      this.flats.push(flat);
      this.faces.push(face);
      this.box.addChild(flat);
    }
    this.gleam = spr(art);
    this.shine.addChild(this.gleam);
    // the crown is over its circle: it turns about the middle of the wheel
    if (royal) for (const s of [this.faces[R.n], this.gleam]) s.anchor.set(Q.ax, Q.ay);
    this.over.addChild(this.shine, this.call);
    for (const s of [this.halo, this.tail, this.gleam, this.call]) s.blendMode = "add";
    this.box.cursor = "pointer";
    this.hide();
  }
  hide(): void {
    this.calm = 0;
    this.box.visible = this.under.visible = this.over.visible = false;
  }
  /** it turns so much, rad */
  roll(by: number): void {
    this.spin += by;
  }
  /** `x`, `y`: where; `k`: how big; `vx`, `vy`: how fast it goes; `t`: s since it was thrown; `white`: how much it blazes; `asks`: it calls the finger */
  pose(x: number, y: number, k: number, vx: number, vy: number, t: number, dt: number, white: number, asks: boolean): void {
    const { box, under, over, i } = this, flip = 1 - outCubic(t / G.flipS);
    this.spin += dt * this.way * G.spin;
    const tilt = G.tilt * Math.sin(t * this.hz * 2 + i) * (1 - this.calm) + flip * G.flips * TAU, axis = this.royal ? 0 : i + t * G.axisHz * this.way, c = Math.cos(tilt), s = Math.sin(tilt), out = c < 0 ? -s : s, flat = Math.abs(c) < G.flat ? (c < 0 ? -G.flat : G.flat) : c;
    const beat = asks ? ((t + i * 0.37) % C.every) / C.s : 1, size = k * (1 + (asks ? C.swell * bell(beat * 2) : 0)); // not-look: they do not all call at once
    // how much the face looks at the lamp, up on the left: -1 to 1
    const lit = out * (Math.cos(axis) * L.x + Math.sin(axis) * L.y), turn = this.royal ? Q.rock * Math.sin(t * Q.hz + i) + clamp01(Math.abs(vx) / G.run) * Math.sign(vx) * Q.lean : this.spin - axis;
    box.visible = under.visible = over.visible = true;
    box.position.set(x, y);
    over.position.set(x, y);
    under.position.set(x, y);
    box.rotation = this.shine.rotation = axis;
    box.scale.set(size);
    over.scale.set(size);
    for (let j = 0; j < this.flats.length; j++) {
      const f = this.flats[j];
      f.x = out * R.depth * (j / R.n - 0.5); // not-look: it turns about its middle
      f.scale.x = flat;
      this.faces[j].rotation = turn;
    }
    this.faces[R.n].tint = mixTint(L.dark, L.full, clamp01(L.rest + L.amp * lit));
    this.shine.scale.x = flat;
    this.gleam.rotation = turn;
    const off = (lit - L.at) / L.w;
    this.gleam.alpha = Math.max(white, L.a * Math.exp(-off * off));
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
