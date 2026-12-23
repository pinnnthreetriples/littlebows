// The great words of «Лови шестерёнки» letter by letter: each letter of the painted picture is thrown at the stage from the player's side on a bow, strikes
// its place and shakes its neighbours; as the last one is in, the whole word slams. While they stand a jump runs through them again and again. They go as
// they came: blown at the player one by one, or drawn into a point. The letters are pieces of the same picture: nothing is made in a frame.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { gearsLook, type LetterWord } from "../../../design/parts/reelsGears";
import { bell, clamp01, inCubic, inQuad, lerp, outQuad, smooth } from "../../../fx/curves";
import { middle, part, spr } from "../parts";

const L = gearsLook.letters, H = bigLook.title.halo, HOT = bigLook.title.hotTint, HALF = 0.5;

interface Letter {
  s: Sprite; hot: Sprite; /** its place from the middle of all the words */ x: number; y: number; k: number; tall: number;
  /** when it is thrown, which way it comes from, is it in */ at: number; side: number; up: number; in: boolean;
  /** what the blows have done to it: how high it is, how much bigger, how it leans, and how fast that goes */
  oy: number; vy: number; ok: number; vk: number; or: number; vr: number;
  /** s since it was struck */ lit: number;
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
  readonly shine = new Container({ label: "lettersShine" });
  private readonly parts = [this.under, this.body, this.shine];
  private readonly all: Letter[] = [];
  private readonly halos: Sprite[] = [];
  private readonly cuts: Texture[] = [];
  /** when the last one is in: the word slams */
  private readonly slamAt: number;
  private t = -1;
  private slammed = false;
  private waved = 0;
  /** s since they were blown away */
  private gone = -1;
  /** `struck`: a letter is in its place there (from the middle of the words); `slam`: all of them */
  constructor(private readonly words: readonly LetterWord[], private readonly struck: (x: number, y: number) => void, private readonly slam: () => void) {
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
      const s = middle(t), hot = middle(t), far = Math.min(i, n - 1 - i);
      hot.blendMode = "add";
      hot.tint = HOT;
      // from both ends to the middle, one from the left, one from the right
      const nth = 2 * far + (i < n / 2 ? 0 : 1);
      this.all.push({ s, hot, x: ((ends[i] + ends[i + 1]) * HALF - HALF) * wide * w.k * w.grow[0], y: w.y, k: w.k, tall: w.grow[1] / w.grow[0], at: w.at + nth * L.lag, side: i < n / 2 ? -1 : 1, up: !w.low && nth % 4 < 2 ? -1 : 1, in: false, oy: 0, vy: 0, ok: 0, vk: 0, or: 0, vr: 0, lit: 1 }); // not-look: two from above, two from below
    });
  }
  get on(): boolean {
    return this.t >= 0;
  }
  hide(): void {
    this.t = this.gone = -1;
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
  /** they are blown at the player */
  break(): void {
    if (this.on && this.gone < 0) this.gone = 0;
  }
  pose(x: number, y: number): void {
    for (let i = 0; i < this.parts.length; i++) this.parts[i].position.set(x, y);
  }
  /** `out`: how far they have been drawn into a point `toY` under their middle */
  step(dt: number, out: number, toY: number): void {
    if (this.t < 0) return;
    const was = this.waved;
    this.t += dt;
    if (this.gone >= 0) this.gone += dt;
    if (this.slammed) this.waved += dt;
    if (!this.slammed && this.t >= this.slamAt) this.whole();
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], late = L.wave.lag * i;
      if (this.slammed && was <= late && this.waved > late) this.kick(o, L.wave.v, L.wave.k, 0, L.wave.lit);
      this.move(o, dt, out, toY);
    }
    if (this.waved > L.wave.every) this.waved = 0;
    this.night(out, toY);
    if (this.gone > L.blow.s + L.blow.lag * this.all.length) this.hide();
  }
  private kick(o: Letter, up: number, k: number, turn: number, lit: number): void {
    o.vy -= up;
    o.vk += k;
    o.vr += turn;
    o.lit = Math.min(o.lit, lit);
  }
  /** all of them are in: they are pressed and leap at the player together */
  private whole(): void {
    this.slammed = true;
    this.waved = -L.wave.first;
    for (let i = 0; i < this.all.length; i++) this.kick(this.all[i], 0, L.slam.k, 0, 0);
    this.slam();
  }
  private land(o: Letter): void {
    o.in = true;
    this.kick(o, 0, -L.hit.k, o.side * L.hit.turn, 0);
    for (let i = 0; i < this.all.length; i++) {
      const p = this.all[i], d = Math.hypot(p.x - o.x, p.y - o.y);
      if (p === o || !p.in || d > L.hit.far) continue;
      const near = 1 - d / L.hit.far;
      this.kick(p, L.hit.v * near, 0, Math.sign(p.x - o.x) * L.hit.push * near, 1);
    }
    this.struck(o.x, o.y);
  }
  private move(o: Letter, dt: number, out: number, toY: number): void {
    const { s, hot } = o, u = (this.t - o.at) / L.s;
    s.visible = u > 0;
    hot.visible = false;
    if (!s.visible) return;
    if (u >= 1 && !o.in) this.land(o);
    if (u < 1) {
      this.fly(o, s, u);
      s.alpha = clamp01(u / L.seen);
      // a lit copy a moment behind it is its trail
      hot.visible = u > L.trail.late;
      if (!hot.visible) return;
      this.fly(o, hot, u - L.trail.late);
      hot.alpha = L.trail.a;
      return;
    }
    this.spring(o, dt);
    const k = o.k * (1 + o.ok), w = inCubic(out), left = 1 - w;
    s.position.set(o.x * left * (1 + o.ok * L.spring.out), lerp(o.y + o.oy, toY, w));
    s.rotation = o.or;
    s.scale.set(k * left, k * o.tall * left);
    s.alpha = 1;
    if (this.gone >= 0) this.blown(o);
    const a = L.hit.lit * Math.exp(-o.lit * L.hit.out);
    hot.visible = a > gearsLook.few;
    if (!hot.visible) return;
    hot.position.copyFrom(s.position);
    hot.rotation = s.rotation;
    hot.scale.copyFrom(s.scale);
    hot.alpha = a * s.alpha;
  }
  /** on a bow from the player's side, faster and faster: it is quickest as it strikes */
  private fly(o: Letter, s: Sprite, u: number): void {
    const left = 1 - inQuad(u), bow = bell(u) * L.from.bow;
    s.position.set(o.x + o.side * (L.from.x * left + bow), o.y + o.up * L.from.y * left);
    s.rotation = o.side * o.up * L.from.turn * left;
    const k = o.k * lerp(1, L.from.k, left);
    s.scale.set(k, k * o.tall);
  }
  private spring(o: Letter, dt: number): void {
    const S = L.spring;
    o.lit += dt;
    o.vy += (-S.k * o.oy - S.damp * o.vy) * dt;
    o.vk += (-S.k * o.ok - S.damp * o.vk) * dt;
    o.vr += (-S.k * o.or - S.damp * o.vr) * dt;
    o.oy += o.vy * dt;
    o.ok += o.vk * dt;
    o.or += o.vr * dt;
  }
  /** pressed together for a moment, then past the player, each its own way */
  private blown(o: Letter): void {
    const B = L.blow, { s } = o, press = clamp01(this.gone / B.press), u = clamp01((this.gone - B.press) / (B.s - B.press)), far = outQuad(u);
    const x = s.position.x * (1 - B.squeeze * press), y = s.position.y * (1 - B.squeeze * press), way = o.x === 0 ? o.side : o.x / B.wide;
    s.position.set(x + way * B.x * far, y + o.up * B.y * far);
    s.rotation += o.side * B.turn * far;
    s.scale.set(s.scale.x * lerp(1 - B.squeeze * press, B.k, far), s.scale.y * lerp(1 - B.squeeze * press, B.k, far));
    s.alpha = u >= 1 ? 0 : clamp01((1 - u) / B.melt);
  }
  /** a night in the shape of the words behind them, so that they stand clear of the rays; gold as they slam */
  private night(out: number, toY: number): void {
    const since = this.t - this.slamAt, hot = since < 0 ? 0 : clamp01(1 - since / H.hotS), w = inCubic(out);
    for (let i = 0; i < this.halos.length; i++) {
      const s = this.halos[i], o = this.words[i];
      s.visible = since > 0 && this.gone < 0 && out < 1;
      if (!s.visible) continue;
      s.position.set(0, lerp(o.y, toY, w));
      s.scale.set(o.k * o.grow[0] * (1 + H.swell * hot) * (1 - w), o.k * o.grow[1] * (1 + H.swell * hot) * (1 - w));
      s.tint = hot > 0 ? H.hot : H.tint;
      s.alpha = (hot > 0 ? hot : smooth(0, H.nightS, since - H.hotS) * H.a) * (1 - w);
    }
  }
}
