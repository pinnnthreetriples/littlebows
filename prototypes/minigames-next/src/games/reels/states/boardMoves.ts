// How the board moves (design/parts/reelsBoard.ts): the whole of it, then its title letter by letter, the line, the buttons; the blow the theatre answers; the breath it takes while it waits; the
// button that was struck and the way out. All of it is a function of the board's own clock: nothing is made in a frame, and what stands is not touched.
import type { Container } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { type Blow, boardLook as M, type Entry, type Way } from "../../../design/parts/reelsBoard";
import type { Track } from "../../../design/parts/reelsRigs";
import { statesLook } from "../../../design/parts/reelsStates";
import { sheenLook } from "../../../design/parts/sheen";
import { clamp01 } from "../../../fx/curves";
import type { Sticker } from "../../../ui/pixi/sticker";
import type { Stage } from "../stage";
import { swing, track } from "../track";
import { haptic } from "../../../core/telegram";

const PX = reelsLook.sale.px, LIGHT = statesLook.board.light, W = M.waits, SOON = M.soon;
export type Manner = "glad" | "sad" | "soon";
/** `seats`: what holds each button, and where it stands */
export interface Parts { readonly node: Container; readonly title: Sticker; readonly line: Sticker; readonly seats: readonly Container[]; readonly at: readonly { readonly x: number; readonly y: number }[]; readonly lineY: number; readonly manner: Manner }
const at = (k: Track | undefined, t: number, rest: number): number => (k ? track(k, t) : rest);

export class BoardMoves {
  /** the way it goes now, and since when */
  private way: Way | null = null;
  private came: Entry | null = null;
  private struck = -1;
  private felt = 0;
  private leaves = false;
  /** something of it is moving */
  moving = false;
  /** the height of the panel; from its middle to the counter and to the console: px */
  private h = 0;
  private up = 0;
  private down = 0;
  constructor(private readonly body: Container, private readonly wide: number, private readonly feel: (b: Blow) => void) {}
  room(h: number, up: number, down: number): void {
    this.h = h;
    this.up = up;
    this.down = down;
  }
  enter(p: Parts, e: Entry): void {
    this.way = this.came = e;
    this.leaves = false;
    this.struck = -1;
    this.felt = 0;
    this.moving = true;
    this.pose(0);
    this.words(p, 0);
  }
  /** `button`: the one that was pressed, -1: none */
  leave(way: Way, button: number): void {
    this.way = way;
    this.leaves = this.moving = true;
    this.struck = button;
    if (button >= 0) this.feel(PRESSED);
  }
  /** `t`: s since it came, or since it goes; true: it has gone */
  step(p: Parts, t: number): boolean {
    const { way, came } = this;
    if (!way) return false;
    if (this.leaves) {
      this.pose(t);
      if (this.struck >= 0) this.push(p, t);
      return t >= way.s;
    }
    if (came) {
      while (this.felt < came.blows.length && t >= came.blows[this.felt].at) this.feel(came.blows[this.felt++]);
      this.pose(t);
      this.words(p, t);
      if (t < came.s) return false;
      this.came = null;
      this.moving = false;
    }
    this.wait(p, t);
    return false;
  }
  /** all of it stands */
  settle(p: Parts): void {
    this.letters(p, 0);
    p.line.y = p.lineY;
    p.line.scale.set(1); // not-look: its own size
    p.line.visible = true;
    for (let i = 0; i < p.seats.length; i++) this.seat(p, i, p.at[i].x, 0, 1, 1); // not-look: as it stands
    for (const l of p.title.parts) {
      l.scale.set(1); // not-look: its own size
      l.visible = true;
    }
  }
  private pose(t: number): void {
    const { body, h } = this, w = this.way!, far = at(w.far, t, 0), x = (w.about[0] * this.wide) / 2, y = (w.about[1] * h) / 2;
    body.pivot.set(x, y);
    body.position.set((x + at(w.x, t, 0)) * PX, (y + at(w.y, t, 0) + far * (far < 0 ? this.up : this.down)) * PX);
    body.scale.set(PX * at(w.kx, t, 1), PX * at(w.ky, t, 1));
    body.rotation = at(w.turn, t, 0);
  }
  private seat(p: Parts, i: number, x: number, y: number, kx: number, ky: number): void {
    const s = p.seats[i];
    s.position.set(x, p.at[i].y + y);
    s.scale.set(kx, ky);
    s.visible = ky > 0.01; // not-look: nobody sees less
  }
  /** its parts come in one after another */
  private words(p: Parts, t: number): void {
    const { title: T, line: L, btn: B } = this.came!, { parts } = p.title, n = parts.length;
    for (let i = 0; i < n; i++) {
      const u = clamp01((t - T.at - (T.spread * i) / n) / T.s), l = parts[i], ky = track(T.ky, u);
      l.scale.set(track(T.kx, u), ky);
      l.y = p.title.lettersY + track(T.y, u);
      l.visible = ky > 0.01; // not-look: as above
    }
    const v = clamp01((t - L.at) / L.s), tall = track(L.ky, v);
    p.line.scale.set(track(L.kx, v), tall);
    p.line.y = p.lineY + track(L.y, v);
    p.line.visible = tall > 0.01; // not-look: as above
    for (let i = 0; i < p.seats.length; i++) {
      const u = clamp01((t - B.at - i * B.spread) / B.s), { x } = p.at[i];
      this.seat(p, i, x + Math.sign(x) * M.aside * (1 - clamp01(u * 2)) ** 2, track(B.y, u), track(B.kx, u), track(B.ky, u)); // not-look: it is there as it is struck in
    }
  }
  private push(p: Parts, t: number): void {
    const { k, y } = M.struck, i = this.struck, by = track(k, t);
    this.seat(p, i, p.at[i].x, track(y, t), 2 - by > 1 ? 1 - (1 - by) / 2 : by, by); // not-look: it is pressed flat, not smaller
  }
  /** the letters stand `u` s after a wave has set out through them; before it and after it each is in its place */
  private letters(p: Parts, u: number, how: Track = W.wave, s: number = W.s): void {
    const { parts } = p.title;
    for (let i = 0; i < parts.length; i++) parts[i].y = p.title.lettersY + track(how, clamp01((u - i * W.lag) / s));
  }
  private wait(p: Parts, t: number): void {
    const { manner, title, seats } = p, soon = manner === "soon", every = soon ? SOON.every : sheenLook.period, since = t - (soon ? SOON.at : LIGHT.at), n = Math.floor(since / every), u = since - n * every;
    if (since < 0) return;
    const calls = soon || n < W.often || (n - W.often) % 2 === 1, sad = manner === "sad", s = sad ? W.sighS : W.s, wave = title.parts.length * W.lag + s, last = W.btn[W.btn.length - 1][0], over = Math.max(wave, last + (seats.length - 1) * LIGHT.next);
    if (soon) this.body.rotation = SOON.turn * (n % 2 ? -1 : 1) * swing(u, SOON.hz, SOON.damp);
    // one frame more than it lasts: it stands exactly where it stood
    if (!calls || u > over + 0.1) return void (this.moving = soon); // not-look: a slow phone's frame
    this.moving = soon || u < over;
    this.letters(p, u, sad ? W.sigh : W.wave, s);
    for (let i = 0; i < seats.length; i++) {
      const k = track(W.btn, u - i * LIGHT.next);
      this.seat(p, i, p.at[i].x, 0, k, k);
    }
  }
}
const PRESSED: Blow = { at: 0, quake: M.struck.quake, flare: 0, shake: 0, hop: 0, haptic: "press" };

/** What the theatre answers to a blow of the board: it jolts, the lamps flare and a light runs down them, the console and the arch are shaken, the symbols hop from the middle outwards. */
export const feels = ({ quake, lamps, desk, arch, reels }: Pick<Stage, "quake" | "lamps" | "desk" | "arch" | "reels">) => (b: Blow): void => {
  const H = M.hop, mid = (reels.length - 1) / 2;
  haptic(b.haptic);
  quake.hit(b.quake);
  if (b.flare) lamps.flare(b.flare);
  if (b.run) lamps.run(0);
  if (b.shake > 0) desk.moves.tap(b.shake);
  else if (b.shake < 0) arch.moves.lose();
  if (b.hop) for (let i = 0; i < reels.length; i++) reels[i].hop(Math.abs(i - mid) * H.lag, b.hop, H.row, H.s);
};
