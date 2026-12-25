// The great words of «Лови шестерёнки» letter by letter: each letter of the painted picture flies in from the screen's edges on a bow, strikes
// its place and shakes its neighbours; as the last one is in, the whole word slams. While they stand a jump runs through them again and again. They go as
// they came, scattered off the edges, or are drawn into a point one after another («ПОЛНЫЙ ЗАВОД!» of windWords.ts goes into the stone). The letters are pieces of the same picture: nothing is made in a frame.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { gearsLook, type LetterWord } from "../../../design/parts/reelsGears";
import { bell, clamp01, inQuad, lerp, outQuad, smooth, springStep } from "../../../fx/curves";
import { Flickers } from "../../../fx/flicker";
import { blink, part, spr } from "../parts";

const L = gearsLook.letters, D = L.dive, H = bigLook.title.halo, HOT = bigLook.title.hotTint, HALF = 0.5;

interface Letter {
  s: Sprite; hot: Sprite; /** its place from the middle of all the words */ x: number; y: number; k: number; tall: number;
  /** when it is thrown, which way it comes from, is it in */ at: number; side: number; up: number; in: boolean;
  /** what the blows have done to it: how high it is, how much bigger, how it leans, and how fast that goes */
  oy: number; vy: number; ok: number; vk: number; or: number; vr: number;
  /** s since it was struck */ lit: number;
  /** how many go into the point before it; -1: it is there */ nth: number;
}

/** the letters of a picture: they share its place in the memory */
function cut(word: LetterWord): Texture[] {
  const t = part(word.art), { frame: f, orig: o } = t, ends = [0, ...word.cuts, 1];
  return word.cuts.concat(1).map((b, i) => {
    const a = ends[i];
    return new Texture({ source: t.source, frame: new Rectangle(f.x + a * f.width, f.y, (b - a) * f.width, f.height), orig: new Rectangle(0, 0, (b - a) * o.width, o.height) });
  });
}

export class Letters {
  /** behind them (their night); the letters; their light, for the layer of the lights */
  readonly under = new Container({ label: "lettersUnder" });
  readonly body = new Container({ label: "letters" });
  readonly shine = new Flickers({ label: "lettersShine" });
  private readonly parts = [this.under, this.body, this.shine];
  private readonly all: Letter[] = [];
  private readonly halos: Sprite[] = [];
  private readonly cuts: Texture[] = [];
  /** when the last one is in: the word slams */
  private readonly slamAt: number;
  private t = -1;
  private slammed = false;
  private waved = 0;
  /** s since they were blown away, or drawn into a point: where that is */
  private gone = -1;
  private sinks = false;
  private toX = 0;
  private toY = 0;
  /** `struck`: a letter is in its place there (from the middle of the words); `slam`: all of them; `home`: one is in the point it was drawn into, the last one */
  constructor(private readonly words: readonly LetterWord[], private readonly struck: (x: number, y: number) => void, private readonly slam: () => void, private readonly home?: (last: boolean) => void) {
    for (const w of words) this.word(w);
    this.slamAt = Math.max(...this.all.map((o) => o.at)) + L.s + L.slam.wait;
    // the last ones come over the others
    this.body.addChild(...this.all.map((o) => o.s));
    this.shine.addChild(...this.all.map((o) => o.hot));
    this.under.addChild(...this.halos);
    // the cut pictures go with them
    this.body.once("destroyed", () => {
      for (const t of this.cuts) t.destroy(false);
    });
    this.hide();
  }
  private word(w: LetterWord): void {
    const wide = part(w.art).orig.width, ends = [0, ...w.cuts, 1], n = ends.length - 1, halo = spr(w.halo);
    this.halos.push(halo);
    cut(w).forEach((t, i) => {
      this.cuts.push(t);
      const s = blink(t), hot = blink(t), far = Math.min(i, n - 1 - i);
      hot.blendMode = "add";
      hot.tint = HOT;
      // from both ends to the middle, one from the left, one from the right
      const nth = 2 * far + (i < n / 2 ? 0 : 1);
      this.all.push({ s, hot, x: ((ends[i] + ends[i + 1]) * HALF - HALF) * wide * w.k * w.grow[0], y: w.y, k: w.k, tall: w.grow[1] / w.grow[0], at: w.at + nth * L.lag, side: i < n / 2 ? -1 : 1, up: !w.low && nth % 4 < 2 ? -1 : 1, in: false, oy: 0, vy: 0, ok: 0, vk: 0, or: 0, vr: 0, lit: 1, nth: 0 }); // not-look: two from above, two from below
    });
  }
  get on(): boolean {
    return this.t >= 0;
  }
  hide(): void {
    this.t = this.gone = -1;
    this.sinks = false;
    for (const c of this.parts) c.visible = false;
  }
  say(): void {
    this.t = this.waved = 0;
    this.gone = -1;
    this.slammed = false;
    for (const o of this.all) {
      o.in = o.s.visible = o.hot.visible = false;
      o.oy = o.vy = o.ok = o.vk = o.or = o.vr = 0;
      o.lit = 1;
    }
    for (const c of this.parts) c.visible = true;
  }
  /** a jump runs through them from the left to the right */
  wave(): void {
    if (this.slammed) this.waved = 0;
  }
  /** a finger at (x, y) from their middle: those near it are thrown aside, and light up */
  poke(x: number, y: number): void {
    if (this.slammed && this.gone < 0) this.shove(x, y, L.poke.far, L.poke.v, L.poke.push, L.poke.k, null);
  }
  /** they are blown apart */
  break(): void {
    if (this.on && this.gone < 0) this.gone = 0;
  }
  /** they are drawn into the point (x, y) from their middle, the nearest first */
  dive(x: number, y: number): void {
    if (!this.on || this.gone >= 0) return;
    this.gone = 0;
    this.sinks = true;
    this.toX = x;
    this.toY = y;
    const far = (o: Letter): number => Math.hypot(o.x - x, o.y - y);
    for (const o of this.all) o.nth = this.all.filter((p) => far(p) < far(o)).length;
  }
  /** s from then till the last of them is in it */
  get dives(): number {
    return D.crouch + D.s + D.lag * (this.all.length - 1);
  }
  pose(x: number, y: number, k = 1, a = 1): void {
    for (let i = 0; i < this.parts.length; i++) {
      const c = this.parts[i];
      c.position.set(x, y);
      c.scale.set(k);
      c.alpha = a;
    }
  }
  step(dt: number): void {
    if (this.t < 0) return;
    const was = this.waved;
    this.t += dt;
    if (this.gone >= 0) this.gone += dt;
    if (this.slammed) this.waved += dt;
    if (!this.slammed && this.t >= this.slamAt) this.whole();
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], late = L.wave.lag * i;
      if (this.slammed && was <= late && this.waved > late) this.kick(o, L.wave.v, L.wave.k, 0, L.wave.lit);
      this.move(o, dt);
    }
    if (this.waved > L.wave.every) this.waved = 0;
    this.night();
    if (this.gone > (this.sinks ? this.dives : L.blow.s + L.blow.lag * this.all.length)) this.hide();
  }
  private kick(o: Letter, up: number, k: number, turn: number, lit: number): void {
    o.vy -= up;
    o.vk += k;
    o.vr += turn;
    o.lit = Math.min(o.lit, lit);
  }
  /** all of them are in: they are pressed and leap together */
  private whole(): void {
    this.slammed = true;
    this.waved = -L.wave.first;
    for (let i = 0; i < this.all.length; i++) this.kick(this.all[i], 0, L.slam.k, 0, 0);
    this.slam();
  }
  private land(o: Letter): void {
    o.in = true;
    this.kick(o, 0, -L.hit.k, o.side * L.hit.turn, 0);
    this.shove(o.x, o.y, L.hit.far, L.hit.v, L.hit.push, 0, o);
    this.struck(o.x, o.y);
  }
  /** those that stand near (x, y) are thrown up and aside */
  private shove(x: number, y: number, far: number, v: number, push: number, k: number, but: Letter | null): void {
    for (let i = 0; i < this.all.length; i++) {
      const p = this.all[i], d = Math.hypot(p.x - x, p.y - y);
      if (p === but || !p.in || d > far) continue;
      const near = 1 - d / far;
      this.kick(p, v * near, k * near, Math.sign(p.x - x) * push * near, k ? 1 - near : 1); // not-look: right under a finger it is as bright as after a blow
    }
  }
  private move(o: Letter, dt: number): void {
    const { s, hot } = o, u = (this.t - o.at) / L.s;
    s.visible = u > 0;
    if (u >= 1 && !o.in) this.land(o);
    if (u < 1) {
      hot.visible = false;
      if (!s.visible) return;
      this.fly(o, s, u);
      s.alpha = clamp01(u / L.seen);
      return;
    }
    this.spring(o, dt);
    const k = o.k * (1 + o.ok);
    s.position.set(o.x * (1 + o.ok * L.spring.out), o.y + o.oy);
    s.rotation = o.or;
    s.scale.set(k, k * o.tall);
    s.alpha = 1;
    let a = L.hit.lit * Math.exp(-o.lit * L.hit.out);
    if (this.sinks) a = Math.max(a, this.drawn(o));
    else if (this.gone >= 0) this.blown(o);
    hot.visible = a > gearsLook.few;
    if (!hot.visible) return;
    hot.tint = HOT;
    hot.position.copyFrom(s.position);
    hot.rotation = s.rotation;
    hot.scale.copyFrom(s.scale);
    hot.alpha = a * s.alpha;
  }
  /** on a bow from the screen's edge, faster and faster: it is quickest as it strikes */
  private fly(o: Letter, s: Sprite, u: number): void {
    const left = 1 - inQuad(u), bow = bell(u) * L.from.bow;
    s.position.set(o.x + o.side * (L.from.x * left + bow), o.y + o.up * L.from.y * left);
    s.rotation = o.side * o.up * L.from.turn * left;
    const k = o.k * lerp(1, L.from.k, left);
    s.scale.set(k, k * o.tall);
  }
  private spring(o: Letter, real: number): void {
    const S = L.spring, dt = springStep(real);
    o.lit += real;
    o.vy += (-S.k * o.oy - S.damp * o.vy) * dt;
    o.vk += (-S.k * o.ok - S.damp * o.vk) * dt;
    o.vr += (-S.k * o.or - S.damp * o.vr) * dt;
    o.oy += o.vy * dt;
    o.ok += o.vk * dt;
    o.or += o.vr * dt;
  }
  /** pressed together for a moment, then off the edges, each its own way */
  private blown(o: Letter): void {
    const B = L.blow, { s } = o, press = clamp01(this.gone / B.press), u = clamp01((this.gone - B.press) / (B.s - B.press)), far = u;
    const x = s.position.x * (1 - B.squeeze * press), y = s.position.y * (1 - B.squeeze * press), way = o.x === 0 ? o.side : o.x / B.wide;
    s.position.set(x + way * B.x * far, y + o.up * B.y * far);
    s.rotation += o.side * B.turn * far;
    s.scale.set(s.scale.x * lerp(1 - B.squeeze * press, B.k, far), s.scale.y * lerp(1 - B.squeeze * press, B.k, far));
    s.alpha = u >= 1 ? 0 : clamp01((1 - u) / B.melt);
  }
  /** a leap up, then on a bow into the point, drawn out along its way; how bright it is */
  private drawn(o: Letter): number {
    const { s } = o, up = outQuad(clamp01(this.gone / D.crouch)), q = clamp01((this.gone - D.crouch - o.nth * D.lag) / D.s), u = q ** D.pow, v = 1 - u;
    if (q >= 1) {
      s.visible = false;
      if (o.nth >= 0) this.home?.(o.nth === this.all.length - 1);
      o.nth = -1;
      return 0;
    }
    const x0 = s.position.x * (1 - D.small * up), y0 = s.position.y * (1 - D.small * up) - D.up * up, x1 = x0 + o.side * D.bow, y1 = y0 - D.rise, { toX, toY } = this;
    s.position.set(v * v * x0 + 2 * u * v * x1 + u * u * toX, v * v * y0 + 2 * u * v * y1 + u * u * toY);
    const dx = v * (x1 - x0) + u * (toX - x1), dy = v * (y1 - y0) + u * (toY - y1), k = lerp(1 - D.small * up, D.k, u), along = Math.min(1, u * 4); // not-look: it has turned into its way in the first quarter of it
    s.rotation += Math.atan2(-dx, Math.abs(dy)) * along;
    s.scale.set(s.scale.x * k * (1 - D.thin * along), s.scale.y * k * (1 + D.long * along * v));
    return D.lit * up * lerp(0.4, 1, u); // not-look: it is lit already as it leaps
  }
  /** a night in the shape of the words behind them, so that they stand clear of the rays; gold as they slam */
  private night(): void {
    const since = this.t - this.slamAt, hot = since < 0 ? 0 : clamp01(1 - since / H.hotS);
    for (let i = 0; i < this.halos.length; i++) {
      const s = this.halos[i], o = this.words[i];
      const left = this.sinks ? 1 - clamp01(this.gone / D.crouch) : this.gone < 0 ? 1 : 0;
      s.visible = since > 0 && left > 0;
      if (!s.visible) continue;
      s.position.set(0, o.y);
      s.scale.set(o.k * o.grow[0] * (1 + H.swell * hot), o.k * o.grow[1] * (1 + H.swell * hot));
      s.tint = hot > 0 ? H.hot : H.tint;
      s.alpha = left * (hot > 0 ? hot * L.slam.light : smooth(0, H.nightS, since - H.hotS) * H.a);
    }
  }
}
