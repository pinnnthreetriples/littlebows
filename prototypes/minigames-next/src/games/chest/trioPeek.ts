// The blurred preview on the newbie's three chests (games/chest/peek.ts, look: design/parts/peek.ts `trio`). The demo's
// variants (`&peek=N`), so the owner can compare them:
//   1 «щёлка»: after the free chest, its own piece plays over it; then the two others crack open, each shows its piece above
//     it, and «ЗАБРАТЬ ОБА» takes them for the price of «ОТКРЫТЬ ВСЕ» (the three for the same stars as now);
//   2 «окошки»: each closed chest shows its piece in a window on its front from the start;
//   3 «зажми»: a press held on a chest lifts its window while held; a short press opens it as now;
//   4 «только своё»: only the opened chest's own piece plays over it.
// A chest whose video has no piece shows nothing new. Which piece a chest holds the server would have to fix before the
// choice (today it picks the video at the tap): `Chests.peeks`.
import gsap from "gsap";
import { Container, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { trioLook } from "../../design/parts/trio";
import { ease, palette, time } from "../../design/tokens";
import { beam } from "../../fx/textures";
import type { Chests } from "../../services/api";
import { PeekFilm, piecesOf, popIn, type Piece } from "./peek";
import type { Chest } from "./trioParts";
import type { TrioLayout } from "./trioLayout";

const P = peekLook.trio, L = trioLook.layout, OUT = peekLook.film.out;

export class TrioPeek {
  readonly layer = new Container({ label: "trioPeek" });
  private pieces: (Piece | null)[] = [null, null, null];
  /** the windows that belong to a chest (on its front, or above it once cracked or held) */
  private at: (PeekFilm | null)[] = [null, null, null];
  private own: PeekFilm[] = [];
  private leaks: Sprite[] = [];
  readonly ready: Promise<void>;

  constructor(readonly v: number, private row: Chest[], private lay: TrioLayout, private hint: Container, info: Chests) {
    this.ready = piecesOf(row.map((_, i) => ({ id: i, peek: info.peeks?.[i] ?? null }))).then((ps) => void (this.pieces = ps));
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

  /** a window of chest i: on its front (`front`) or above it, a child of its slot (it sways and dims with the chest) */
  private chestFilm(i: number, front: boolean): PeekFilm | null {
    const p = this.pieces[i], c = this.row[i];
    if (!p) return null;
    this.at[i]?.destroy({ children: true });
    const w = c.size * L.chest.wK, f = new PeekFilm(w * (front ? P.frontK : P.k), [p]);
    f.position.set(0, front ? c.size * P.frontY : -c.size * P.lift);
    c.slot.addChild(f);
    this.at[i] = f;
    return f;
  }

  /** variant 2: the windows on the closed chests' fronts, one after another */
  fronts(tl: gsap.core.Timeline, at: number): void {
    this.row.forEach((_, i) => {
      const f = this.chestFilm(i, true);
      if (!f) return;
      f.alpha = 0;
      popIn(tl, f, at + i * P.lag);
    });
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
   *  `show` s and sinks into the chest (the video goes to the chat). Returns when it is gone (or `at` without a piece). */
  ownShow(tl: gsap.core.Timeline, i: number, at: number, k: number = P.own): number {
    const p = this.pieces[i];
    if (!p) return at;
    const c = this.row[i], f = new PeekFilm(Math.min(P.ownMax, this.lay.rowW * k), [p]);
    f.alpha = 0;
    this.own.push(f);
    this.layer.addChild(f);
    tl.add(() => {
      f.position.set(c.slot.x, c.slot.y - c.size * c.slot.scale.y * P.ownLift);
      f.start();
    }, at);
    popIn(tl, f, at);
    const end = at + P.show;
    tl.to(f, { y: `+=${c.size * P.ownLift}`, alpha: 0, duration: time.long1, ease: ease.in }, end);
    tl.to(f.scale, { x: OUT.to, y: OUT.to, duration: time.long1, ease: ease.in }, end);
    return end + time.long1;
  }

  /** variant 1: chest i cracks: it frets, a light leaks out of it, its window rises above it */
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
    const f = this.chestFilm(i, false);
    if (!f) return;
    f.alpha = 0;
    tl.add(() => f.start(), at + P.fret);
    popIn(tl, f, at + P.fret);
  }

  /** variant 3: a press held on chest i shows its window above it while held */
  hold(i: number, on: boolean): void {
    const c = this.row[i];
    c.rig.s.tense = on;
    gsap.to(this.hint, { alpha: on ? 0 : 1, duration: time.medium1 });
    if (!on) {
      const f = this.at[i];
      if (f) gsap.to(f.scale, { x: 0, y: 0, duration: OUT.t, ease: ease.in, onComplete: () => void (f.visible = false) });
      return;
    }
    const f = this.chestFilm(i, false);
    if (!f) return;
    f.start();
    popIn(gsap.timeline(), f, 0);
  }
}

/** variant 3's press: held `hold` s it peeks (`onHold(true)`, then false at the release), a shorter press taps */
export function holdPress(c: Container, tap: () => void, hit: { x: number; y: number; w: number; h: number }, onHold: (on: boolean) => void): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  c.hitArea = new Rectangle(hit.x, hit.y, hit.w, hit.h);
  let timer: gsap.core.Tween | null = null, held = false, down = false;
  const end = (e: FederatedPointerEvent, inside: boolean) => {
    if (!down) return;
    down = false;
    timer?.kill();
    timer = null;
    e.stopPropagation();
    if (held) onHold(false);
    else if (inside) tap();
    held = false;
  };
  c.on("pointerdown", () => {
    down = true;
    held = false;
    timer = gsap.delayedCall(P.hold, () => {
      held = true;
      onHold(true);
    });
  });
  c.on("pointerup", (e) => end(e, true));
  c.on("pointerupoutside", (e) => end(e, false));
}
