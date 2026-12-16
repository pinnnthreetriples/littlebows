// THE LINE ON THE WHEEL behind the swipe hint's hand (owner 2026-12-16: «нейтральная полоса
// полупрозрачная белого цвета», «не прямой а дугой», «нужна обычная без всякой», «хвост чтобы исчезал»): one ordinary
// see-through white line of one width, one stroke. Its tail melts away through a gradient laid each frame from the tail
// to the head (one picture made once; no pieces, so no seams). Drawn inside the wheel's root (wheel units), so it follows
// its scale and shake; its width is in screen px (`playLook.trail`).
// Only the hint draws it: under the player's own finger there is no line (owner 2026-12-16: «я по-прежнему могу
// рисовать, свайп просто должен подсказывать человеку что можно свайпнуть»).
import { FillGradient, Graphics, Matrix } from "pixi.js";
import { rgba } from "../../design/tokens";
import { playLook } from "../../design/parts/play";

const T = playLook.trail;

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
  set(angles: readonly number[], k: number): void {
    const last = angles.length - 1;
    this.visible = k > T.minStrength && last > 0 && Math.abs(angles[last] - angles[0]) > T.minSpan;
    if (!this.visible) return;
    // one screen px in wheel units, from the root's own scale (the camera, the stage)
    const wt = this.parent?.worldTransform, u = 1 / ((wt && Math.hypot(wt.a, wt.b)) || 1);
    const R = (_i: number) => this.r, n = T.points;
    const at = (f: number): [number, number] => {
      const x = f * last, j = Math.min(last - 1, Math.floor(x)), d = x - j;
      const a = angles[j] + (angles[j + 1] - angles[j]) * d, rr = R(j) + (R(j + 1) - R(j)) * d;
      return [rr * Math.cos(a), rr * Math.sin(a)];
    };
    const [x0, y0] = at(0), [x1, y1] = at(1);
    this.grad.transform = new Matrix().scale(Math.hypot(x1 - x0, y1 - y0) / T.gradSize, 1).rotate(Math.atan2(y1 - y0, x1 - x0)).translate(x0, y0);
    // one plain see-through band of one width; its tail melts away through the gradient (owner 2026-12-16: «шире и
    // полупрозрачным и чтобы хвост исчезал, эффект кометы убери»)
    this.clear().moveTo(x0, y0);
    for (let i = 1; i < n; i++) this.lineTo(...at(i / (n - 1)));
    this.stroke({ fill: this.grad, width: T.width * u, alpha: T.alpha * k, cap: "round", join: "round" });
  }

  override destroy(o?: Parameters<Graphics["destroy"]>[0]): void {
    this.grad.destroy();
    super.destroy(o);
  }
}
