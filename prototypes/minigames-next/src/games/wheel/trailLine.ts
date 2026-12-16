// THE LINE ON THE WHEEL behind the swipe hint's hand and the player's finger (owner 2026-12-16: «нейтральная полоса
// полупрозрачная белого цвета», «не прямой а дугой», «нужна обычная без всякой», «хвост чтобы исчезал»): one ordinary
// see-through white line of one width, one stroke. Its tail melts away through a gradient laid each frame from the tail
// to the head (one picture made once; no pieces, so no seams). Drawn inside the wheel's root (wheel units), so it follows
// its scale and shake; its width is in screen px (`playLook.trail`).
//   TrailLine   draws the line through the points it is given (the hint gives an arc, the finger its path);
//   FingerTrail follows a finger: the line's head right under it (its angle and its distance from the wheel's centre), its
//               length the path of the last `finger.window` s, a fade-out on release (`playLook.finger`).
import { FillGradient, Graphics, Matrix } from "pixi.js";
import { rgba } from "../../design/tokens";
import { playLook } from "../../design/parts/play";

const T = playLook.trail, F = playLook.finger;
const TAU = Math.PI * 2;

export class TrailLine extends Graphics {
  /** transparent at 0, opaque from `fade` on; aimed from the tail to the head every frame (its transform) */
  private grad = new FillGradient({
    start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, textureSpace: "global", textureSize: T.gradSize, // not-look: a unit gradient, aimed by its transform every frame
    colorStops: [{ offset: 0, color: rgba("white", 0) }, { offset: T.fade, color: rgba("white", 1) }, { offset: 1, color: rgba("white", 1) }],
  });

  /** `r`: the radius (wheel units) where points without their own radius lie */
  constructor(private r: number) {
    super({ label: "trailLine" });
    this.eventMode = "none";
    this.visible = false;
    this.grad.buildGradient();
  }

  /** Draws the line through `angles` (rad, 0 = right, clockwise; the oldest first), each at the radius `radii[i]` (wheel
   *  units; `r` when left out), at strength `k` (0..1). Hidden at strength 0 and while the path has not moved. */
  set(angles: readonly number[], k: number, radii?: readonly number[]): void {
    const last = angles.length - 1;
    this.visible = k > T.minStrength && last > 0 && Math.abs(angles[last] - angles[0]) > T.minSpan;
    if (!this.visible) return;
    // one screen px in wheel units, from the root's own scale (the camera, the stage)
    const wt = this.parent?.worldTransform, u = 1 / ((wt && Math.hypot(wt.a, wt.b)) || 1);
    const R = (i: number) => radii?.[i] ?? this.r, n = T.points;
    const at = (f: number): [number, number] => {
      const x = f * last, j = Math.min(last - 1, Math.floor(x)), d = x - j;
      const a = angles[j] + (angles[j + 1] - angles[j]) * d, rr = R(j) + (R(j + 1) - R(j)) * d;
      return [rr * Math.cos(a), rr * Math.sin(a)];
    };
    const [x0, y0] = at(0), [x1, y1] = at(1);
    this.grad.transform = new Matrix().scale(Math.hypot(x1 - x0, y1 - y0) / T.gradSize, 1).rotate(Math.atan2(y1 - y0, x1 - x0)).translate(x0, y0);
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push(at(i / (n - 1)));
    this.clear();
    // a comet, not a flat band: a wide soft glow, the body, a bright thin core, each a ribbon that tapers to nothing at
    // the tail, and a small bright head under the finger
    this.ribbon(pts, T.width * T.glow.k * u, T.glow.alpha * k);
    this.ribbon(pts, T.width * u, T.alpha * k);
    this.ribbon(pts, T.width * T.core.k * u, T.core.alpha * k);
    this.circle(x1, y1, (T.width * T.head.k * u) / 2).fill({ color: rgba("white", 1), alpha: T.head.alpha * k });
  }

  /** One tapering ribbon along `pts`: no width at the tail, `w` wide at the head (grown by `T.taper`), a round head. */
  private ribbon(pts: readonly [number, number][], w: number, alpha: number): void {
    const n = pts.length, left: number[] = [], right: number[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)], d = Math.hypot(bx - ax, by - ay) || 1;
      const h = (w / 2) * Math.pow(i / (n - 1), T.taper), nx = (-(by - ay) / d) * h, ny = ((bx - ax) / d) * h;
      left.push(pts[i][0] + nx, pts[i][1] + ny);
      right.unshift(pts[i][0] - nx, pts[i][1] - ny);
    }
    const [hx, hy] = pts[n - 1];
    this.poly([...left, ...right]).circle(hx, hy, w / 2).fill({ fill: this.grad, alpha });
  }

  override destroy(o?: Parameters<Graphics["destroy"]>[0]): void {
    this.grad.destroy();
    super.destroy(o);
  }
}

/** The trail of a finger on the wheel: the head right under the finger (its angle round the wheel's centre and its distance
 *  from it, wheel units), the tail the path of the last `finger.window` s. `begin` / `move` / `release` / `cancel` are the
 *  finger's; `update` runs every frame. Times in ms. */
export class FingerTrail {
  readonly view: TrailLine;
  private hist: { t: number; a: number; r: number }[] = [];
  /** the finger's angle, unwrapped over turns */
  private cur = 0;
  private raw = 0;
  private state: "off" | "drag" | "out" = "off";
  private out: { t0: number; dir: number; len: number } = { t0: 0, dir: 0, len: 1 };

  constructor(r: number) {
    this.view = new TrailLine(r);
  }

  private unwrap(a: number): void {
    let d = a - this.raw;
    d -= Math.round(d / TAU) * TAU;
    this.raw = a;
    this.cur += d;
  }

  /** a finger came down at angle `a` (rad), `r` from the wheel's centre (wheel units) */
  begin(a: number, r: number, t: number): void {
    this.raw = this.cur = a;
    this.hist = [{ t, a, r }];
    this.state = "drag";
    this.view.set([a], 1, [r]);
  }

  move(a: number, r: number, t: number): void {
    if (this.state !== "drag") return;
    this.unwrap(a);
    this.hist.push({ t, a: this.cur, r });
  }

  /** the finger lifted (`dir`: +1 clockwise, −1 against, 0 none): it goes out pushed on */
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

  /** the angle of the line's head (where the finger is), or null when there is no trail */
  get head(): number | null {
    return this.state === "off" ? null : this.cur;
  }

  /** every frame; `t` ms on the frame's clock */
  update(t: number): void {
    if (this.state === "off") {
      if (this.view.visible) this.view.set([], 0);
      return;
    }
    const h = this.hist, keep = t - F.window * 1000;
    while (h.length > 2 && h[1].t < keep) h.shift();
    // the line is the path of the last window; a finger that stopped long ago leaves none
    let from = 0;
    while (from < h.length - 1 && h[from].t < keep) from++;
    while (from < h.length - 1 && Math.abs(h[h.length - 1].a - h[from].a) > F.maxSpan) from++;
    // the line is an arc at the finger's own distance from the centre: its freehand path (every wobble of the hand
    // towards and away from the centre) looked like paint smeared over the wheel (owner 2026-12-16)
    const pts = h.slice(from), angles = pts.map((p) => p.a), rr = h[h.length - 1].r, radii = pts.map(() => rr);
    if (this.state === "drag") {
      this.view.set(angles, 1, radii);
      return;
    }
    const u = Math.min(1, (t - this.out.t0) / this.out.len);
    if (u >= 1) {
      this.state = "off";
      this.view.set([], 0);
      return;
    }
    // out: the whole line slides on in the throw's direction and fades
    const push = this.out.dir * F.push * (1 - (1 - u) * (1 - u));
    this.view.set(angles.map((a) => a + push), 1 - u, radii);
  }

  dispose(): void {
    this.view.destroy({ children: true, context: true });
  }
}
