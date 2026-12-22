// An overturned hat: it stands on its crown, its mouth up. The prize comes out between its back and its front rim, with the
// light of its depth behind it; after the blast it is sooty. The field keeps a few of them and gives one to each hat that opens.
import { Container } from "pixi.js";
import { beam, glow } from "../../fx/textures";
import { settings } from "../../core/quality";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import type { Prize } from "../../design/catalog";
import { light, move, play, Rig } from "./parts";
import { PrizeView } from "./prize";

const A = sapperArt.down, K = sapperArt.k, [W, H] = A.size;
const L = sapperLook, R = L.rise;
/** the middle of the mouth from the hat's foot */
export const MOUTH = { x: (A.mouth[0] - W / 2) * K, y: (A.mouth[1] - H) * K } as const;
/** where the prize comes up to over the hat */
export const OVER = { x: 0, y: MOUTH.y - L.prize.over } as const;

export class Opened extends Container {
  private behind = new Rig(A.layers.slice(0, A.behind), K, W / 2, H);
  private front = new Rig(A.layers.slice(A.behind), K, W / 2, H);
  private glow = light(glow(), R.glow.w, R.glow.h);
  private rays = light(beam(), R.rays.w, R.rays.h, palette[R.rays.color]);
  readonly prize = new PrizeView(L.prize.size, L.prize.plate, true);
  /** what flies out from between the rims (the bomb, until it is in front of the hat) */
  readonly inside = new Container();
  /** after the blast: the soot and the bent flags */
  private soot = new Rig(A.soot, K, W / 2, H);
  private bent = new Rig(A.bent.layers, K, W / 2, H);
  constructor() {
    super({ label: "opened" });
    this.glow.stand(MOUTH.x, MOUTH.y);
    this.rays.anchor.set(0.5, 1);
    this.rays.stand(MOUTH.x, MOUTH.y);
    this.addChild(this.behind, this.glow, this.rays, this.prize, this.inside, this.front, this.bent, this.soot);
    this.clear();
  }
  /** its prize has flown to its nest: back in its hat, hidden */
  take(): void {
    this.prize.hide();
    this.addChildAt(this.prize.stand(OVER.x, OVER.y), this.getChildIndex(this.inside));
  }
  /** as new, hidden, for the next hat */
  clear(): void {
    this.visible = false;
    this.soot.visible = this.bent.visible = false;
    this.glow.alpha = this.rays.alpha = 0;
    this.prize.hide();
    this.behind.rest();
    this.front.rest();
  }

  /** The last part of the somersault: the hat is over, its light parts swing down with it and spring at the landing. */
  fall(tl: gsap.core.Timeline, from: number, land: number): void {
    const C = L.flip.catch, time = land - from;
    this.front.all("flag").forEach((f, i) => {
      const s = i % 2 ? 1 : -1;
      tl.set(f, { deg: s * C.flag.from }, from);
      move(tl, f, from, time, { deg: s * C.flag.to }, ease.wave);
      move(tl, f, land, C.flag.time, { deg: 0 }, C.flag.ease);
    });
    for (const n of ["ruby", "band", "trim", "trimTop"] as const) {
      const p = this.front.one(n), c = C[n];
      if (!p) continue;
      tl.set(p, { dy: c.from }, from);
      move(tl, p, from, time, { dy: c.to }, ease.wave);
      move(tl, p, land, C.time, { dy: 0 }, c.ease);
    }
    play(tl, this.front.one("crown"), L.flip.crown, land);
  }

  /** The prize comes up; `still`: without flashes and flights. Returns when it stands. */
  rise(tl: gsap.core.Timeline, at: number, p: Prize, shown: number, still: boolean): void {
    const z = this.prize, O = R.out;
    z.show(p, shown);
    z.alpha = 0;
    if (z.plate) z.plate.alpha = 0;
    if (still) {
      z.plain();
      z.stand(OVER.x, OVER.y);
      z.dy = R.still.from;
      move(tl, z, at + R.still.at, R.still.time, { alpha: 1, dy: 0 }, ease.out);
      if (z.plate) move(tl, z.plate, at + R.still.plate, R.still.time, { alpha: 1 }, ease.out);
      return;
    }
    play(tl, this.glow, R.glow.track, at);
    if (settings().rays > 0.5) play(tl, this.rays, R.rays.track, at);
    z.stand(OVER.x, OVER.y);
    z.dx = MOUTH.x - OVER.x;
    z.dy = MOUTH.y + L.prize.below - OVER.y;
    z.k = O.from.k;
    z.deg = O.from.deg;
    move(tl, z, at + O.at, O.show, { alpha: 1 });
    move(tl, z, at + O.at, O.time, { dx: 0, dy: -O.over, k: O.k, deg: O.deg }, ease.out);
    move(tl, z, at + O.at + O.time, O.settle, { dy: 0, k: 1, deg: 0 }, ease.wave);
    z.act(tl, at + O.at);
    play(tl, z.plate ?? undefined, R.plate, at);
  }

  /** The blast next to it: sooty, some of its flags bent. */
  burn(tl: gsap.core.Timeline, at: number): void {
    const B = L.bomb.blast, flags = this.front.all("flag");
    tl.call(() => {
      this.soot.alpha = 0;
      this.soot.visible = this.bent.visible = true;
      for (const i of A.bent.flags) flags[i].alpha = 0;
    }, [], at);
    play(tl, this.soot, B.soot, at);
    this.bent.parts.forEach((b, i) => play(tl, b, B.bent[i % B.bent.length], at));
  }
}
