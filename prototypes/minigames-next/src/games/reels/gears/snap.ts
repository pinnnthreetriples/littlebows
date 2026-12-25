// The white glove that calls the velvet: it drops from behind the arch, its fingers together, snaps them and is gone. A function of its time.
import { Container } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { spinLook } from "../../../design/parts/reelsSpin";
import { clamp01, inQuad, outBack, ring } from "../../../fx/curves";
import { part, spr } from "../parts";

const C = gearsLook.call, V = spinLook.tense.glove;

export class Snap extends Container {
  private readonly held = part("rl_gv_a");
  private readonly open = part("rl_gv_b");
  private readonly glove = spr("rl_gv_a");
  private t = -1;
  /** where its fingers meet */
  readonly at = { x: C.x, y: 0 };
  constructor() {
    super({ label: "snap" });
    this.glove.anchor.set(V.grip[0], V.grip[1]);
    this.addChild(this.glove);
    this.eventMode = "none";
    this.visible = false;
  }
  start(top: number): void {
    this.t = 0;
    this.at.y = top + C.y;
    this.glove.texture = this.held;
    this.visible = true;
  }
  hide(): void {
    this.t = -1;
    this.visible = false;
  }
  /** true in the frame the fingers snap */
  step(dt: number): boolean {
    if (this.t < 0) return false;
    const was = this.t, t = (this.t += dt), q = t - C.snap, out = clamp01((q - C.wait) / C.outS), away = 1 - outBack(clamp01(t / C.inS), C.over) + inQuad(out);
    this.position.set(this.at.x + C.from[0] * away, this.at.y + C.from[1] * away);
    // drawn back before the snap, thrown forward by it
    this.glove.rotation = Math.PI + C.lean + C.turn * away + (q < 0 ? -C.back * inQuad(t / C.snap) : C.kick * ring(q, C.hz, C.damp));
    this.glove.scale.set(-C.k, C.k);
    if (out >= 1) this.hide();
    if (was >= C.snap || q < 0) return false;
    this.glove.texture = this.open;
    return true;
  }
}
