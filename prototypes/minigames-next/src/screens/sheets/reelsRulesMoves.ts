// How «КАК ИГРАТЬ» of «Барабаны» comes and turns its page: nothing in it fades. The three alike roll in on their drums and strike one after another, the
// gear is wound in and runs on, the ball stands up from under its foot, the words flap over like the plates of a station's board; the page grows from its
// lower edge, its ribbon flips to the other word. One clock, no tweens: a press in the middle finds every button where it is. Its look: design/parts/reelsStates.ts `moves`.
import type { Container } from "pixi.js";
import { statesLook } from "../../design/parts/reelsStates";
import { bell, clamp01, lerp, outBack, outCubic } from "../../fx/curves";
import { Label } from "../../ui/pixi/kit";
import type { Sheet, Turned } from "./base";

const M = statesLook.moves, SHUT = 0.02; // not-look: a plate seen edge-on, no size at all has no matrix

/** whose size and place it is when it stands: nobody else's; the window's, which lays it out anew at every opening; its own life's, which sets its `y` in every frame */
type Of = "own" | "laid" | "live";
/** a part that moves: its place and size when it stands, when it sets off; `half`: half its height, if it hangs from its top */
interface Part { o: Container; of: Of; y: number; sx: number; sy: number; at: number; half: number }
type Way = (p: Part, t: number) => void;
const part = (o: Container, at: number, of: Of = "own", half = 0): Part => ({ o, of, y: o.y, sx: o.scale.x, sy: o.scale.y, at, half });

/** a plate that flaps over about its middle */
const flap: Way = (p, t) => {
  const v = Math.max(SHUT, outBack((t - p.at) / M.flap.s, M.flap.over));
  p.o.visible = t > p.at;
  p.o.scale.y = p.sy * v;
  if (p.half) p.o.y = p.y + p.half * (1 - v);
};
/** a picture that rolls in on its drum and strikes */
const roll: Way = (p, t) => {
  const u = (t - p.at) / M.roll.s, v = outBack(u, M.roll.over), hit = 1 + M.roll.squash * bell((t - p.at - M.roll.s * M.roll.lands) / M.roll.squashS);
  p.o.visible = u > 0;
  p.o.y = (p.of === "live" ? p.o.y : p.y) - M.roll.from * (1 - v);
  p.o.scale.set(p.sx * hit, (p.sy * Math.max(SHUT, outCubic(u))) / hit);
};
/** wound in like a spring: past its place and back a tooth */
const wind: Way = (p, t) => {
  const u = (t - p.at) / M.wind.s, v = Math.max(SHUT, outBack(u, M.wind.over));
  p.o.visible = u > 0;
  p.o.scale.set(p.sx * v, p.sy * v);
  p.o.rotation = M.wind.turn * (outBack(u, M.wind.over) - 1);
};
/** it stands up from its foot: tall and thin, then wide, then itself */
const rise: Way = (p, t) => {
  const u = (t - p.at) / M.rise.s, v = Math.max(SHUT, outBack(u, M.rise.over));
  p.o.visible = u > 0;
  p.o.scale.set(p.sx * Math.max(SHUT, clamp01(u * M.rise.wide) * (2 - v)), p.sy * v);
  p.o.y = p.y + M.rise.foot * (1 - v);
};

/** the words of a line, each a plate, in the order they are read */
const plates = (c: Container, out: Container[] = []): Container[] => {
  for (const k of c.children) k instanceof Label ? out.push(k) : plates(k as Container, out);
  return out;
};

/** A window's moves; it is made as the window opens and goes with it. */
export class RulesMoves {
  private readonly parts: Part[] = [];
  private readonly ways: Way[] = [];
  private readonly end: number;
  private t = 0;
  private last = -1;
  /** the second page's lines */
  private rows: Part[] = [];
  private rowWays: Way[] = [];
  private turn: Turned | null = null;
  private turnT = 0;
  private ry = 0;
  private rs = 1;
  private cy = 0;
  /** `lines`: the picture and the words of each; `cta`: the button, which stands there from the first frame and hops when all is said */
  constructor(private readonly s: Sheet, lines: readonly { icon: Container; words: Container }[], private readonly cta: Container) {
    lines.forEach(({ icon, words }, i) => {
      const at = M.at + i * M.step;
      if (i === 0) icon.children.forEach((c, j) => this.add(c as Container, at + j * M.roll.lag, roll, "live"));
      else this.add(icon, at, i === 1 ? wind : rise, "laid");
      plates(words).forEach((w, j) => this.add(w, at + M.flap.after + j * M.flap.lag, flap));
    });
    this.end = Math.max(M.hop.at + M.hop.s, ...this.parts.map((p) => p.at + M.wind.s + M.roll.squashS));
    this.ctaY = cta.y;
    s.onTurn = (t) => this.turned(t);
    s.tick(this.tick);
    this.play();
  }
  private readonly ctaY: number;
  private add(o: Container, at: number, way: Way, of?: Of): void {
    this.parts.push(part(o, at, of));
    this.ways.push(way);
  }
  /** The window has closed, or another one takes its lines, wherever they were on their way: they are as they were made. */
  drop(): void {
    this.t = this.end;
    this.turn = null;
    for (const { o, of, sx, sy } of this.parts) {
      o.visible = true;
      o.rotation = 0;
      if (of !== "laid") o.scale.set(sx, sy);
    }
  }
  /** the next page's lines, a picture and its words each; the last may be words alone */
  list(rows: readonly { icon: Container | null; words: Container; hangs: boolean }[]): void {
    const R = M.rows;
    rows.forEach(({ icon, words, hangs }, i) => {
      const at = R.at + i * R.step;
      if (icon) {
        this.rows.push(part(icon, at));
        this.rowWays.push(roll);
      }
      this.rows.push(part(words, at + R.words, "own", hangs ? words.height / 2 : 0));
      this.rowWays.push(flap);
    });
  }
  /** the panel shows another page: it grows, or sinks, from its lower edge */
  private turned(t: Turned): void {
    this.settle();
    this.turn = t;
    this.turnT = 0;
    [this.ry, this.rs, this.cy] = [t.ribbon.y, t.ribbon.scale.y, t.cross?.y ?? 0];
    if (t.back) {
      // its lines come again, at once
      this.rows.length = this.rowWays.length = 0;
      this.t = M.at;
    } else this.t = this.end;
    this.play();
    this.grow();
  }
  private settle(): void {
    const { turn } = this;
    this.turn = null;
    if (!turn || turn.ribbon.destroyed) return;
    turn.ribbon.y = this.ry;
    turn.ribbon.scale.y = this.rs;
    if (turn.cross) turn.cross.y = this.cy;
  }
  private readonly tick = (now: number): void => {
    // a long frame is not jumped over
    const dt = this.last < 0 ? 0 : Math.min(now - this.last, M.frameS);
    this.last = now;
    const was = this.t;
    this.t += dt;
    if (was < this.end) this.play();
    if (!this.turn) return;
    this.turnT += dt;
    this.grow();
  };
  private play(): void {
    const { parts, ways, t } = this;
    for (let i = 0; i < parts.length; i++) ways[i](parts[i], t);
    this.cta.y = this.ctaY - M.hop.up * bell((t - M.hop.at) / M.hop.s);
  }
  private grow(): void {
    const { turn, turnT: t, rows, rowWays } = this, T = M.turn;
    if (!turn) return;
    const { from, to, body, ribbon, cross } = turn, over = to > from ? Math.min(T.over, Math.max(0, this.s.maxH - to)) : -T.over;
    const h = lerp(from, to, outCubic(t / T.s)) + over * bell((t - T.s * T.lands) / T.overS), up = to - h;
    body.resize(this.s.bw, h);
    body.y = up;
    if (cross) cross.y = this.cy + up;
    ribbon.y = this.ry + up;
    ribbon.scale.y = this.rs * Math.max(SHUT, outBack(t / T.flipS, T.flipOver));
    for (let i = 0; i < rows.length; i++) rowWays[i](rows[i], t);
    if (t > T.endS) this.settle();
  }
}
