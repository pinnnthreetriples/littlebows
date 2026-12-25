// The magician's hat of a big win: it falls and is pressed by the ground, swallows what is drawn into it, gulps, bursts with coins; at the end it comes once more
// for the whole scene. What goes in or comes out lies between its picture and its lip: the same picture cut along the near edge of its mouth.
import { Container } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, inCubic, inQuad, keyed, lerp, mixTint, outBack, outQuad } from "../../../fx/curves";
import { Cut } from "../cut";
import { middle, part, spr, whiteLight } from "../parts";

const H = bigLook.hat, N = H.lip.length;
const lip = (): Cut => new Cut(part("rl_bw_hat"), [...H.lip, ...H.lip.map(([x]) => [x, 0.42] as const)], Array.from({ length: N - 1 }, (_, i) => [i, i + 1, N + i, N + i, i + 1, N + i + 1]).flat()); // not-look: down to the foot of the brim

export class Hat {
  readonly body = spr("rl_bw_hat");
  /** what hides the coins as they rise; what hides the scene as it sinks in */
  readonly lips = [lip(), lip()] as const;
  /** the light in its mouth, for the layer of the lights; the column of light over it, for the lights behind the title */
  readonly shine = new Container({ label: "bigHatShine" });
  private readonly glow = middle(whiteLight());
  readonly column = middle(whiteLight());
  /** where it stands; the last press (how hard, s since), how hot its mouth is */
  private y = 0;
  private hard = 0;
  private since = Infinity;
  private hot = 0;
  private clock = 0;
  /** s since it gathered itself to throw a handful of coins; how hard */
  private pumped = Infinity;
  private pumps = 1;
  constructor() {
    this.glow.tint = H.glow.tint;
    this.glow.blendMode = this.column.blendMode = "add";
    this.column.anchor.y = 1; // not-look: it stands on its foot
    this.shine.addChild(this.glow);
    this.hide();
  }
  hide(): void {
    this.body.visible = this.shine.visible = this.column.visible = false;
    this.pumped = Infinity;
    for (const l of this.lips) l.visible = false;
    this.since = H.over / H.w; // not-look: long since
    this.hot = this.called = this.strain = 0;
  }
  /** `y`: its middle where it stands, the show's units */
  place(y: number): void {
    this.y = y;
  }
  /** the middle of its mouth where it stands */
  get mouth(): number {
    return this.y + H.mouth * H.k;
  }
  /** it is struck from above, or by what bursts out of it: pressed and rings; below 0: it is drawn out first */
  press(k: number): void {
    this.hard = k;
    this.since = this.strain = 0;
  }
  /** it gathers itself and throws: `k` how hard */
  pump(k: number): void {
    this.pumped = 0;
    this.pumps = k;
  }
  /** Before it bursts: `s` s are left. What has gone in fills it, then it crouches and trembles harder and harder: the burst comes out of that crouch. */
  load(s: number): void {
    const L = H.load, down = clamp01(1 - s / L.s);
    this.strain = L.down * outQuad(down) + L.shake * down * Math.sin(this.clock * L.hz) - L.full * bell(1 - (s - L.s) / L.fill);
  }
  private strain = 0;
  /** its mouth blazes */
  blaze(k: number): void {
    this.hot = Math.max(this.hot, k);
  }
  /** how much light stands over it as it comes for the whole show, 0..1 */
  called = 0;
  /** `fall`: how far it has fallen from over the screen, 0..1; `up`: how far it has risen from under the console, 0..1 (1: it stands); `beat`: what is left of a beat;
   *  `burn`: how hot its mouth stays; `which`: whose lip hides what (0: what rises, 1: what sinks) */
  step(dt: number, fall: number, up: number, beat: number, burn: number, which: 0 | 1): void {
    const { body, lips, shine, glow, column } = this;
    this.since += dt;
    this.pumped += dt;
    this.clock += dt;
    this.hot = Math.max(burn, this.hot * Math.exp(-dt * H.damp / 2));
    const e = Math.exp(-this.since * H.damp), p = -this.pumps * keyed(H.pump, this.pumped) + this.hard * e * Math.cos(this.since * H.w) + this.strain + H.thump * beat + (burn > 0 ? H.tremble * Math.sin(this.clock * H.hz) : 0), tall = body.texture.height * H.k;
    const drop = inQuad(clamp01(fall)), k = H.k, sy = 1 - p, sx = 1 + p * 0.7; // not-look: it keeps its volume
    // its foot stands still while it is pressed
    body.position.set(0, lerp(H.from, this.y, drop) + (tall * (1 - sy)) / 2 + (1 - outBack(up)) * tall * 1.3); // not-look: a little more than its height
    body.scale.set(k * sx, k * sy);
    body.rotation = H.turn * (1 - inCubic(fall));
    body.visible = fall > 0 && up > 0;
    for (let i = 0; i < lips.length; i++) {
      const l = lips[i];
      l.visible = body.visible && i === which;
      l.position.copyFrom(body.position);
      l.scale.copyFrom(body.scale);
      l.rotation = body.rotation;
    }
    shine.visible = column.visible = body.visible && Math.max(this.hot, this.called) > bigLook.few;
    if (!shine.visible) return;
    const y = body.y + H.mouth * k * sy, flick = 1 + H.thump * Math.sin(this.clock * H.hz);
    glow.position.set(0, y);
    const { called } = this, G = H.glow.called;
    glow.setSize(H.glow.w * k * sx * flick * lerp(1, G.wide, called), H.glow.h * k * flick * lerp(1, G.high, called));
    glow.tint = mixTint(H.glow.tint, G.tint, called);
    glow.alpha = Math.min(1, H.glow.a * Math.max(this.hot, called));
    column.position.set(0, y + H.column.w / 2);
    column.setSize(H.column.w * flick * lerp(1, H.column.calledW, called), H.column.h);
    column.alpha = Math.min(1, Math.max(H.column.a * this.hot, H.column.called * called));
    column.tint = H.column.tints[burn > 0 ? 1 : 0];
  }
}
