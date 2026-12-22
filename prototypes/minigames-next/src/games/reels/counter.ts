// The arch's counter: as many cells as the sum has digits, the row always in the middle between two gears, the digits on drums. In place of
// a sum it can say a gift («−20%», a video, a key).
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { bell, clamp01, lerp, outBack, outQuad } from "../../fx/curves";
import { Digits, digitAt, long, Roll } from "./digits";
import { spr } from "./parts";

const C = reelsLook.arch.counter, SIGNS = reelsLook.digit.signs, SIGN0 = 10;
/** a sign or a digit of the word, or a picture in its cell */
export type Glyph = string | "video" | "key";
interface Slot { bg: Sprite; open: number; from: number; goal: number; t: number; x: number; glyph: number; drop: number }

export class Counter extends Container {
  private readonly digits = new Digits("rl_dw", C.most * 2);
  private readonly roll = new Roll();
  private readonly slots: Slot[] = [];
  private readonly gears: Sprite[];
  private readonly icons: Record<"video" | "key", Sprite>;
  private icon: { s: Sprite; slot: number; t: number; k: number } | null = null;
  private count = 0;
  private turn = 0;
  private said = false;
  private dirty = true;
  private hit: number = C.punch.s;
  private readonly at = { d: 0, f: 0, whole: 0 };
  /** a new cell opens at the row's left end: x of that end */
  onOpen: ((x: number) => void) | null = null;
  constructor() {
    super({ label: "counter" });
    this.position.set(C.x, C.y);
    this.gears = [spr("rl_gear_g", 0, C.gearY, C.gear), spr("rl_gear_g", 0, C.gearY, C.gear)];
    this.addChild(...this.gears);
    for (let i = 0; i < C.most; i++) {
      const bg = spr("rl_cell");
      this.addChild(bg);
      this.slots.push({ bg, open: i ? 0 : 1, from: 0, goal: i ? 0 : 1, t: 1, x: 0, glyph: 0, drop: 1 });
    }
    this.icons = { video: spr("rl_fm_video"), key: spr("nt_key") };
    this.addChild(this.digits, this.icons.video, this.icons.key);
    this.icons.video.visible = this.icons.key.visible = false;
    this.count = 1;
    this.place();
  }
  get value(): number {
    return this.roll.goal;
  }
  get speaks(): boolean {
    return this.said;
  }
  private fit(n: number): void {
    if (n === this.count) return;
    const more = n > this.count;
    this.count = n;
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], goal = i < n ? 1 : 0;
      if (s.goal === goal) continue;
      s.goal = goal;
      s.from = s.open;
      s.t = 0;
    }
    if (more) this.onOpen?.(C.x - ((n - 1) * C.step) / 2);
  }
  set(v: number): void {
    this.hush();
    this.roll.set(v);
    this.fit(Math.min(C.most, long(v)));
    this.dirty = true;
  }
  /** rolls to a sum; resolves when it stands */
  to(v: number, s: number, ease: (u: number) => number): Promise<void> {
    this.hush();
    return this.roll.go(v, s, ease);
  }
  hurry(): void {
    this.roll.hurry();
  }
  private hush(): void {
    this.said = false;
    this.icon = null;
    this.icons.video.visible = this.icons.key.visible = false;
    this.dirty = true;
  }
  /** a gift instead of a sum, a glyph a cell; said over another, only what differs falls in, and at once */
  say(glyphs: readonly Glyph[]): void {
    const over = this.said && !this.icon;
    this.hush();
    this.roll.set(0);
    this.said = true;
    glyphs.forEach((g, k) => {
      const i = glyphs.length - 1 - k, s = this.slots[i], sign = SIGNS.indexOf(g);
      const glyph = sign >= 0 ? SIGN0 + sign : Number(g);
      if (!over || !s.goal || s.glyph !== glyph) s.drop = over ? 0 : -C.dropGap * (k + 1);
      s.glyph = glyph;
      if (g !== "video" && g !== "key") return;
      const pic = this.icons[g], w = pic.texture.width, h = pic.texture.height;
      s.glyph = -1;
      this.icon = { s: pic, slot: i, t: s.drop, k: C.icon / Math.max(w, h) };
    });
    this.fit(glyphs.length);
  }
  /** something has flown into it: it leaps */
  punch(): void {
    this.hit = 0;
  }
  step(dt: number): void {
    if (this.hit < C.punch.s) {
      this.hit += dt;
      this.scale.set(lerp(1, C.punch.k, bell(Math.sqrt(clamp01(this.hit / C.punch.s))) ** 2));
    }
    if (this.roll.moving) {
      this.roll.step(dt);
      this.turn += dt * C.spin;
      this.fit(Math.min(C.most, long(this.roll.v)));
      this.dirty = true;
    }
    for (const s of this.slots) {
      if (s.open !== s.goal) {
        s.t += dt;
        const u = clamp01(s.t / (s.goal ? C.open : C.shut));
        s.open = u >= 1 ? s.goal : s.from + (s.goal - s.from) * (s.goal ? outBack(u) : u * u);
        this.dirty = true;
      }
      if (this.said && s.drop < C.dropS) {
        s.drop += dt;
        this.dirty = true;
      }
    }
    if (this.dirty) this.place();
  }
  private place(): void {
    this.dirty = false;
    let wide = 0;
    for (const s of this.slots) wide += s.open * C.step;
    let right = wide / 2;
    const D = this.digits, h = C.h / 2;
    D.begin();
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], open = s.open;
      s.bg.visible = open > C.minOpen;
      s.x = right - (open * C.step) / 2;
      right -= open * C.step;
      if (!s.bg.visible) continue;
      s.bg.x = s.x;
      s.bg.scale.x = open;
      const k = C.digit * open;
      if (this.said) {
        const y = C.dy - C.roll * (1 - outBack(clamp01(s.drop / C.dropS)));
        if (s.glyph >= 0 && s.goal) D.put(s.glyph, s.x, y, k, C.digit, -h, h);
        continue;
      }
      digitAt(this.roll.v, i, this.at);
      const { d, f } = this.at;
      D.put(d, s.x, C.dy - f * C.roll, k, C.digit, -h, h);
      if (f > 0) D.put((d + 1) % SIGN0, s.x, C.dy + (1 - f) * C.roll, k, C.digit, -h, h);
    }
    D.end();
    if (this.icon) {
      const { s, slot, k } = this.icon, u = outQuad(clamp01(this.slots[slot].drop / C.dropS));
      s.visible = u > 0;
      s.x = this.slots[slot].x;
      s.scale.set(k * u);
    }
    this.gears[0].x = -wide / 2 - C.gearX;
    this.gears[1].x = wide / 2 + C.gearX;
    this.gears[0].rotation = (this.turn - wide) / C.gearR;
    this.gears[1].rotation = (wide - this.turn) / C.gearR;
  }
}
