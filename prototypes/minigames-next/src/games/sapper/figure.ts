// The prizes that move by themselves as they come out of a hat: the clapper claps, the ticket spins, the tag swings on its cord,
// several videos open like a fan. Each is drawn in layers (sapperArt.prizes) and ends as its flat icon, so the prize
// that lands in the nest is the same picture. The others (the chest, stars) are flat and get a glint.
import type { Prize } from "../../design/catalog";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { Body, glint, move, play, Rig, type Part } from "./parts";

const F = sapperLook.figure, A = sapperArt.prizes;
export type FigureKind = "clap" | "fan" | "ticket" | "tag" | "flat";

export function figureOf(p: Prize): FigureKind {
  if (p.kind === "video") return p.n >= 10 ? "flat" : p.n >= 2 ? "fan" : "clap";
  return p.kind === "ticket" ? "ticket" : p.kind === "discount" ? "tag" : "flat";
}
/** a drawing in layers, `size` px big, round its middle */
const rigOf = (d: { size: readonly number[]; layers: ConstructorParameters<typeof Rig>[0] }, size: number): Rig =>
  new Rig(d.layers, size / Math.max(d.size[0], d.size[1]), d.size[0] / 2, d.size[1] / 2);

export class Figure extends Body {
  private rigs: Rig[] = [];
  /** the fan's holders: each turns its clapper round its foot */
  private holders: Body[] = [];
  private light: Part | null = null;
  constructor(private kind: FigureKind, private size: number) {
    super({ label: kind });
    if (kind === "clap") this.rigs.push(rigOf(A.clap, size));
    else if (kind === "ticket") this.rigs.push(rigOf(A.ticket, size));
    else if (kind === "tag") {
      const k = size / Math.max(A.tag.size[0], A.tag.size[1]), r = rigOf(A.tag, size), x = (A.tag.hang[0] - A.tag.size[0] / 2) * k, y = (A.tag.hang[1] - A.tag.size[1] / 2) * k;
      // it swings round the knot of its cord
      r.pivot.set(x, y);
      this.rigs.push(r.stand(x, y));
    } else if (kind === "fan")
      for (const it of A.fan.items) {
        const h = new Body(), foot = size * A.fan.k * A.fan.foot, r = rigOf(A.clap, size * A.fan.k).stand(0, -foot);
        h.stand(it.x * size, it.y * size + foot).addChild(r);
        this.rigs.push(r);
        this.holders.push(h);
      }
    for (const c of this.holders.length ? this.holders : this.rigs) this.addChild(c);
    if (kind === "clap") {
      const { size: [w, h], hit: [x, y] } = A.clap, k = size / Math.max(w, h);
      this.light = glint("fx_glint", F.clap.flash.size).stand((x - w / 2) * k, (y - h / 2) * k);
    } else if (kind !== "fan") this.light = glint("fx_glint", F.glint.size).stand(F.glint.x[kind], F.glint.y[kind]);
    if (this.light) this.addChild(this.light);
    this.rest();
  }
  /** as its flat icon */
  override rest(): void {
    super.rest();
    for (const r of this.rigs) {
      r.rest();
      r.roll = 0;
    }
    this.holders.forEach((h, i) => {
      h.rest();
      h.deg = A.fan.items[i].deg;
    });
    if (this.light) this.light.alpha = 0;
  }

  /** without motion: as its flat icon, no cord to swing on */
  plain(): void {
    const cord = this.rigs[0]?.one("cord");
    if (cord) cord.alpha = 0;
  }

  act(tl: gsap.core.Timeline, at: number): void {
    const [r] = this.rigs;
    if (this.kind === "clap") {
      play(tl, r.one("stick"), F.clap.wide, at);
      for (const t of F.clap.at) {
        this.clap(tl, at + t, r);
        play(tl, this.light!, F.clap.flash.track, at + t + F.clap.flash.at);
      }
    } else if (this.kind === "fan") this.fan(tl, at);
    else if (this.kind === "ticket") {
      play(tl, this, F.ticket.size, at);
      play(tl, r, F.ticket.spin, at);
      play(tl, r.one("arrow"), F.ticket.arrow, at);
    } else if (this.kind === "tag") {
      play(tl, r, F.tag.swing, at);
      play(tl, r.one("number"), F.tag.number, at);
      play(tl, r.one("cord"), F.tag.cord, at);
    }
    if (this.kind !== "clap" && this.kind !== "fan") for (const t of F.glint.at[this.kind]) play(tl, this.light!, F.glint.track, at + t);
  }
  /** Once more, short: the prizes of a kind have met. */
  beat(tl: gsap.core.Timeline, at: number): void {
    const [r] = this.rigs;
    if (this.kind === "clap" || this.kind === "fan") for (const c of this.rigs) this.clap(tl, at, c);
    else if (this.kind === "ticket") play(tl, r, F.beat.ticket, at);
    else if (this.kind === "tag") play(tl, r, F.beat.tag, at);
    if (this.light) play(tl, this.light, this.kind === "clap" ? F.clap.flash.track : F.glint.track, at);
  }
  private clap(tl: gsap.core.Timeline, at: number, r: Rig): void {
    play(tl, r.one("stick"), F.clap.stick, at);
    play(tl, r.one("body"), F.clap.body, at);
  }
  private fan(tl: gsap.core.Timeline, at: number): void {
    const N = F.fan, s = this.size;
    this.holders.forEach((h, i) => {
      const it = A.fan.items[i];
      tl.set(h, { deg: it.deg * N.from.deg, dx: it.x * s * (N.from.x - 1), dy: it.y * s * (N.from.y - 1) }, at);
      move(tl, h, at, N.open, { deg: it.deg, dx: 0, dy: 0 }, N.ease);
      play(tl, this.rigs[i].one("stick"), N.wide, at);
      this.clap(tl, at + N.at[i], this.rigs[i]);
    });
  }
}
