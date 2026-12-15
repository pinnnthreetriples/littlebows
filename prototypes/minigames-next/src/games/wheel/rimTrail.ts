// THE RIM'S TRAIL (owner 2026-12-15: «подсказка не следует за пальцем и выглядит плохо, она должна быть полупрозрачной,
// нормальная красивая полоса»): a soft half-transparent arc of light on the wheel's lamp row, bright at its head and
// fading to the tail, with no hard edge or end. It is a string of soft glows laid along the arc (`playLook.trail.points`, 36 of them in two sizes:
// a milky core and a wide tinted haze, both in normal blend: they read on the bright lamps, where added light is lost), each one more opaque and
// bigger than the one behind it; the glows overlap into one smooth band, and the head has a bigger glow of its own. The
// pictures are the game's glow, drawn once: no Graphics redrawn per frame, no filter, no baked strips. Drawn inside the
// wheel's root (wheel units), so it follows its scale and shake.
//   RimTrail    draws an arc through the angles it is given (the swipe hint gives two, the finger its whole path);
//   FingerTrail follows a finger: the head under its angle round the wheel's centre, the tail the path of the last
//               250 ms, a flash and a fade-out on release (`playLook.finger`).
import { Container, Sprite } from "pixi.js";
import { palette } from "../../design/tokens";
import { playLook } from "../../design/parts/play";
import { glow as glowTex } from "../../fx/textures";

const T = playLook.trail, F = playLook.finger;

export class RimTrail extends Container {
  private core: Sprite[] = [];
  private haze: Sprite[] = [];
  private head = new Sprite(glowTex());
  /** how big the head's glow is now, as a share of its size (a flash makes it bigger) */
  headK = 1;

  /** `r`: the radius of the lamp row (wheel units); `night`: the room's colours */
  constructor(private r: number, night = false) {
    super({ label: "rimTrail" });
    this.eventMode = "none";
    this.visible = false;
    const C = T.colors[night ? "night" : "day"];
    const bead = (tint: number, add: boolean): Sprite => {
      const s = new Sprite(glowTex());
      s.anchor.set(0.5);
      s.tint = tint;
      if (add) s.blendMode = "add";
      return s;
    };
    for (let i = 0; i < T.points; i++) {
      this.haze.push(bead(palette[C.haze], false));
      this.core.push(bead(palette[C.ribbon], false));
    }
    this.head.anchor.set(0.5);
    this.head.blendMode = "add";
    this.head.tint = palette[C.head];
    // the hazes (a tinted veil in normal blend: added light would vanish on the bright lamp row), the milky cores over them,
    // then the head's glow (added)
    this.addChild(...this.haze, ...this.core, this.head);
  }

  /** Draws the arc through `angles` (rad, 0 = right, clockwise; the oldest first) at strength `k` (0..1). One angle, or a
   *  path that has not moved, shows only the head's glow. Hidden at strength 0. */
  set(angles: readonly number[], k: number): void {
    if (k <= T.minStrength || angles.length === 0) {
      this.visible = false;
      return;
    }
    this.visible = true;
    // one screen px in wheel units, from the root's own scale (the camera, the stage)
    const wt = this.parent?.worldTransform, u = 1 / ((wt && Math.hypot(wt.a, wt.b)) || 1);
    const first = angles[0], last = angles[angles.length - 1];
    const moved = angles.length > 1 && Math.abs(last - first) > T.minSpan;
    const n = this.core.length - 1;
    for (let i = 0; i <= n; i++) {
      const c = this.core[i], h = this.haze[i];
      c.visible = h.visible = moved;
      if (!moved) continue;
      const x = (i / n) * (angles.length - 1), j = Math.min(angles.length - 2, Math.floor(x));
      const a = angles[j] + (angles[j + 1] - angles[j]) * (x - j), f = i / n;
      const px = this.r * Math.cos(a), py = this.r * Math.sin(a);
      c.position.set(px, py);
      h.position.set(px, py);
      // each glow is bigger and more opaque than the one behind it: the tail thins out to nothing
      const g = Math.pow(f, T.along);
      c.width = c.height = T.width * u * (T.tail + (1 - T.tail) * f);
      h.width = h.height = T.haze.width * u * (T.tail + (1 - T.tail) * f);
      c.alpha = T.alpha * k * g;
      h.alpha = T.haze.alpha * k * g;
    }
    this.head.position.set(this.r * Math.cos(last), this.r * Math.sin(last));
    this.head.width = this.head.height = T.head.size * u * this.headK;
    this.head.alpha = Math.min(1, T.head.alpha * k * Math.max(1, this.headK));
  }

  hide(): void {
    this.visible = false;
  }
}

/** The trail of a finger on the rim: the head under the finger's angle round the wheel's centre, the tail the path of
 *  the last `finger.window` s. `begin` / `move` / `release` / `cancel` are the finger's; `update` runs every frame. Times in ms. */
export class FingerTrail {
  readonly view: RimTrail;
  private hist: { t: number; a: number }[] = [];
  /** the finger's angle, unwrapped over turns */
  private cur = 0;
  private raw = 0;
  private state: "off" | "drag" | "out" = "off";
  private out: { t0: number; dir: number; len: number } = { t0: 0, dir: 0, len: 1 };

  constructor(r: number, night = false) {
    this.view = new RimTrail(r, night);
  }

  private unwrap(a: number): void {
    let d = a - this.raw;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.raw = a;
    this.cur += d;
  }

  /** a finger came down on the rim at angle `a` (rad) */
  begin(a: number, t: number): void {
    this.raw = this.cur = a;
    this.hist = [{ t, a }];
    this.state = "drag";
  }

  move(a: number, t: number): void {
    if (this.state !== "drag") return;
    this.unwrap(a);
    this.hist.push({ t, a: this.cur });
  }

  /** the finger lifted (`dir`: +1 clockwise, −1 against, 0 none): a flash at the head, then it goes out pushed on */
  release(t: number, dir: number): void {
    if (this.state !== "drag") return;
    this.state = "out";
    this.out = { t0: t, dir, len: F.out * 1000 };
  }

  /** the browser took the finger away: it goes out quickly, where it is */
  cancel(t: number): void {
    if (this.state !== "drag") return;
    this.state = "out";
    this.out = { t0: t, dir: 0, len: F.cancel * 1000 };
  }

  /** where the head is (the angle the finger is at), or null when there is no trail */
  get head(): number | null {
    return this.state === "off" ? null : this.cur;
  }

  /** every frame; `t` ms on the frame's clock */
  update(t: number): void {
    if (this.state === "off") return;
    const h = this.hist, keep = t - F.window * 1000;
    while (h.length > 2 && h[1].t < keep) h.shift();
    // the tail is the path of the last window; a finger that stopped long ago is only a head
    let from = 0;
    while (from < h.length - 1 && h[from].t < keep) from++;
    while (from < h.length - 1 && Math.abs(h[h.length - 1].a - h[from].a) > F.maxSpan) from++;
    const angles = h.slice(from).map((p) => p.a);
    if (this.state === "drag") {
      this.view.headK = 1;
      this.view.set(angles, 1);
      return;
    }
    const u = Math.min(1, (t - this.out.t0) / this.out.len);
    if (u >= 1) {
      this.state = "off";
      this.view.hide();
      return;
    }
    // out: the whole trail slides on in the throw's direction and fades; the head flashes at first
    const push = this.out.dir * F.push * (1 - (1 - u) * (1 - u));
    this.view.headK = 1 + (F.flash - 1) * (1 - u);
    this.view.set(angles.map((a) => a + push), 1 - u);
  }

  dispose(): void {
    this.view.destroy({ children: true, context: true });
  }
}
