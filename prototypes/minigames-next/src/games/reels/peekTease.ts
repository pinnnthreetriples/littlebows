// Live video preview cards flipping directly inside the Reels cells when 2+ video orbs (`orb`) align:
// the crystal orb rotates edge-on (scale.x 1→0) and hides, while a real PeekFilm blurred video preview unfolds (0→1) right in its place
// as the surrounding reels dim into focus. On a near-miss (3rd/4th reel fails to align), the preview cards shudder, fold shut in 3D,
// and swoop upward-right with golden sparks while the crystal orbs cleanly flip back in — zero duplicate symbols, zero wireframe boxes.
import { Container, type Sprite } from "pixi.js";
import { ONE, PREVIEW_COLS as COLS, reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { bell, clamp01, lerp, outCubic, outQuad, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import { PeekFilm, type Piece } from "../../ui/pixi/peekFilm";
import { spr } from "./parts";
import type { Cell } from "./reel";

const PT = spinLook.peekTease, M = PT.miss, SH = PT.shiver, TP = spinLook.tense.push, N = spinLook.colors, EDGES = reelsLook.edges;
const OFF = -1;
type Phase = "off" | "in" | "play" | "miss" | "back";

interface Slot {
  card: Container;
  film: PeekFilm | null;
  pool: PeekFilm | null;
  badge: Sprite;
  cell: Cell | null;
  phase: Phase;
  t: number;
  x: number;
  y: number;
  restored: boolean;
  sparked: boolean;
  started: boolean;
  queuedMiss: boolean;
}

export class PeekTease {
  /** Lives inside Stage.field right over `cells`, so dimmed symbols sit behind the glowing video previews. */
  readonly body = new Container({ label: "peekTease" });
  private readonly slots: Slot[];
  private readonly pieces = new Array<Piece | null>(COLS).fill(null);
  private readonly spark = { art: "rl_glow" as const, x: 0, y: 0, vx: 0, vy: 0, g: M.g, drag: PT.sparkFan.drag, vr: 0, size: 0, life: 0, fade: M.sparkFade, tint: 0 };
  private cardSize = 220; // not-look: replaced by place() before first spin
  private clock = 0;

  constructor(private readonly sparks: Emitter) {
    // Two previews can both open and fly off before the first sparks have faded.
    sparks.reserve(this.spark.art, scaled(M.sparks) * Math.max(COLS, 2 * 2));
    this.body.eventMode = "none";
    this.body.visible = false;
    this.slots = Array.from({ length: COLS }, () => {
      const card = new Container({ label: "peekCard" });
      const badge = spr("rl_video");
      card.addChild(badge);
      card.visible = false;
      this.body.addChild(card);
      return { card, film: null, pool: null, badge, cell: null, phase: "off", t: OFF, x: 0, y: 0, restored: false, sparked: false, started: false, queuedMiss: false };
    });
    this.body.once("destroyed", () => {
      for (const s of this.slots) {
        if (s.pool && !s.pool.destroyed) s.pool.destroy({ children: true });
        s.pool = null;
      }
    });
  }

  /** Sizes the preview cards to fit cleanly inside a reel cell without touching the column bars. */
  place(cellH: number): void {
    const next = Math.max(1, Math.round(Math.min((EDGES[1] - EDGES[0]) * PT.sizeK, cellH * PT.sizeK)));
    if (next === this.cardSize) return;
    this.cardSize = next;
    PeekFilm.warm?.(this.cardSize);
    for (let i = 0; i < COLS; i++) {
      const s = this.slots[i];
      const bk = (this.cardSize * PT.badgeK) / Math.max(1, s.badge.texture.width);
      s.badge.scale.set(bk);
      if (this.pieces[i]) this.mountFilm(i, this.pieces[i]!);
    }
  }

  /** Binds loaded blurred video preview pieces (lazy — never runs during open-budget without peeks). */
  setPieces(list: readonly (Piece | null)[]): void {
    for (let i = 0; i < COLS; i++) {
      const piece = list[i] ?? null;
      if (piece === this.pieces[i]) continue;
      this.pieces[i] = piece;
      this.mountFilm(i, piece);
    }
  }

  /** Clears a single slot immediately (detaching its film into the pool and showing the badge placeholder). */
  clearSlot(i: number): void {
    if (i < 0 || i >= COLS || this.pieces[i] === null) return;
    this.pieces[i] = null;
    this.mountFilm(i, null);
  }

  private mountFilm(i: number, piece: Piece | null): void {
    const s = this.slots[i];
    if (!piece) {
      if (s.film) {
        s.card.removeChild(s.film);
        s.film.clear?.();
        if (s.pool && s.pool !== s.film && !s.pool.destroyed) s.pool.destroy({ children: true });
        s.pool = s.film;
        s.film = null;
      }
      s.badge.visible = true;
      return;
    }
    if (s.film && !s.film.destroyed && s.film.size === this.cardSize) {
      s.badge.visible = false;
      s.film.piece = piece;
      return;
    }
    if (s.film) {
      s.card.removeChild(s.film);
      s.film.destroy({ children: true });
      s.film = null;
    }
    s.badge.visible = false;
    if (s.pool && !s.pool.destroyed && s.pool.size === this.cardSize) {
      const film = s.pool;
      s.pool = null;
      film.piece = piece;
      s.card.addChild(film);
      s.film = film;
      return;
    }
    if (s.pool && !s.pool.destroyed) s.pool.destroy({ children: true });
    s.pool = null;
    const film = new PeekFilm(this.cardSize, piece);
    s.card.addChild(film);
    s.film = film;
  }

  /** How many preview cards are currently live (`in` without queued miss, or `play`). */
  get count(): number {
    let n = 0;
    for (let i = 0; i < COLS; i++) {
      const s = this.slots[i];
      if ((s.phase === "in" && !s.queuedMiss) || s.phase === "play") n++;
    }
    return n;
  }
  /** True if any slot is currently showing or animating a video preview. */
  get active(): boolean {
    for (let i = 0; i < COLS; i++) if (this.slots[i].phase !== "off") return true;
    return false;
  }

  /** 3D-flip reel `col`'s video orb (`cell`) into a live blurred video preview card at `y`. */
  flip(col: number, cell: Cell, y: number, delay = 0): void {
    const s = this.slots[col];
    if (!s) return;
    if (s.phase === "in" || s.phase === "play") return;
    this.releaseSlot(s);
    s.cell = cell;
    s.x = reelsLook.cols[col];
    s.y = y;
    s.phase = "in";
    s.t = -delay;
    s.restored = false;
    s.sparked = false;
    s.started = false;
    s.queuedMiss = false;
    s.card.position.set(s.x, y);
    s.card.rotation = 0;
    s.card.alpha = 1;
    s.card.scale.set(0, ONE.y); // not-look: folded flat edge-on before unfolding
    s.card.visible = false;
    s.badge.visible = !s.film;
    this.body.visible = true;
  }

  /** Next reel missed! Active video preview cards shudder, spin-fold in 3D, and fly upward-right while the crystal orbs cleanly flip back in. */
  miss(): boolean {
    let n = 0;
    for (let i = 0; i < COLS; i++) {
      const s = this.slots[i];
      if (s.phase !== "in" && s.phase !== "play") continue;
      if (s.phase === "in" && s.t < M.minShow) {
        s.queuedMiss = true;
        n++;
        continue;
      }
      if (!s.card.visible && s.cell) {
        s.cell.hide();
        s.card.visible = true;
        s.card.scale.set(ONE.x);
        s.film?.start();
      }
      s.phase = "miss";
      s.t = -(n * M.lag);
      s.restored = false;
      s.sparked = false;
      s.queuedMiss = false;
      n++;
    }
    return n > 0;
  }

  /** Winning line is about to celebrate: cleanly flip all active preview cards back to their real orb cells. */
  restore(): void {
    for (let i = 0; i < COLS; i++) {
      const s = this.slots[i];
      if (s.phase !== "in" && s.phase !== "play") continue;
      if (!s.card.visible) {
        this.releaseSlot(s);
        continue;
      }
      s.phase = "back";
      s.t = 0;
      s.restored = false;
    }
  }

  /** Immediately hides all preview cards and restores any hidden reel cells (new spin / win beam / scene clear). */
  clear(): void {
    for (let i = 0; i < COLS; i++) this.releaseSlot(this.slots[i]);
    this.body.visible = false;
  }

  private releaseSlot(s: Slot): void {
    if (s.cell) {
      s.cell.seen();
      s.cell.scale.set(ONE.x);
      s.cell = null;
    }
    s.phase = "off";
    s.t = OFF;
    s.queuedMiss = false;
    s.card.visible = false;
    s.card.rotation = 0;
    s.card.alpha = 1;
    s.card.scale.set(ONE.x);
  }

  private burstSparks(x: number, y: number): void {
    const p = this.spark, fan = PT.sparkFan;
    p.x = x;
    p.y = y;
    for (let k = 0, m = scaled(M.sparks); k < m; k++) {
      const a = fan.angle + (Math.random() - 0.5) * fan.spread, v = lerp(M.sparkV[0], M.sparkV[1], Math.random());
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.size = lerp(M.sparkSize[0], M.sparkSize[1], Math.random());
      p.life = lerp(M.sparkLife[0], M.sparkLife[1], Math.random());
      p.tint = k % 2 ? spinLook.jewel.orb : N.gold;
      this.sparks.add(p);
    }
  }

  /** Every frame: zero allocations. Advances flip-in, live PeekFilm playback (+ 3-orb trembling & 4th-reel step-aside), miss fold-and-fly-away, and flip-back.
   *  `tension`: 0 for 2-orb anticipation, 0..1 escalating excitement when 3 video previews wait for reel 4; `push`: 0..1 how far reel 4's fire frame pushes cols 0–2 left. */
  step(dt: number, beat: number, tension = 0, push = 0): void {
    if (!this.body.visible) return;
    this.clock += dt;
    const back = push > 0 ? outQuad(Math.min(1, push)) : 0, less = 1 - TP.k * back;
    let any = false;
    for (let i = 0; i < COLS; i++) {
      const s = this.slots[i];
      if (s.phase === "off") continue;
      any = true;
      if (s.card.visible && s.film) s.film.update(this.clock);
      const baseX = s.x - PT.pushX[i] * back;
      if (s.phase === "play") {
        let ox = 0, oy = 0, rot = 0;
        if (tension > 0) {
          const amp = lerp(SH.xy[0], SH.xy[1], tension);
          ox = Math.sin(this.clock * SH.hz + i * 2.1) * amp; // not-look: distinct phase per reel
          oy = Math.cos(this.clock * SH.hzY + i * 1.7) * amp * 0.7; // not-look: distinct phase & gentler vertical rattle
          rot = Math.sin(this.clock * SH.hzR + i * 2.9) * lerp(SH.rot[0], SH.rot[1], tension); // not-look: distinct phase per reel
        }
        const sc = (1 + PT.pulse * beat + PT.swell3 * tension) * less;
        s.card.position.set(baseX + ox, s.y + oy);
        s.card.rotation = rot;
        s.card.scale.set(sc);
        continue;
      }
      s.t += dt;
      if (s.t < 0) continue;
      if (s.phase === "in") {
        const u = clamp01(s.t / PT.flipS), c = Math.cos(outCubic(u) * PT.spins * Math.PI);
        s.card.position.set(baseX, s.y);
        if (c >= 0 && u < 1) {
          s.card.visible = false;
          if (s.cell) {
            s.cell.seen();
            s.cell.scale.set(Math.max(0.03, c), 1); // not-look: smooth 3D multi-spin edge-on
          }
        } else {
          if (s.cell) {
            s.cell.scale.set(ONE.x);
            s.cell.hide();
          }
          if (!s.started) {
            s.started = true;
            s.film?.start();
          }
          s.card.visible = true;
          const settle = u > 0.75 ? (u - 0.75) * 4 : 0, pop = (1 + (PT.peak - 1) * bell(settle)) * less; // not-look: pop on final reveal quarter
          s.card.scale.set(Math.max(0.03, -c) * pop, pop); // not-look: smooth 3D multi-spin reveal
          if (s.queuedMiss && s.t >= M.minShow && -c > 0.55) { // not-look: launch miss once preview face is clearly visible
            s.queuedMiss = false;
            s.phase = "miss";
            s.t = 0;
            s.restored = false;
            s.sparked = false;
            continue;
          }
        }
        if (u >= 1) {
          s.card.scale.set(less);
          if (s.queuedMiss) {
            s.queuedMiss = false;
            s.phase = "miss";
            s.t = 0;
            s.restored = false;
            s.sparked = false;
            continue;
          }
          if (!s.sparked) {
            s.sparked = true;
            this.burstSparks(baseX, s.y);
          }
          s.phase = "play";
        }
        continue;
      }
      if (s.phase === "back") {
        const u = clamp01(s.t / PT.backS);
        if (u < 0.5) {
          s.card.scale.set(Math.max(0.02, Math.cos(u * Math.PI)), 1); // not-look: fold closed
        } else {
          if (!s.restored) {
            s.restored = true;
            s.card.visible = false;
            if (s.cell) {
              s.cell.seen();
              s.cell.scale.set(0.02, 1); // not-look: unfold orb back
            }
          }
          const q = (u - 0.5) * 2;
          if (s.cell) s.cell.scale.set(Math.sin(q * (Math.PI / 2)), 1);
          if (u >= 1) this.releaseSlot(s);
        }
        continue;
      }
      // phase === "miss": shudder briefly, then fold shut in 3D & swoop up-right off the reels while the crystal orb unfolds back in
      const u = clamp01(s.t / M.s);
      if (!s.restored && s.t >= M.backAt && s.cell) {
        s.restored = true;
        s.cell.seen();
        s.cell.scale.set(0.02, 1); // not-look: unfold orb back cleanly as preview lifts off
      }
      if (s.restored && s.cell) {
        const bu = clamp01((s.t - M.backAt) / M.backS);
        s.cell.scale.set(Math.max(0.02, Math.sin(bu * (Math.PI / 2))), 1); // not-look: clean restore
        if (bu >= 1) s.cell.scale.set(ONE.x);
      }
      if (u >= 1) {
        this.releaseSlot(s);
        continue;
      }
      const flyT = Math.max(0, s.t - M.holdS), flyU = clamp01(flyT / Math.max(0.01, M.s - M.holdS)); // not-look: flight 0..1
      if (flyT > 0 && !s.sparked) {
        s.sparked = true;
        this.burstSparks(s.x, s.y);
      }
      const rock = s.t < M.holdS ? Math.sin((s.t / M.holdS) * TAU * 1.5) * M.rock : 0; // not-look: quick deflate rock
      const foldX = flyT > 0 ? Math.max(M.minX, Math.abs(Math.cos(outQuad(flyU) * M.spins * Math.PI))) : 1; // not-look: multi-spin fold as card flies away
      const sc = lerp(1, M.shrink, outQuad(flyU));
      s.card.position.set(s.x + M.vx * flyT, s.y + M.vy * flyT + 0.5 * M.g * flyT * flyT);
      s.card.rotation = rock + M.turn * outQuad(flyU);
      s.card.scale.set(foldX * sc, sc);
      s.card.alpha = (1 - flyU) ** 1.4; // not-look: smooth fade out
    }
    if (!any) this.body.visible = false;
  }
}
