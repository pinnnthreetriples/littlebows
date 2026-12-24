// A symbol of «Барабаны» as a thing with moving parts: its main piece on a net that a pose bends, the others as sprites under it and over it, each about its own
// point. It stands exactly as the symbol's picture does while the pose is at rest, so it takes the picture's place unseen: for an act on the reel (life.ts), or when it
// has won (win/actor.ts). Made once; `dress` puts another symbol on it. All of it lies on the page of the symbols: no draw call of its own.
import { Container, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import type { Sym } from "../../design/parts/reels";
import { partAt, partTurn } from "../../design/parts/reelsParts";
import { type Piece, rigs } from "../../design/parts/reelsRigs";
import { part, spr } from "./parts";
import { LOW, type Pose, TOP } from "./win/pose";
import { Sheet } from "./win/sheet";

const AT = partAt as Readonly<Record<string, readonly [number, number]>>, HERE = [0, 0] as const;
/** where the middle of a piece is from the middle of its symbol */
const middleOf = (art: ArtName): readonly [number, number] => AT[art] ?? HERE;

export class Rig extends Container {
  readonly net = new Sheet(part("rl_s_seven"));
  private readonly bits: Sprite[] = [];
  private readonly looks: (Piece | null)[] = [];
  private face: Texture | null = null;
  private back: Texture | null = null;
  private id: Sym = "seven";
  private upside = false;
  constructor() {
    super({ label: "rig" });
    for (let i = 0; i < LOW + TOP; i++) {
      this.bits.push(spr("rl_s_seven"));
      this.looks.push(null);
    }
    this.addChild(...this.bits.slice(0, LOW), this.net, ...this.bits.slice(LOW));
    this.dress("seven");
  }
  dress(id: Sym): void {
    const R = rigs[id];
    this.id = id;
    this.face = part(R.main);
    this.back = R.turned ? part(R.turned) : null;
    for (let i = 0; i < this.bits.length; i++) {
      const s = this.bits[i], look = (i < LOW ? R.low[i] : R.top[i - LOW]) ?? null;
      this.looks[i] = look;
      s.visible = false;
      if (!look) continue;
      const [x, y] = middleOf(look.art);
      s.texture = part(look.art);
      s.anchor.set(0.5 + (look.pivot[0] - x) / s.texture.orig.width, 0.5 + (look.pivot[1] - y) / s.texture.orig.height);
    }
    this.turn(false);
  }
  private turn(upside: boolean): void {
    this.upside = upside;
    const [x, y] = middleOf((upside && rigs[this.id].turned) || rigs[this.id].main);
    this.net.texture = (upside && this.back) || this.face!;
    this.net.ox = x;
    this.net.oy = y;
  }
  /** what does not concern the whole of it: the bend of its main piece, the others beside it */
  take(p: Pose): void {
    if (p.upside !== this.upside) this.turn(p.upside);
    this.net.bend(p);
    for (let i = 0; i < this.bits.length; i++) {
      const L = this.looks[i], s = this.bits[i], b = p.bits[i];
      if (!L) continue;
      s.visible = b.a > 0 && (!L.off || p.moved);
      if (!s.visible) continue;
      const at = L.at ?? L.pivot, k = L.k ?? 1;
      s.position.set(at[0] + b.x, at[1] + b.y);
      s.alpha = Math.min(1, b.a);
      s.rotation = (L.turn ?? partTurn[L.art] ?? 0) + b.turn;
      s.scale.set(k * b.kx, k * b.ky);
    }
  }
  /** the whole of it, where nobody else moves it: the picture stands at 0, this many times its size */
  stand(p: Pose, k: number): void {
    this.take(p);
    this.position.set(p.mx * k, p.my * k);
    this.rotation = p.turn;
    this.scale.set(p.kx * k, p.ky * k);
  }
}
