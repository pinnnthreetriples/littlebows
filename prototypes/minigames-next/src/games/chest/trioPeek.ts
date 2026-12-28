// The blurred preview over the three chests of the red page (games/chest/sale.ts; look: design/parts/peek.ts `trio`): a chest he looks into sends its window
// out over itself, one that is taken plays its piece over the open heap.
// Each chest keeps its cover until its own piece arrives, in the server's order: `Chests.peeks`.
import gsap from "gsap";
import { Container } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { inPractice, practicePeeks, practiceReady } from "../../services/game";
import { PeekFilm, type Piece, popIn } from "../../ui/pixi/peekFilm";
import { brief, piecesOf } from "./peek";
import type { Chest } from "./trioParts";
import type { SaleLayout } from "./saleLayout";

const P = peekLook.trio, L = trioLook.layout, IN = peekLook.film.in, OUT = peekLook.film.out;

export class TrioPeek {
  readonly layer = new Container({ label: "trioPeek" });
  private pieces: (Piece | null)[] = [null, null, null];
  /** the windows that belong to a chest */
  private readonly at: PeekFilm[];
  private closed = false;

  constructor(private row: Chest[], private lay: SaleLayout, private lift: number, private top: number) {
    this.at = row.map((c) => {
      const f = new PeekFilm(c.size * L.chest.wK * P.k, null);
      f.visible = false;
      c.slot.addChild(f);
      return f;
    });
  }

  /** Start only on entry. Warming the page needs neither a request nor a subscription. */
  async load(peeks: readonly (string | null)[] | undefined): Promise<void> {
    if (inPractice() && !peeks?.some(Boolean)) {
      await practiceReady();
      if (this.closed || !inPractice()) return;
      peeks = practicePeeks(this.row.length);
    }
    await piecesOf(this.row.map((_, i) => peeks?.[i] || null), (i, p) => {
      if (!p || this.closed || this.at[i].destroyed) return;
      this.pieces[i] = p;
      const film = this.at[i];
      film.piece = film.parent === this.layer ? brief(p, P.showMax) : p;
    });
  }

  close(): void {
    this.closed = true;
  }

  /** a chest he looks into: its window leaps out and stays, or sinks back */
  look(i: number, on: boolean): void {
    if (on) this.rise(i);
    else this.sink(i);
  }
  private rise(i: number): void {
    const f = this.at[i], c = this.row[i];
    if (c.slot.destroyed) return;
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
    gsap.to(f, { y: 0, alpha: 0, duration: OUT.t, ease: ease.in, overwrite: true, onComplete: () => void (f.visible = false) });
    gsap.to(f.scale, { x: OUT.to, y: OUT.to, duration: OUT.t, ease: ease.in, overwrite: true });
  }
  /** A chest is bought while its window is out: it sinks into the chest before that bursts open at `at`. */
  take(tl: gsap.core.Timeline, i: number, at: number): void {
    const f = this.at[i];
    tl.to(f, { y: 0, alpha: 0, duration: OUT.t, ease: ease.in, onComplete: () => void (f.visible = false) }, at - OUT.t);
    tl.to(f.scale, { x: OUT.to, y: OUT.to, duration: OUT.t, ease: ease.in }, at - OUT.t);
  }

  update(t: number): void {
    for (const f of this.at) if (f.visible) f.update(t);
  }

  /** the player's own piece over the open chest i (`k`: the window's share of the row): it pops in at `at`, plays
   *  (`show`…`showMax` s) and sinks into the chest (the video goes to the chat) */
  ownShow(tl: gsap.core.Timeline, i: number, at: number, k: number = P.own): void {
    const whole = this.pieces[i], p = whole && brief(whole, P.showMax);
    // Move the prepared window above the heap. Baking another size here uploads the atlas on purchase.
    const c = this.row[i], f = this.at[i], scale = Math.min(P.ownMax, this.lay.rowW * k) / f.size;
    gsap.killTweensOf(f);
    gsap.killTweensOf(f.scale);
    if (p) f.piece = p;
    // Keep all three windows in one batch, including their glows.
    f.halo.blendMode = "normal";
    f.visible = false;
    f.alpha = 0;
    this.layer.addChild(f);
    tl.add(() => {
      f.position.set(c.slot.x, c.slot.y - c.size * c.slot.scale.y * P.ownLift);
      f.visible = true;
      f.start();
    }, at);
    popIn(tl, f, at, scale);
    const end = at + Math.max(P.show, p?.duration ?? 0);
    tl.to(f, { y: `+=${c.size * P.ownLift}`, alpha: 0, duration: time.long1, ease: ease.in, onComplete: () => void (f.visible = false) }, end);
    tl.to(f.scale, { x: scale * OUT.to, y: scale * OUT.to, duration: time.long1, ease: ease.in }, end);
  }
}
