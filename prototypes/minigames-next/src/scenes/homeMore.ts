// Below the fold of the home (old shell/scales.js + home/scales.css): the super prize and the credit towards full access,
// two panels with an icon that plays, the value, a progress bar with a running light, a marker and what is left inside it.
import { Container, Graphics, Sprite } from "pixi.js";
import { homeLook } from "../design/parts/home";
import { palette } from "../design/tokens";
import type { Jackpot } from "../services/api";
import { t as tr } from "../services/i18n";
import { capsule, jelly, panel, Stripes } from "../ui/pixi/frames";
import { pic } from "../ui/pixi/kit";
import { Sticker } from "../ui/pixi/sticker";
import { lerp } from "../fx/curves";
import { glintMark } from "../screens/sheets/parts";

const M = homeLook.more;
const TAU = Math.PI * 2;
const rad = (deg: number): number => (deg * Math.PI) / 180;

const beat = (s: Sprite, t: number, w: number, period: number, deg: number, lo: number, hi: number): void => {
  const u = Math.sin((t / period) * TAU);
  s.rotation = rad(deg * u);
  s.scale.set((w / s.texture.width) * ((lo + hi) / 2 + ((hi - lo) / 2) * u));
};

type Kind = "super" | "full";

class Card extends Container {
  readonly kind: Kind;
  private iw = 0;
  private frame = panel(10, M.layout.cardH, M.layout.border);
  private inner = new Container({ label: "inner" });
  private title: Sticker;
  private value: Sticker;
  private valueStar: Sprite;
  private bar = new Container({ label: "bar" });
  private cap = capsule(10, M.bar.h);
  private fill = jelly(10, M.bar.fill, "green");
  private flow: Stripes;
  private ticks = new Graphics();
  private mark: Sprite;
  private icon = new Container({ label: "icon" });
  // what is saved stands inside the bar, at its right end, with no words (owner 2026-12-18: no caption row under the bar,
  // «минималистичнее», «текстом по типу "ещё" не писать»; the total is in the header, not twice): the number in gold
  // as the header's and its star
  private left = new Container({ label: "saved" });
  private leftNum = new Sticker({ text: "0", role: "numS", anchor: 0 });
  private leftStar = pic("fx_star", M.bar.left.star);
  private p = 0;
  /** where the fill ends when full: just before what is left */
  private track = 0;
  private anim: (t: number) => void = () => {};

  constructor(kind: Kind) {
    super({ label: kind === "super" ? "superPrize" : "fullAccess" });
    this.kind = kind;
    const sup = kind === "super";
    this.title = new Sticker({ text: tr(sup ? "home.superPrize" : "home.fullAccess"), short: tr(sup ? "home.superPrize.short" : "home.fullAccess.short"), role: "head", anchor: 0 });
    this.value = new Sticker({ text: "0", role: "numS", anchor: 1 });
    this.valueStar = pic("fx_star", M.head.starPic);
    this.fill = jelly(10, M.bar.fill, sup ? "gold" : "green");
    this.flow = new Stripes(sup ? "gold" : "green", M.bar.fill);
    this.mark = pic(sup ? "rb_star" : "ui_check", M.bar.mark.w);
    this.left.addChild(this.leftNum, this.leftStar);
    this.bar.addChild(this.cap, this.ticks, this.fill, this.flow, this.mark, this.left);
    this.inner.addChild(this.icon, this.title, this.value, this.valueStar, this.bar);
    this.addChild(this.frame, this.inner);
    this.inner.position.set(M.layout.border, M.layout.border);
    if (sup) this.buildSuper();
    else this.buildLock();
  }

  private spr(name: "st_heap2" | "st_coin" | "rb_star" | "ch_crown" | "lk_shackle" | "lk_body" | "lk_hole", w: number, ax: number, ay: number, x: number, y: number): Sprite {
    const s = pic(name, w, ax, ay);
    s.position.set(x, y);
    this.icon.addChild(s);
    return s;
  }

  private buildSuper(): void {
    const S = M.sup, I = M.head.icon;
    const heap = this.spr("st_heap2", S.heap.w, 0.5, 1, S.heap.x + S.heap.w / 2, I.h);
    const coin = this.spr("st_coin", S.coin.w, 0.5, 0.5, S.coin.x + S.coin.w / 2, S.coin.y + S.coin.w / 2);
    const star = this.spr("rb_star", S.star.w, 0.5, 0.5, S.star.x + S.star.w / 2, S.star.y);
    const crown = this.spr("ch_crown", S.crown.w, 0.5, 0.5, S.crown.x + S.crown.w / 2, S.crown.y);
    // the little star that wanders: the game's one glint (screens/sheets/parts.ts glintMark)
    const gl = glintMark(S.glint.size);
    gl.position.set(S.glint.x + S.glint.size / 2, S.glint.y + S.glint.size / 2);
    this.icon.addChild(gl);
    crown.y = S.crown.y + crown.height / 2;
    star.y = S.star.y + star.height / 2;
    const base = { hx: heap.scale.x, hy: heap.scale.y, cy: coin.y, cw: coin.scale.x, ky: crown.y };
    this.anim = (t) => {
      const k = 0.5 - 0.5 * Math.cos((t / S.heap.period) * TAU);
      heap.scale.set(base.hx * lerp(1, S.heap.sx, k), base.hy * lerp(1, S.heap.sy, k));
      const u = (t % S.coin.period) / S.coin.period;
      const up = u < S.coin.flipAt ? u / S.coin.flipAt : 1;
      const down = u < S.coin.flipAt ? 0 : (u - S.coin.flipAt) / (1 - S.coin.flipAt);
      coin.y = base.cy + (u < S.coin.flipAt ? lerp(0, S.coin.rise, up) : lerp(S.coin.rise, S.coin.fall, down));
      coin.scale.x = base.cw * (u < S.coin.flipAt ? lerp(1, -1, up) : lerp(-1, 1, down));
      coin.alpha = u < S.coin.up ? u / S.coin.up : u < S.coin.flipAt ? 1 : 1 - down;
      beat(star, t, S.star.w, S.star.period, S.star.deg, S.star.lo, S.star.hi);
      const c = 0.5 - 0.5 * Math.cos((t / S.crown.period) * TAU);
      crown.rotation = rad(lerp(S.crown.from, S.crown.to, c));
      crown.y = base.ky + lerp(0, S.crown.lift, c);
      gl.tick(t);
    };
  }

  private buildLock(): void {
    const Lk = M.lock;
    this.spr("lk_shackle", Lk.shackle.w, 0, 0, Lk.shackle.x, Lk.shackle.y);
    this.spr("lk_body", Lk.body.w, 0, 0, Lk.body.x, Lk.body.y);
    const hole = this.spr("lk_hole", Lk.hole.w, 0.5, 0.5, Lk.hole.x + Lk.hole.w / 2, Lk.hole.y);
    hole.y = Lk.hole.y + hole.height / 2;
    const gl = glintMark(Lk.glint.size, Lk.glint.delay);
    gl.position.set(Lk.glint.x + Lk.glint.size / 2, Lk.glint.y + Lk.glint.size / 2);
    // the whole lock rocks about a point near its top; the glint stays out of it
    const parts = [...this.icon.children] as Sprite[];
    const rock = new Container({ label: "rock" });
    this.icon.addChild(rock);
    rock.pivot.set(M.head.icon.w / 2, M.head.icon.h * Lk.rock.pivotY);
    rock.position.copyFrom(rock.pivot);
    for (const s of parts) rock.addChild(s);
    this.icon.addChild(gl);
    const hw = hole.scale.x;
    this.anim = (t) => {
      rock.rotation = rad(Lk.rock.deg * Math.sin((t / Lk.rock.period) * TAU));
      hole.scale.set(hw * (1 + Lk.hole.amp * Math.sin((t / Lk.hole.period) * TAU)));
      gl.tick(t);
    };
  }

  /** `iw` = the card's inner width; sets every position that depends on it */
  fit(w: number): void {
    const B = M.layout.border;
    this.iw = w - 2 * B;
    this.frame.resize(w, M.layout.cardH);
    const H = M.head;
    this.icon.position.set(H.icon.dx, H.icon.dy);
    this.valueStar.position.set(this.iw - H.starPic / 2, H.h / 2);
    this.bar.position.set(0, H.h + H.gap);
    const Bar = M.bar;
    this.cap.resize(this.iw, Bar.h);
    this.layoutWords();
    this.setProgress(this.p);
  }

  rename(text: string, short?: string): void {
    this.title.say(text, short);
  }

  /** the header row and the captions: their places depend on the numbers' widths */
  private layoutWords(): void {
    const H = M.head, x0 = H.icon.dx + H.icon.w + H.gap, room = this.iw - x0 - H.gap - H.valueGap - H.starPic;
    // the name and the number are one size; the name never reaches the number on the other side
    this.value.shrinkTo(null);
    this.title.setFit(room - this.value.textWidth);
    this.value.shrinkTo(this.title.style.size);
    this.title.position.set(x0, H.h / 2);
    this.value.position.set(this.iw - H.starPic - H.valueGap, H.h / 2);
    // what is left: its pieces in a row at the bar's right end; the ticks stand only in the track before it, evenly spaced
    // (space-evenly) between the inset and the words, on whole pixels (no blurred or uneven sticks)
    const Bar = M.bar, L = Bar.left, T = Bar.tick;
    const row: [Container, number, number][] = [[this.leftNum, this.leftNum.textWidth, 0], [this.leftStar, L.star, 0.5]];
    let x = 0;
    for (const [c, w, anchor] of row) {
      c.position.set(x + w * anchor, c === this.leftStar ? L.starDy : 0);
      x += w + L.gap;
    }
    const lw = Math.max(0, x - L.gap), lx = this.iw - L.pad - lw;
    this.left.position.set(Math.round(lx), Bar.h / 2);
    this.track = lx - L.fillGap;
    const n = T.counts[this.kind], span = lx - L.pad - T.inset, gap = (span - n * T.w) / (n + 1);
    this.ticks.clear();
    for (let k = 0; k < n; k++) this.ticks.rect(Math.round(T.inset + gap * (k + 1) + T.w * k), Math.round(Bar.h / 2 - T.h / 2), T.w, T.h).fill({ color: palette[T.color], alpha: T.alpha });
  }

  private setProgress(p: number): void {
    this.p = p;
    const Bar = M.bar, c = Bar.h / 2;
    // the fill runs up to the words, never under them (gold on gold could not be read)
    const w = Math.max(Bar.minFill, (this.track - Bar.fillInset) * p);
    this.fill.resize(w, Bar.fill);
    this.fill.position.set(Bar.fillInset, c - Bar.fill / 2);
    this.flow.fit(Bar.fillInset, c - Bar.fill / 2, w, Bar.fill);
    const head = Bar.fillInset + w - Bar.fill / 2;
    this.mark.position.set(head, c);
  }

  /** the numbers: `have` towards `total` (the card's own when none is given) */
  show(have: number, total?: number): void {
    const T = total ?? (this.kind === "super" ? M.totals.super : M.totals.full);
    const a = Math.min(T, have);
    this.value.text = String(T);
    this.leftNum.text = String(a);
    this.layoutWords();
    this.setProgress(a / T);
  }

  update(t: number): void {
    this.anim(t);
    this.flow.tick(t);
    const mk = M.bar.mark;
    beat(this.mark, t, mk.w, mk.period, mk.deg, mk.lo, mk.hi);
    this.valueStar.rotation = Math.sin((t / M.head.starS) * TAU) * rad(M.head.starDeg);
  }
}

/** The section: two cards under the first screen, laid out in a column. */
export class MoreCards extends Container {
  readonly cards = [new Card("super"), new Card("full")];
  constructor() {
    super({ label: "more" });
    this.addChild(...this.cards);
  }
  /** both cards count the player's stars (the demo's too); with a jackpot on, the first is the jackpot: its pool, and
   *  the bar towards the sum it is won from */
  setStars(stars: number, pot: Jackpot | null = null): void {
    this.cards[0].rename(pot ? tr("home.jackpot") : tr("home.superPrize"), pot ? undefined : tr("home.superPrize.short"));
    if (pot) this.cards[0].show(pot.pool, Math.max(pot.pool, pot.min));
    else this.cards[0].show(stars);
    this.cards[1].show(stars);
  }
  /** places the cards in a column `w` wide; the height of the whole section (top gap to bottom padding) */
  layout(w: number): number {
    this.cards.forEach((c, i) => {
      c.fit(w);
      c.y = M.layout.top + i * (M.layout.cardH + M.layout.gap);
    });
    return M.layout.top + this.cards.length * M.layout.cardH + (this.cards.length - 1) * M.layout.gap + M.layout.bottom;
  }
  update(t: number, top: number, bottom: number): void {
    for (const c of this.cards) {
      const y = this.y + c.y;
      c.visible = y + M.layout.cardH > top - M.scroll.pause && y < bottom + M.scroll.pause;
      if (c.visible) c.update(t);
    }
  }
}
