// The blurred preview over the three chests of the red page (games/chest/sale.ts; look: design/parts/peek.ts `trio`): a chest he looks into sends its window
// out over itself, one that is taken plays its piece over the open heap.
// A chest whose video has no piece shows nothing new. The server sends the pieces in the chests' order: `Chests.peeks`.
import gsap from "gsap";
import { Container } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { PeekFilm, type Piece, popIn } from "../../ui/pixi/peekFilm";
import { brief, piecesOf } from "./peek";
import type { Chest } from "./trioParts";
import type { SaleLayout } from "./saleLayout";

const P = peekLook.trio, L = trioLook.layout, IN = peekLook.film.in, OUT = peekLook.film.out;

export class TrioPeek {
  readonly layer = new Container({ label: "trioPeek" });
  private pieces: (Piece | null)[] = [null, null, null];
  /** the windows that belong to a chest */
  private at: (PeekFilm | null)[] = [null, null, null];
  private own: PeekFilm[] = [];
  /** the chests he looks into now (the discount's page): their windows are out, or come out once the piece is here */
  private readonly looked = new Set<number>();

  /** A window is made as its piece comes, not at the tap; it stands `lift` of its chest's size over it, its top never above `top` */
  constructor(private row: Chest[], private lay: SaleLayout, peeks: readonly (string | null)[] | undefined, private lift: number, private top: number) {
    // each piece counts as soon as it has come (a slow one does not hold the others back)
    void piecesOf(row.map((_, i) => peeks?.[i] || null), (i, p) => {
      this.pieces[i] = p;
      const f = !row[i].slot.destroyed ? this.chestFilm(i) : null;
      if (f) f.visible = false;
      if (this.looked.has(i)) this.rise(i);
    });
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

  has(i: number): boolean {
    return !!this.pieces[i];
  }

  update(t: number): void {
    for (const f of this.at) if (f?.visible) f.update(t);
    for (const f of this.own) if (f.visible) f.update(t);
  }

  /** a window above chest i, a child of its slot (it sways and dims with the chest) */
  private chestFilm(i: number): PeekFilm | null {
    const p = this.pieces[i], c = this.row[i];
    if (!p) return null;
    this.at[i]?.destroy({ children: true });
    const f = new PeekFilm(c.size * L.chest.wK * P.k, p);
    c.slot.addChild(f);
    this.at[i] = f;
    return f;
  }

  /** the player's own piece over the open chest i (`k`: the window's share of the row): it pops in at `at`, plays
   *  (`show`…`showMax` s) and sinks into the chest (the video goes to the chat) */
  ownShow(tl: gsap.core.Timeline, i: number, at: number, k: number = P.own): void {
    const whole = this.pieces[i], p = whole && brief(whole, P.showMax);
    if (!p) return;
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
  }
}
