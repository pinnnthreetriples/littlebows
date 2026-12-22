// Where a flat thing hangs in space and what the eye sees of it: the window with its frame of the film turns, leans and flies by this.
import { videoLook } from "../../../design/parts/reelsVideo";

const EYE = videoLook.eye;

export class Pose {
  x = 0;
  y = 0;
  /** turns about the axes across, upright and to the eye, rad */
  rx = 0;
  ry = 0;
  rz = 0;
  k = 1;
  /** the last point `put` was asked for: its place, how much nearer (bigger) it is */
  px = 0;
  py = 0;
  ps = 1;
  private cx = 1; private sx = 0; private cy = 1; private sy = 0; private cz = 1; private sz = 0;
  set(x: number, y: number, k: number, rx: number, ry: number, rz: number): void {
    this.x = x;
    this.y = y;
    this.k = k;
    this.rx = rx;
    this.ry = ry;
    this.rz = rz;
    this.cx = Math.cos(rx);
    this.sx = Math.sin(rx);
    this.cy = Math.cos(ry);
    this.sy = Math.sin(ry);
    this.cz = Math.cos(rz);
    this.sz = Math.sin(rz);
  }
  /** a point of the thing, from its middle */
  put(lx: number, ly: number): void {
    const { k } = this, y2 = ly * k * this.cx, z2 = ly * k * this.sx, x2 = lx * k * this.cy + z2 * this.sy, z = z2 * this.cy - lx * k * this.sy, s = EYE / (EYE - Math.min(z, EYE / 2)); // not-look: nothing comes nearer to the eye than half the way
    this.ps = s * k;
    this.px = this.x + (x2 * this.cz - y2 * this.sz) * s;
    this.py = this.y + (x2 * this.sz + y2 * this.cz) * s;
  }
}
