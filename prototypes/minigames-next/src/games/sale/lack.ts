// Too few attempts for the chosen chests: in the price's capsule a tube fills with gold as far as the player's attempts go, a ticket at its head, stops short with a
// knock; how many are missing is said over it. When more come it runs on, to its end if they are enough now. Built ahead with the stage of the discount.
import { Container, Mesh, MeshGeometry } from "pixi.js";
import { accent } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { prizeLook } from "../../design/parts/reelsPrize";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { bell, clamp01, lerp, outCubic, smooth } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { t as tr } from "../../services/i18n";
import type { Acts } from "../reels/acts";
import { Roll } from "../reels/digits";
import { burst, part, spr } from "../reels/parts";
import { GoldLine } from "./line";
import { type Held, ticket } from "./till";

const L = prizeLook.lack, H = L.head, O = L.goal, K = L.knock, [FROM, TO] = L.fill;
const even = (u: number): number => smooth(0, 1, u);

/** the gold in the tube: its picture up to `share` of the way */
class Gold extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor() {
    const t = part("rl_sl_fill"), w = t.orig.width / 2, h = t.orig.height / 2;
    const geometry = new MeshGeometry({ positions: new Float32Array([-w, -h, w, -h, w, h, -w, h]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }); // not-look: a quad's corners
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "gold" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
  }
  /** where it ends, from the tube's middle */
  to(share: number): number {
    const w = this.texture.orig.width, x = lerp(FROM, TO, share);
    this.pos[2] = this.pos[4] = x - w / 2;
    this.uv[2] = this.uv[4] = x / w;
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
    return x - w / 2;
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

export class Lack extends Container implements Held {
  readonly wide = L.wide;
  private readonly line: GoldLine;
  private readonly tube = new Container({ label: "tube" });
  private readonly gold = new Gold();
  private readonly glow = spr("rl_glow");
  private readonly head = ticket(H.px, 0, H.k);
  /** the ticket at the tube's end: it is dull until the gold has come to it */
  private readonly goal = ticket(H.px, O.x, O.k);
  private readonly roll = new Roll();
  private t = 0;
  /** s since the gold stopped, since the last spark */
  private stopped = Infinity;
  private spark = 0;
  /** the attempts it shows */
  had = -1;
  /** `at`: a place of the tube on the stage */
  constructor(private readonly h: { acts: Acts; sparks: Emitter }, private readonly at: (x: number, y: number) => { x: number; y: number }, onScreen: number) {
    super({ label: "lack" });
    this.line = new GoldLine(tr("trio.needTries", { n: 1 }), L.line.k, L.line.room, onScreen); // not-look: any number, until it is known
    this.eventMode = "none";
    this.line.position.y = L.line.y;
    this.tube.position.y = L.tube.y;
    this.tube.scale.set(L.tube.k);
    // (laid over, not added: another blend mode here would cost two draw calls)
    this.glow.tint = prizeLook.colors.gold;
    this.tube.addChild(spr("rl_sl_tube"), this.gold, this.goal, this.glow, this.head);
    this.addChild(this.tube, this.line);
    this.visible = false;
  }
  /** Says how many are missing and runs as far as `had` of `need` goes; resolves as it stops short. */
  async show(had: number, need: number): Promise<void> {
    const { acts } = this.h, T = L.tube, W = L.line;
    this.visible = true;
    this.had = had;
    this.line.alpha = 0;
    this.tube.y = T.y;
    this.goal.tint = O.dull;
    this.goal.scale.set(O.k);
    this.stopped = Infinity;
    this.roll.set(0);
    this.lay();
    acts.fromTo(this.tube, { alpha: 0 }, { alpha: 1, duration: T.s / 2, overwrite: true });
    acts.fromTo(this.tube.scale, { x: T.k * T.from, y: 0 }, { x: T.k, y: T.k, duration: T.s, ease: ease.pop, overwrite: true });
    await acts.wait(L.runAt);
    const share = Math.max(L.least, Math.min(1, had / need));
    // it is said as the gold sets off: the window is not empty while that runs
    this.lacking(need - had);
    const k = this.line.scale.x;
    acts.fromTo(this.line, { alpha: 0 }, { alpha: 1, duration: W.s / 3, overwrite: true });
    acts.fromTo(this.line.scale, { x: k * W.from, y: k * W.from }, { x: k, y: k, duration: W.s, ease: ease.pop, overwrite: true });
    await this.roll.go(share, lerp(L.runS[0], L.runS[1], share), even);
    this.knock();
  }
  /** «НЕ ХВАТАЕТ 3 ПОПЫТОК» */
  private lacking(n: number): void {
    this.line.text(tr("trio.needTries", { n }));
  }
  /** Attempts have come: `had` of `need` now. True: they are enough, the tube is full. */
  async more(had: number, need: number): Promise<boolean> {
    const { acts, sparks } = this.h, B = L.back, full = had >= need;
    this.had = had;
    this.stopped = Infinity;
    if (full) {
      // nothing is missing: the words go, the tube comes into the middle
      acts.to(this.line, { alpha: 0, duration: B.s / 2, overwrite: true });
      acts.to(this.tube, { y: 0, duration: B.s, ease: ease.inOut, overwrite: true });
    }
    await this.roll.go(Math.max(L.least, Math.min(1, had / need)), B.s, even);
    if (!full) {
      this.knock();
      this.lacking(need - had);
      return false;
    }
    const { x, y } = this.at(O.x * L.tube.k, this.tube.y);
    accent("collect");
    haptic("win");
    this.goal.tint = winLook.colors.white;
    fly(sparks, winLook.streak, x, y, B.streaks);
    acts.fromTo(this.goal.scale, { x: O.k * O.pop, y: O.k * O.pop }, { x: O.k, y: O.k, duration: O.popS, ease: ease.spring, overwrite: true });
    await acts.wait(B.standS);
    return true;
  }
  /** the gold stops short */
  private knock(): void {
    const p = this.at(this.head.x * L.tube.k, this.tube.y);
    accent("knock");
    haptic("land");
    this.stopped = 0;
    fly(this.h.sparks, winLook.streak, p.x, p.y, L.streaks);
  }
  hide(): void {
    this.visible = false;
    this.had = -1;
  }
  /** the gold up to where it is now, the ticket at its head */
  private lay(): void {
    const s = this.stopped, back = s < K.s ? K.k * Math.exp(-s * K.damp) * Math.abs(Math.sin(s * K.hz)) : 0, share = this.roll.v, x = this.gold.to(Math.max(0, share - back * Math.min(1, share * 4))); // not-look: a short run gives a short knock
    this.head.x = this.glow.x = x;
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    const moving = this.roll.moving, { head, glow } = this, run = moving ? bell(this.roll.share) : 0;
    if (moving) this.roll.step(dt);
    if (moving || this.stopped < K.s) {
      this.stopped += dt;
      this.lay();
    }
    head.visible = this.roll.v < 1;
    glow.visible = this.tube.alpha > 0;
    head.rotation = run * Math.sin(this.t * H.hz * H.turn) * H.breath * 2 + H.breath * Math.sin(this.t * H.hz) / 2; // not-look: a share of its breath
    head.scale.set(H.k * (1 + H.breath * (run + Math.sin(this.t * H.hz) / 2))); // not-look: as above
    glow.scale.set(H.glow * (1 + run / 2));
    glow.alpha = H.a * outCubic(clamp01(this.roll.v / L.least / 2)) * (0.6 + 0.4 * Math.max(run, Math.sin(this.t * H.hz))); // not-look: how deep it breathes
    if (!moving || (this.spark -= dt) > 0) return;
    this.spark = L.spark.every;
    const p = this.at(head.x * L.tube.k, this.tube.y);
    burst(this.h.sparks, p.x, p.y, L.spark.art);
  }
}
