// The wind-up nightingale: eleven parts of one drawing, each turning about its own point. Its song and its look round at rest are functions
// of time (keys in design/parts/reels.ts `bird`), so many of them sing at once without a tween.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { keyed, smooth } from "../../fx/curves";
import { spr } from "./parts";

const B = reelsLook.bird, S = B.sing, T = B.twitch, SIZE = reelsLook.size;
type Spec = readonly [ArtName, number, number, number, number];

function piece([art, x, y, px, py]: Spec, parent: Container): Sprite {
  const s = spr(art), [w, h] = SIZE[art]!;
  s.anchor.set((px - x) / w, (py - y) / h);
  s.position.set(px, py);
  parent.addChild(s);
  return s;
}

export class Bird extends Container {
  private tail: Sprite;
  private stem = new Container();
  private g1: Sprite;
  private g2: Sprite;
  private wing: Sprite;
  private neck = new Container();
  private low: Sprite;
  private up: Sprite;
  private t = 0;
  private len = 0;
  private turns = 0;
  private mode: "still" | "sing" | "twitch" = "still";
  constructor() {
    super({ label: "bird" });
    this.pivot.set(B.pivot[0], B.pivot[1]);
    this.tail = piece(B.tail, this);
    piece(B.legB, this);
    piece(B.legF, this);
    this.stem.position.set(B.stem.at[0], B.stem.at[1]);
    this.stem.rotation = B.stem.turn;
    this.addChild(this.stem);
    const key = piece(B.stem.pic, this.stem);
    key.position.set(0);
    key.rotation = -B.stem.turn;
    piece(B.body, this);
    this.g1 = piece(B.g1, this);
    this.g2 = piece(B.g2, this);
    this.wing = piece(B.wing, this);
    this.neck.pivot.set(B.neck[0], B.neck[1]);
    this.neck.position.copyFrom(this.neck.pivot);
    this.addChild(this.neck);
    piece(B.head, this.neck);
    this.low = piece(B.low, this.neck);
    this.up = piece(B.up, this.neck);
    this.visible = false;
    this.rest();
  }
  get busy(): boolean {
    return this.mode !== "still";
  }
  rest(): void {
    this.mode = "still";
    this.gears(0);
    this.wing.rotation = this.neck.rotation = this.tail.rotation = 0;
    this.wing.scale.y = ONE.y;
    this.low.rotation = B.shut.low;
    this.up.rotation = B.shut.up;
  }
  /** `calls` in a row, the first after `wait` s */
  sing(calls: number, wait: number): void {
    this.rest();
    this.mode = "sing";
    this.t = -wait;
    this.len = calls * S.call;
    this.turns = Math.max(1, Math.round(this.len / S.turnS));
  }
  twitch(): void {
    this.rest();
    this.mode = "twitch";
    this.t = 0;
    this.len = T.time;
  }
  private gears(turn: number): void {
    this.g1.rotation = turn;
    this.g2.rotation = -turn * B.gearK;
    this.stem.scale.x = Math.cos(turn);
  }
  step(dt: number): void {
    if (this.mode === "still") return;
    this.t += dt;
    const t = this.t;
    if (t < 0) return;
    if (t >= this.len) {
      this.rest();
      return;
    }
    if (this.mode === "twitch") {
      this.gears(smooth(0, this.len, t) * Math.PI * 2);
      this.neck.rotation = keyed(T.neck, t);
      this.wing.rotation = keyed(T.wing, t);
      this.tail.rotation = keyed(T.tail, t);
      return;
    }
    const a = t % S.call;
    this.gears(smooth(0, this.len, t) * Math.PI * 2 * this.turns);
    this.neck.rotation = S.neck * smooth(0, S.neckIn, t) * (1 - smooth(this.len - S.neckOut, this.len, t));
    this.wing.rotation = keyed(S.wing, a);
    this.wing.scale.y = keyed(S.wingY, a);
    this.up.rotation = keyed(S.up, a);
    this.low.rotation = keyed(S.low, a);
    this.tail.rotation = keyed(S.tail, a);
  }
}
