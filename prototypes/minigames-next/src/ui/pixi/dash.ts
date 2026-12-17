// A dashed outline of a rounded rectangle (Pixi draws no dashes): the outline is walked by length and every other
// stretch of it is stroked. Used for the deck's empty places (old .pslot, CSS border: dashed).
import type { Graphics, StrokeInput } from "pixi.js";

/** points along the outline of the rounded rectangle, `step` px apart, clockwise from the top edge */
function outline(x: number, y: number, w: number, h: number, r: number, step: number): [number, number][] {
  const pts: [number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const arc = (cx: number, cy: number, a0: number) => {
    const n = Math.max(1, Math.ceil((r * Math.PI) / 2 / step));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((Math.PI / 2) * i) / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  line(x + r, y, x + w - r, y);
  arc(x + w - r, y + r, -Math.PI / 2);
  line(x + w, y + r, x + w, y + h - r);
  arc(x + w - r, y + h - r, 0);
  line(x + w - r, y + h, x + r, y + h);
  arc(x + r, y + h - r, Math.PI / 2);
  line(x, y + h - r, x, y + r);
  arc(x + r, y + r, Math.PI);
  return pts;
}

export function dashedRoundRect(g: Graphics, x: number, y: number, w: number, h: number, r: number, dash: number, gap: number, stroke: StrokeInput): Graphics {
  const pts = outline(x, y, w, h, r, 0.5);
  pts.push(pts[0]);
  let run = 0, on = true, open = false;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    if (on && !open) {
      g.moveTo(ax, ay);
      open = true;
    }
    if (on) g.lineTo(bx, by);
    run += Math.hypot(bx - ax, by - ay);
    if (run >= (on ? dash : gap)) {
      run = 0;
      if (on) {
        g.stroke(stroke);
        open = false;
      }
      on = !on;
    }
  }
  if (open) g.stroke(stroke);
  return g;
}
