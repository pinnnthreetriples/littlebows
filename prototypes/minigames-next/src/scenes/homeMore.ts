// Below the fold of the home (old shell/scales.js + home/scales.css): the super prize and the credit towards full access,
// two panels with an icon that plays, the value, a progress bar with a running light and a marker, a footer line.
import { Container, Graphics, Sprite, Texture, TilingSprite, CanvasSource } from "pixi.js";
import { homeLook } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { palette, rgba } from "../design/tokens";
import { t as tr } from "../services/i18n";
import { capsule, jelly, panel } from "../ui/pixi/frames";
import { label, pic, type Label } from "../ui/pixi/kit";
import { Sticker } from "../ui/pixi/sticker";
import { lerp } from "../fx/curves";

const M = homeLook.more;
const TAU = Math.PI * 2;
const rad = (deg: number): number => (deg * Math.PI) / 180;
const tone = (size: number) => ({ size, sw: Math.max(M.tone.swMin, size * M.tone.swK + M.tone.swAdd), depth: Math.max(M.tone.depthMin, Math.round(size * M.tone.depthK)) });

/** the bar's moving stripes: one tile, tilted like the old repeating gradient (110deg) */
let stripeTex: Texture | null = null;
function stripes(): Texture {
  if (stripeTex) return stripeTex;
  const S = M.bar.stripes;
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(S.period);
  cv.height = S.h;
  const c = cv.getContext("2d")!;
  for (const i of S.repeats) {
    const x0 = i * S.len * S.dirX, y0 = i * S.len * S.dirY;
    const g = c.createLinearGradient(x0, y0, x0 + S.len * S.dirX, y0 + S.len * S.dirY);
    for (const [at, a] of S.stops) g.addColorStop(at, rgba("white", a * S.alpha));
    c.fillStyle = g;
    c.fillRect(0, 0, cv.width, cv.height);
  }
  stripeTex = new Texture({ source: new CanvasSource({ resource: cv }) });
  return stripeTex;
}

/** the little star that wanders: scale, turn and alpha along the glint's keys (old `star-glint`) */
function glintAt(s: Sprite, t: number, delay = 0): void {
  const G = M.glint;
  const u = (((t + delay) % G.period) + G.period) % G.period / G.period;
  for (let i = 1; i < G.keys.length; i++) {
    const [a, sa, ra, aa] = G.keys[i - 1], [b, sb, rb, ab] = G.keys[i];
    if (u >= a && u <= b) {
      const k = (u - a) / (b - a);
      const sc = lerp(sa, sb, k);
      s.scale.set((M.sup.glint.size / s.texture.width) * sc);
      s.rotation = rad(lerp(ra, rb, k));
      s.alpha = lerp(aa, ab, k);
      return;
    }
  }
}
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
  private clip = new Graphics();
  private flow: TilingSprite;
  private ticks = new Graphics();
  private mark: Sprite;
  private icon = new Container({ label: "icon" });
  private glints: Sprite[] = [];
  private footL = new Container();
  private footR = new Container();
  private savedLabel!: Label;
  private savedAfter!: Label;
  private leftAfter!: Label;
  private savedNum!: Sticker;
  private leftLabel!: Label;
  private leftNum!: Sticker;
  private footA!: Label;
  private footB!: Label;
  private p = 0;
  private anim: (t: number) => void = () => {};

  constructor(kind: Kind) {
    super({ label: kind === "super" ? "superPrize" : "fullAccess" });
    this.kind = kind;
    const sup = kind === "super";
    this.title = new Sticker({ text: tr(sup ? "home.superPrize" : "home.fullAccess"), style: "gold", tone: tone(sup ? M.sizes.superTitle : M.sizes.fullTitle), anchor: 0 });
    this.value = new Sticker({ text: "0", style: "gold", tone: tone(M.sizes.value), anchor: 1 });
    this.valueStar = pic("fx_star", M.head.starPic);
    this.fill = jelly(10, M.bar.fill, sup ? "gold" : "green");
    this.flow = new TilingSprite({ texture: stripes() });
    this.mark = pic(sup ? "rb_star" : "ui_check", M.bar.mark.w);
    this.bar.addChild(this.cap, this.fill, this.flow, this.ticks, this.mark);
    this.flow.mask = this.clip;
    this.bar.addChild(this.clip);
    this.inner.addChild(this.icon, this.title, this.value, this.valueStar, this.bar, this.footL, this.footR);
    this.addChild(this.frame, this.inner);
    this.inner.position.set(M.layout.border, M.layout.border);
    if (sup) this.buildSuper();
    else this.buildLock();
    if (sup) {
      this.footA = label("", "small", M.foot.color, { family: M.foot.family, size: M.foot.size, upper: true, track: M.foot.track, shadow: M.foot.shadow });
      this.footB = label("", "small", M.foot.color, { family: M.foot.family, size: M.foot.size, upper: true, track: M.foot.track, shadow: M.foot.shadow, align: "right" });
      this.footL.addChild(this.footA);
      this.footR.addChild(this.footB);
    } else {
      // the sentence around the number: "накоплено §" → the word before and after the baked number
      const mk = (key: "home.savedOnly" | "home.left") => {
        const [before, after] = tr(key, { n: M.foot.mark }).split(M.foot.mark);
        const lab = (text: string) => label(text.trim(), "small", M.foot.color, { family: M.foot.family, size: M.foot.size, upper: true, track: M.foot.track, shadow: M.foot.shadow });
        return [lab(before), lab(after)] as const;
      };
      [this.savedLabel, this.savedAfter] = mk("home.savedOnly");
      [this.leftLabel, this.leftAfter] = mk("home.left");
      this.savedNum = new Sticker({ text: "0", style: "btnGreen", tone: tone(M.sizes.saved), anchor: 0 });
      this.leftNum = new Sticker({ text: "0", style: "gold", tone: tone(M.sizes.left), anchor: 0 });
      this.footL.addChild(this.savedLabel, this.savedNum, this.savedAfter);
      this.footR.addChild(this.leftLabel, this.leftNum, this.leftAfter);
    }
  }

  private spr(name: "st_heap2" | "st_coin" | "rb_star" | "ch_crown" | "lk_shackle" | "lk_body" | "lk_hole" | "fx_glint", w: number, ax: number, ay: number, x: number, y: number): Sprite {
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
    const crown = this.spr("ch_crown", S.crown.w, 0.5, 0.5, S.crown.x + S.crown.w / 2, S.crown.y + 0);
    const gl = this.spr("fx_glint", S.glint.size, 0.5, 0.5, S.glint.x + S.glint.size / 2, S.glint.y + S.glint.size / 2);
    this.glints.push(gl);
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
      glintAt(gl, t);
    };
  }

  private buildLock(): void {
    const Lk = M.lock;
    this.spr("lk_shackle", Lk.shackle.w, 0, 0, Lk.shackle.x, Lk.shackle.y);
    this.spr("lk_body", Lk.body.w, 0, 0, Lk.body.x, Lk.body.y);
    const hole = this.spr("lk_hole", Lk.hole.w, 0.5, 0.5, Lk.hole.x + Lk.hole.w / 2, Lk.hole.y + 0);
    hole.y = Lk.hole.y + hole.height / 2;
    const gl = this.spr("fx_glint", Lk.glint.size, 0.5, 0.5, Lk.glint.x + Lk.glint.size / 2, Lk.glint.y + Lk.glint.size / 2);
    this.glints.push(gl);
    // the whole lock rocks about a point near its top; the glint stays out of it
    const parts = this.icon.children.filter((c) => c !== gl) as Sprite[];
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
      glintAt(gl, t, Lk.glint.delay);
    };
  }

  /** `iw` = the card's inner width; sets every position that depends on it */
  fit(w: number): void {
    const B = M.layout.border;
    this.iw = w - 2 * B;
    this.frame.resize(w, M.layout.cardH);
    const H = M.head;
    this.icon.position.set(H.icon.dx, H.icon.dy);
    // a baked text has a pad around its letters: the letters start at x, so the sprite starts a pad before it
    this.title.position.set(H.icon.dx + H.icon.w + H.gap - this.pad(this.title), H.h / 2);
    this.valueStar.position.set(this.iw - H.starPic / 2, H.h / 2);
    this.value.position.set(this.iw - H.starPic - H.valueGap + this.pad(this.value), H.h / 2);
    this.bar.position.set(0, H.h + H.gap);
    const Bar = M.bar;
    this.cap.resize(this.iw, Bar.h);
    this.footL.position.set(0, H.h + H.gap + Bar.h + H.gap + M.foot.h / 2);
    this.footR.position.set(this.iw, this.footL.y);
    // ticks: evenly spaced (space-evenly) between the inset on both sides
    const n = Bar.tick.counts[this.kind], span = this.iw - 2 * Bar.tick.inset, gap = (span - n * Bar.tick.w) / (n + 1);
    this.ticks.clear();
    for (let k = 0; k < n; k++) this.ticks.rect(Bar.tick.inset + gap * (k + 1) + Bar.tick.w * k, Bar.h / 2 - Bar.tick.h / 2, Bar.tick.w, Bar.tick.h).fill({ color: palette[Bar.tick.color], alpha: Bar.tick.alpha });
    this.setProgress(this.p);
    this.layoutFoot();
  }

  private pad(s: Sticker): number {
    return Math.ceil(s.style.sw + s.style.depth + uiLook.sticker.padExtra);
  }

  private layoutFoot(): void {
    if (this.kind === "super") {
      this.footB.x = 0;
      return;
    }
    const g = M.foot.gap;
    const ps = this.pad(this.savedNum), pl = this.pad(this.leftNum);
    this.savedNum.x = this.savedLabel.textWidth + (this.savedLabel.text ? g : 0) - ps;
    this.savedAfter.x = this.savedNum.x + ps + this.savedNum.textWidth + g;
    // the right end is fixed: whatever follows the number ends at the edge
    const tail = this.leftAfter.text ? this.leftAfter.textWidth + g : 0;
    this.leftAfter.x = -this.leftAfter.textWidth;
    this.leftNum.x = -tail - this.leftNum.textWidth - pl;
    this.leftLabel.x = this.leftNum.x + pl - (this.leftLabel.text ? g + this.leftLabel.textWidth : 0);
  }

  private setProgress(p: number): void {
    this.p = p;
    const Bar = M.bar, c = Bar.h / 2;
    const w = Math.max(Bar.minFill, (this.iw - Bar.fillExtra) * p);
    this.fill.resize(w, Bar.fill);
    this.fill.position.set(Bar.fillInset, c - Bar.fill / 2);
    const S = Bar.stripes;
    this.flow.width = Math.max(1, w - 2 * S.inset);
    this.flow.height = Bar.fill - 2 * S.inset;
    this.flow.position.set(Bar.fillInset + S.inset, c - Bar.fill / 2 + S.inset);
    this.clip.clear().roundRect(this.flow.x, this.flow.y, this.flow.width, this.flow.height, S.r).fill(palette.white);
    this.mark.position.set(Bar.fillInset + (this.iw - Bar.fillExtra) * p, c);
  }

  /** the numbers: `have` towards `total` */
  show(have: number): void {
    const T = this.kind === "super" ? M.totals.super : M.totals.full;
    const a = Math.min(T, have);
    this.setProgress(a / T);
    if (this.kind === "super") {
      this.value.text = `${a}/${T}`;
      this.footA.text = tr("home.saved", { a, b: T });
      this.footB.text = a < T ? tr("home.toDraw", { n: T - a }) : tr("home.starsDone");
    } else {
      this.value.text = String(T);
      this.savedNum.text = String(a);
      this.leftNum.text = String(T - a);
    }
    this.layoutFoot();
  }

  update(t: number): void {
    this.anim(t);
    this.flow.tilePosition.x = (t / M.bar.stripes.flowS) * M.bar.stripes.period;
    const mk = M.bar.mark;
    beat(this.mark, t, mk.w, mk.period, mk.deg, mk.lo, mk.hi);
    this.valueStar.rotation = Math.sin((t / M.head.starS) * TAU) * rad(10);
  }
}

/** The section: two cards under the first screen, laid out in a column. */
export class MoreCards extends Container {
  readonly cards = [new Card("super"), new Card("full")];
  /** the soft red-to-violet ground behind the cards */
  readonly ground = new Sprite();
  constructor() {
    super({ label: "more" });
    this.addChild(this.ground, ...this.cards);
  }
  /** demo: the drawn numbers; otherwise the player's stars */
  setStars(stars: number | null): void {
    this.cards[0].show(stars ?? M.totals.demoSuper);
    this.cards[1].show(stars ?? M.totals.demoFull);
  }
  /** the ground: a violet glow at the top fading into deeper violet, transparent at its very top edge (old `.more::before`) */
  layoutGround(W: number, x: number, sectionH: number): void {
    const G = M.layout;
    const h = G.bgUp + sectionH;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(W * G.bgRes);
    cv.height = Math.ceil(h * G.bgRes);
    const c = cv.getContext("2d")!;
    c.scale(cv.width / W, cv.height / h);
    const lin = c.createLinearGradient(0, 0, 0, h);
    lin.addColorStop(0, rgba("violet9", 1));
    lin.addColorStop(0.5, rgba("violet10", 1));
    lin.addColorStop(1, rgba("violet13", 1));
    c.fillStyle = lin;
    c.fillRect(0, 0, W, h);
    c.save();
    c.translate(W / 2, 0);
    c.scale(W * G.bgRadialW, G.bgRadialH);
    const rad = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    rad.addColorStop(0, rgba("violet5", 1));
    rad.addColorStop(1, rgba("violet5", 0));
    c.fillStyle = rad;
    c.fillRect(-1, 0, 2, 1);
    c.restore();
    c.globalCompositeOperation = "destination-in";
    const mask = c.createLinearGradient(0, 0, 0, h);
    mask.addColorStop(0, rgba("black", 0));
    mask.addColorStop(G.bgMask / h, rgba("black", 1));
    mask.addColorStop(1, rgba("black", 1));
    c.fillStyle = mask;
    c.fillRect(0, 0, W, h);
    if (this.ground.texture !== Texture.EMPTY) this.ground.texture.destroy(true);
    this.ground.texture = new Texture({ source: new CanvasSource({ resource: cv }) });
    this.ground.scale.set(W / cv.width, h / cv.height);
    this.ground.position.set(-x, -G.bgUp);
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
