// The blurred preview on the newbie's three chests (games/chest/peek.ts, look: design/parts/peek.ts `trio`), «щёлка» (the
// owner's choice, 18.12): after the free chest its own piece plays over it; then the two others crack open, each shows its
// piece above it, and «ЗАБРАТЬ ВСЕ» takes them for the price of «ОТКРЫТЬ ВСЕ» (server: services/games/chest_rest.py).
// A chest whose video has no piece shows nothing new. The server sends the pieces in the chests' order: `Chests.peeks`.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { trioLook } from "../../design/parts/trio";
import { ease, palette, time } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { beam } from "../../fx/textures";
import { PeekFilm, type Piece, popIn } from "../../ui/pixi/peekFilm";
import { brief, piecesOf } from "./peek";
import type { Chest } from "./trioParts";
import type { TrioLayout } from "./trioLayout";

const P = peekLook.trio, L = trioLook.layout, IN = peekLook.film.in, OUT = peekLook.film.out;

export class TrioPeek {
  readonly layer = new Container({ label: "trioPeek" });
  private pieces: (Piece | null)[] = [null, null, null];
  /** the windows that belong to a chest (above it once cracked) */
  private at: (PeekFilm | null)[] = [null, null, null];
  private own: PeekFilm[] = [];
  private leaks: Sprite[] = [];
  /** the chests he looks into now (the discount's page): their windows are out, or come out once the piece is here */
  private readonly looked = new Set<number>();
  readonly ready: Promise<void>;

  /** `lift` (the discount's page, where a chest is looked into): a window is made as its piece comes, not at the tap, and stands so high over its chest, its top never above `top` */
  constructor(private row: Chest[], private lay: TrioLayout, info: { peeks?: string[] }, private lift = 0, private top = 0) {
    // each piece counts as soon as it has come (a slow one does not hold the others back)
    this.ready = piecesOf(row.map((_, i) => info.peeks?.[i] || null), (i, p) => {
      this.pieces[i] = p;
      const f = lift && !row[i].slot.destroyed ? this.chestFilm(i) : null;
      if (f) f.visible = false;
      if (this.looked.has(i)) this.rise(i);
    }).then(() => undefined);
  }

  /** a chest he looks into: its window leaps out and stays, or sinks back */
  look(i: number, on: boolean): void {
    if (on) {
      this.looked.add(i);
      this.rise(i);
    } else if (this.looked.delete(i)) this.sink(i);
  }
  private rise(i: number): void {
    const f = this.at[i], c = this.row[i];
    if (!f || c.slot.destroyed) return;
    c.rig.s.bare = false;
    if (!f.visible) {
      f.start();
      f.visible = true;
      f.y = f.alpha = 0;
      f.scale.set(IN.from);
      f.rotation = IN.rot * D2R;
    }
    gsap.to(f, { y: Math.max(-c.size * this.lift, this.top + f.size / 2 - c.slot.y), alpha: 1, rotation: 0, duration: IN.t, ease: ease.pop, overwrite: true });
    gsap.to(f.scale, { ...trioLook.motion.unit, duration: IN.t, ease: ease.pop, overwrite: true });
  }
  private sink(i: number): void {
    const f = this.at[i];
    if (!f) return;
    gsap.to(f, { y: 0, alpha: 0, duration: OUT.t, ease: ease.in, overwrite: true, onComplete: () => void (f.visible = false) });
    gsap.to(f.scale, { x: OUT.to, y: OUT.to, duration: OUT.t, ease: ease.in, overwrite: true });
  }
  /** A chest is bought while its window is out: it sinks into the chest before that bursts open at `at` (the video goes to the chat). False: no window is out. */
  take(tl: gsap.core.Timeline, i: number, at: number): boolean {
    const f = this.at[i], out = this.looked.delete(i);
    if (!f || !out) return false;
    tl.to(f, { y: 0, alpha: 0, duration: OUT.t, ease: ease.in, onComplete: () => void (f.visible = false) }, at - OUT.t);
    tl.to(f.scale, { x: OUT.to, y: OUT.to, duration: OUT.t, ease: ease.in }, at - OUT.t);
    return true;
  }

  /** the pieces have all come, or `P.wait` s have passed (a tapped chest waits for them before it opens) */
  settled(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((r) => (timer = setTimeout(r, P.wait * 1000)));
    return Promise.race([this.ready, late]).finally(() => clearTimeout(timer));
  }

  has(i: number): boolean {
    return !!this.pieces[i];
  }

  update(t: number): void {
    for (const f of this.at) if (f?.visible) f.update(t);
    for (const f of this.own) if (f.visible) f.update(t);
    const L2 = P.leak, u = 0.5 - 0.5 * Math.cos((t / L2.period) * Math.PI * 2);
    for (const s of this.leaks) s.alpha = L2.alpha * (L2.lo + (L2.hi - L2.lo) * u);
  }

  /** a window above chest i, a child of its slot (it sways and dims with the chest) */
  private chestFilm(i: number): PeekFilm | null {
    const p = this.pieces[i], c = this.row[i];
    if (!p) return null;
    this.at[i]?.destroy({ children: true });
    const f = new PeekFilm(c.size * L.chest.wK * P.k, p);
    f.position.set(0, -c.size * P.lift);
    c.slot.addChild(f);
    this.at[i] = f;
    return f;
  }

  /** the chests' own windows go (the chest opens or dims) */
  hideChests(tl: gsap.core.Timeline, at: number, only?: number[]): void {
    this.at.forEach((f, i) => {
      if (!f || (only && !only.includes(i))) return;
      tl.to(f.scale, { x: OUT.to, y: OUT.to, duration: OUT.t, ease: ease.in }, at);
      tl.to(f, { alpha: 0, duration: OUT.t, onComplete: () => void (f.visible = false) }, at);
    });
  }

  /** the player's own piece over the open chest i (`k`: the window's share of the row): it pops in at `at`, plays
   *  (`show`…`showMax` s) and sinks into the chest (the video goes to the chat). Returns when it is gone (or `at` without a piece). */
  ownShow(tl: gsap.core.Timeline, i: number, at: number, k: number = P.own): number {
    const whole = this.pieces[i], p = whole && brief(whole, P.showMax);
    if (!p) return at;
    const c = this.row[i], f = new PeekFilm(Math.min(P.ownMax, this.lay.rowW * k), p);
    f.alpha = 0;
    this.own.push(f);
    this.layer.addChild(f);
    tl.add(() => {
      f.position.set(c.slot.x, c.slot.y - c.size * c.slot.scale.y * P.ownLift);
      f.start();
    }, at);
    popIn(tl, f, at);
    const end = at + Math.max(P.show, p.duration);
    tl.to(f, { y: `+=${c.size * P.ownLift}`, alpha: 0, duration: time.long1, ease: ease.in }, end);
    tl.to(f.scale, { x: OUT.to, y: OUT.to, duration: time.long1, ease: ease.in }, end);
    return end + time.long1;
  }

  /** chest i cracks: it frets, a light leaks out of it, its window rises above it (none without a piece) */
  crack(tl: gsap.core.Timeline, i: number, at: number): void {
    const c = this.row[i];
    tl.add(() => void (c.rig.s.tense = true), at);
    tl.add(() => void (c.rig.s.tense = false), at + P.fret);
    const s = new Sprite(beam()), L2 = P.leak;
    s.anchor.set(0.5, 1);
    s.blendMode = "add";
    s.tint = palette.gold3;
    s.width = c.size * L2.w;
    s.height = c.size * L2.k;
    s.y = -c.size * L2.seam;
    s.alpha = 0;
    c.slot.addChildAt(s, 1);
    tl.add(() => void this.leaks.push(s), at + P.fret);
    const f = this.chestFilm(i);
    if (!f) return;
    f.alpha = 0;
    tl.add(() => f.start(), at + P.fret);
    popIn(tl, f, at + P.fret);
  }
}
