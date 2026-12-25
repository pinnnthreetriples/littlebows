// Words thrown right on the stage of «Лови шестерёнки», with no plate under them: the big win's own words (big/title.ts), one after another. Each strikes,
// rings, floats before a night of its own shape with a gleam over its letters.
import { Container } from "pixi.js";
import type { BigWord } from "../../../design/parts/reelsBig";
import { gearsLook } from "../../../design/parts/reelsGears";
import { clamp01, inQuad, outQuad } from "../../../fx/curves";
import { Word } from "../big/title";

const F = gearsLook.sigh.flee;

export class Title {
  /** behind them (their night, the trail of their flight); the words; their light, for the layer of the lights */
  readonly under = new Container({ label: "gearsTitleUnder" });
  readonly body = new Container({ label: "gearsTitle" });
  readonly shine = new Container({ label: "gearsTitleShine" });
  private readonly words: Word[];
  private readonly parts = [this.under, this.body, this.shine] as const;
  private t = -1;
  private struck = 0;
  /** `hit`: the word `i` has struck, its middle so far under the title's own */
  constructor(looks: readonly BigWord[], private readonly hit: (i: number, y: number) => void) {
    this.words = looks.map((l) => new Word(l));
    for (const w of this.words) {
      this.under.addChild(w.under);
      this.body.addChild(w.body);
      this.shine.addChild(w.shine);
    }
    this.hide();
  }
  hide(): void {
    this.t = -1;
    for (const c of this.parts) c.visible = false;
    for (const w of this.words) w.hide();
  }
  /** they crouch back and dash off the screen, one after another: `u` 0..1 */
  flee(u: number): void {
    const n = this.words.length - 1;
    for (let i = 0; i <= n; i++) {
      const q = clamp01((u - i * F.lag) / (1 - n * F.lag)), back = clamp01(q / F.crouch), go = inQuad(clamp01((q - F.crouch) / (1 - F.crouch)));
      this.words[i].slide(-F.back * outQuad(back) * (1 - go) + F.far * go, go > 0 ? F.long * Math.min(1, go * 4) : -F.press * back); // not-look: it is drawn out from its first quarter on
    }
  }
  say(): void {
    this.t = this.struck = 0;
    for (const w of this.words) w.throwIn(w.look.at);
    for (const c of this.parts) c.visible = true;
    this.pose(0, 0, 1, 1);
  }
  get on(): boolean {
    return this.t >= 0;
  }
  pose(x: number, y: number, k: number, a: number): void {
    for (let i = 0; i < this.parts.length; i++) {
      const c = this.parts[i];
      c.position.set(x, y);
      c.scale.set(k);
      c.alpha = a;
    }
  }
  /** `out`: how far it has been drawn into a point `toY` under its middle */
  step(dt: number, out: number, toY: number): void {
    if (this.t < 0) return;
    this.t += dt;
    for (let i = 0; i < this.words.length; i++) {
      const w = this.words[i], L = w.look;
      w.step(dt, 0, 0, out, toY);
      if (i !== this.struck || this.t < L.at + L.hit) continue;
      this.struck++;
      // each blow throws those before it aside
      for (let j = 0; j < i; j++) this.words[j].nudge(1, w);
      w.wave(L.k);
      this.hit(i, L.y);
    }
  }
}
