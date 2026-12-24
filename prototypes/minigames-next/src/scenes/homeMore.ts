// Below the fold of the home (old shell/scales.js + home/scales.css): the super prize and the credit towards full access,
// two panels with an icon that plays, the value, a progress bar with a running light, a marker and what is left inside it.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { homeLook } from "../design/parts/home";
import { ease, legible, palette } from "../design/tokens";
import type { GiftKind, ServerGift } from "../services/api";
import { giftOf, giftsSpent } from "../services/game";
import { num, t as tr } from "../services/i18n";
import { capsule, jelly, panel, Stripes } from "../ui/pixi/frames";
import { pic, pressable } from "../ui/pixi/kit";
import { sameSize, Sticker } from "../ui/pixi/sticker";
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

export type PrizeKind = GiftKind;

class Card extends Container {
  readonly kind: PrizeKind;
  /** the owner has set its gift up */
  there = false;
  private iw = 0;
  /** everything of the card, round its middle: a press shrinks it there, while the card itself keeps its place in the column */
  private body = new Container({ label: "body" });
  private frame = panel(10, M.layout.cardH, M.layout.border);
  private inner = new Container({ label: "inner" });
  private title: Sticker;
  private value: Sticker;
  private valueStar: Sprite;
  private bar = new Container({ label: "bar" });
  private cap = capsule(10, M.bar.h);
  private fill = jelly(10, M.bar.fill, "green");
  private flow: Stripes;
  /** light over the fill when the goal is near, and the green of a button under the word of the full bar (gold letters on the
   *  gold fill could not be read) */
  private shine: ReturnType<typeof jelly>;
  private green = jelly(10, M.bar.fill, "green");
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
  /** where the fill ends while the stars are being saved: just before their number */
  private track = 0;
  /** `done`: the goal is reached, 0..1: the number goes and the fill runs on to the capsule's very end (owner 2026-12-22);
   *  `grow`: the fill's way from the width it had (`from`) to its new one */
  private run = { done: 0, grow: 1 };
  private from = 0;
  private shownW = 0;
  private tl: gsap.core.Timeline | null = null;
  /** the stars it showed last; null: none yet (the first ones stand at once, nothing plays) */
  private had: number | null = null;
  private gift: ServerGift | null = null;
  private next: { gift: ServerGift; have: number } | null = null;
  /** the word in the full bar, «+25» in the goal's place, the check of a gift taken */
  private word = new Sticker({ text: "", role: "btnS" });
  private plus = new Sticker({ text: "", role: "numS" });
  private got = pic("ui_check", M.head.got);
  private anim: (t: number) => void = () => {};

  constructor(kind: PrizeKind, onTap?: (kind: PrizeKind) => void) {
    super({ label: kind === "super" ? "superPrize" : "fullAccess" });
    this.kind = kind;
    const sup = kind === "super";
    this.title = new Sticker({ text: tr(sup ? "home.superPrize" : "home.fullAccess"), short: tr(sup ? "home.superPrize.short" : "home.fullAccess.short"), role: "head", anchor: 0 });
    this.value = new Sticker({ text: "0", role: "numS", anchor: 1 });
    this.valueStar = pic("fx_star", M.head.starPic);
    this.fill = jelly(10, M.bar.fill, sup ? "gold" : "green");
    this.shine = jelly(10, M.bar.fill, sup ? "gold" : "green");
    this.shine.blendMode = "add";
    this.flow = new Stripes(sup ? "gold" : "green", M.bar.fill);
    this.mark = pic(sup ? "rb_star" : "ui_check", M.bar.mark.w);
    this.left.addChild(this.leftNum, this.leftStar);
    this.bar.addChild(this.cap, this.ticks, this.fill, this.green, this.shine, this.flow, this.mark, this.left, this.word);
    this.plus.alpha = 0;
    this.inner.addChild(this.icon, this.title, this.value, this.valueStar, this.got, this.bar, this.plus);
    this.body.addChild(this.frame, this.inner);
    this.addChild(this.body);
    if (onTap) pressable(this.body, () => onTap(kind), { scale: M.press });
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

  /** the name's letters may shrink to this share of their size before its short wording comes (1: they stay as they are) */
  private least: number = legible.squeeze;
  /** the name and the number: one size */
  get words(): Sticker[] {
    return [this.title, this.value];
  }

  /** `iw` = the card's inner width; sets every position that depends on it */
  fit(w: number, least: number): void {
    const B = M.layout.border;
    this.least = least;
    this.iw = w - 2 * B;
    this.frame.resize(w, M.layout.cardH);
    this.body.pivot.set(w / 2, M.layout.cardH / 2);
    this.body.position.copyFrom(this.body.pivot);
    const H = M.head;
    this.icon.position.set(H.icon.dx, H.icon.dy);
    this.valueStar.position.set(this.iw - H.starPic / 2, H.h / 2);
    this.got.position.set(this.iw - H.got / 2, H.h / 2);
    this.bar.position.set(0, H.h + H.gap);
    const Bar = M.bar;
    this.cap.resize(this.iw, Bar.h);
    this.layoutWords();
    this.setProgress(this.p);
  }

  /** the header row and the captions: their places depend on the numbers' widths */
  private layoutWords(): void {
    const H = M.head, x0 = H.icon.dx + H.icon.w + H.gap, room = this.iw - x0 - H.gap - H.valueGap - H.starPic;
    // the name and the number are one size; the name never reaches the number on the other side
    for (const s of this.words) s.shrinkTo(null);
    this.title.setFit(this.gift?.state === "taken" ? room : room - this.value.textWidth, this.least);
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
    this.word.position.set(this.iw / 2 + Bar.word.dx, Bar.h / 2);
    this.track = lx - L.fillGap;
    const n = T.counts[this.kind], span = lx - L.pad - T.inset, gap = (span - n * T.w) / (n + 1);
    this.ticks.clear();
    for (let k = 0; k < n; k++) this.ticks.rect(Math.round(T.inset + gap * (k + 1) + T.w * k), Math.round(Bar.h / 2 - T.h / 2), T.w, T.h).fill({ color: palette[T.color], alpha: T.alpha });
  }

  /** the fill and everything on it, for the share spent, the run of its growth and of the last star */
  private setProgress(p: number): void {
    this.p = p;
    const Bar = M.bar, c = Bar.h / 2;
    // the fill runs up to the number, never under it (gold on gold could not be read); with the goal reached the number is
    // gone and the fill takes the whole capsule, as far from its right end as from its left
    const k = this.run.done, end = lerp(this.track, this.iw - Bar.fillInset, k);
    const w = lerp(this.from, Math.max(Bar.minFill, (end - Bar.fillInset) * p), this.run.grow);
    this.shownW = w;
    const seen = Math.max(0, 1 - k / Bar.done.gone);
    this.left.alpha = seen;
    this.left.visible = this.ticks.visible = seen > 0;
    this.word.alpha = Math.max(0, (k - Bar.word.from) / (1 - Bar.word.from));
    this.word.visible = this.word.alpha > 0;
    this.fill.resize(w, Bar.fill);
    this.green.alpha = Math.min(1, k / Bar.word.from);
    this.green.visible = this.kind === "super" && this.green.alpha > 0;
    if (this.green.visible) this.green.resize(w, Bar.fill);
    if (p >= Bar.near.from) this.shine.resize(w, Bar.fill);
    this.fill.y = this.green.y = this.shine.y = c - Bar.fill / 2;
    this.fill.x = this.green.x = this.shine.x = Bar.fillInset;
    this.flow.fit(Bar.fillInset, c - Bar.fill / 2, w, Bar.fill);
    this.mark.position.set(Bar.fillInset + w - Bar.fill / 2, c);
  }

  /** The gift as it is now and the stars spent. Stars spent since the card was last seen wait until it is in view (`arrive`). */
  show(gift: ServerGift, spent: number): void {
    const a = Math.min(gift.goal, spent), first = this.had === null;
    // nothing new (every wallet change comes here): what is running into the bar goes on
    if (a === this.had && gift.state === this.gift?.state && gift.goal === this.gift.goal) return void (this.next = null);
    this.next = { gift, have: a };
    if (first || gift.state === "taken" || a <= (this.had ?? 0) || gift.goal !== this.gift?.goal) this.stand();
  }
  /** what came stands at once */
  private stand(): void {
    if (!this.next) return;
    this.stopRun();
    this.take();
    this.run.grow = 1;
    this.run.done = this.gift?.state === "save" ? 0 : 1;
    this.setProgress(this.p);
  }
  /** `next` becomes what the card shows: its words */
  private take(): number {
    const { gift, have } = this.next!, was = this.had ?? have;
    this.next = null;
    this.gift = gift;
    this.had = have;
    const taken = gift.state === "taken";
    // an archive bought in the bot is the player's whatever the stars spent
    this.p = taken ? 1 : have / gift.goal;
    this.value.text = num(gift.goal);
    this.value.visible = this.valueStar.visible = !taken;
    this.got.visible = taken;
    this.mark.visible = !taken;
    if (gift.state !== "save") this.word.text = tr(taken ? "home.giftTaken" : "home.giftTake");
    // the number that is about to go stays as it was
    if (gift.state === "save") this.leftNum.text = num(have);
    this.layoutWords();
    return have - was;
  }
  /** The card is in view: the stars spent meanwhile run into the bar, «+25» stands in the header a moment; at the goal the fill goes on to
   *  the capsule's end and the word «ЗАБРАТЬ» comes. False: nothing has come. */
  arrive(): boolean {
    if (!this.next) return false;
    const G = M.bar.grow, D = M.bar.done, P = M.bar.plus, v = this.run;
    this.stopRun();
    this.from = this.shownW;
    v.grow = 0;
    v.done = 0;
    const plus = this.take(), step = (): void => this.setProgress(this.p);
    step();
    this.tl = gsap.timeline();
    this.tl.to(v, { grow: 1, duration: G.duration, ease: ease.outStrong, onUpdate: step }, G.at);
    if (this.gift?.state === "ready") this.tl.to(v, { done: 1, duration: D.duration, ease: ease.outStrong, onUpdate: step }, `>${D.at}`);
    this.plus.text = `+${num(plus)}`;
    // the goal gives its place in the header to what came, and takes it back
    this.plus.position.set(this.value.x - this.plus.textWidth / 2, this.value.y);
    this.tl.to(this.value, { alpha: 0, duration: P.fade }, G.at);
    this.tl.to(this.plus, { alpha: 1, duration: P.fade }, G.at);
    this.tl.fromTo(this.plus.scale, { x: P.from, y: P.from }, { ...M.rest, duration: P.pop, ease: ease.pop }, G.at);
    this.tl.to(this.plus, { alpha: 0, duration: P.fade }, G.at + P.stay);
    this.tl.to(this.value, { alpha: 1, duration: P.fade }, G.at + P.stay);
    return true;
  }
  private stopRun(): void {
    this.tl?.kill();
    this.tl = null;
    this.plus.alpha = 0;
    this.value.alpha = 1;
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.tl?.kill();
    super.destroy(options);
  }

  update(t: number): void {
    this.anim(t);
    this.flow.tick(t);
    const mk = M.bar.mark, N = M.bar.near, W = M.bar.word;
    beat(this.mark, t, mk.w, mk.period, mk.deg, mk.lo, mk.hi);
    this.valueStar.rotation = Math.sin((t / M.head.starS) * TAU) * rad(M.head.starDeg);
    const near = this.gift?.state === "save" && this.p >= N.from;
    this.shine.visible = near;
    if (near) this.shine.alpha = N.light * (0.5 + 0.5 * Math.sin((t / N.period) * TAU));
    // the gift waits: its word breathes; a gift taken stands still
    this.word.scale.set(this.gift?.state === "ready" ? lerp(W.lo, W.hi, 0.5 + 0.5 * Math.sin((t / W.period) * TAU)) : 1);
  }
}

/** The section: two cards under the first screen, laid out in a column. */
export class MoreCards extends Container {
  readonly cards: Card[];
  /** `onTap`: a card is tapped (its window opens); without it the cards only show */
  constructor(onTap?: (kind: PrizeKind) => void) {
    super({ label: "more" });
    this.cards = [new Card("super", onTap), new Card("full", onTap)];
    this.addChild(...this.cards);
  }
  /** Both cards show their gift; one the owner has not set up is not there. True: other cards stand here now than before
   *  (the page is to be laid out again). */
  sync(): boolean {
    let changed = false;
    const spent = giftsSpent();
    for (const c of this.cards) {
      const gift = giftOf(c.kind), there = gift !== null;
      changed ||= c.there !== there;
      c.there = there;
      if (gift) c.show(gift, spent);
      else c.visible = false;
    }
    this.even();
    return changed;
  }
  private alike = false;
  /** the names and the numbers of both cards one size, the tightest one's */
  private even(): void {
    if (this.alike) sameSize(this.cards.filter((c) => c.there).flatMap((c) => c.words));
  }
  /** how many of them are there */
  get count(): number {
    return this.cards.filter((c) => c.there).length;
  }
  /** Places the cards in `w`, one under another or `cols` side by side (`mirror`: the first one on the right); the height of the whole
   *  section (top gap to bottom padding). `alike`: the words of both are one size, and a name is said shorter before its letters get
   *  smaller. */
  layout(w: number, cols: 1 | 2 = 1, mirror = false, alike = false): number {
    this.alike = alike;
    const { top, gap, cardH, bottom } = M.layout, there = this.cards.filter((c) => c.there);
    if (!there.length) return bottom;
    const n = Math.min(cols, there.length), cw = (w - (n - 1) * gap) / n;
    there.forEach((c, i) => {
      c.fit(cw, alike ? 1 : legible.squeeze);
      c.position.set((mirror ? n - 1 - (i % n) : i % n) * (cw + gap), top + Math.floor(i / n) * (cardH + gap));
    });
    this.even();
    return top + Math.ceil(there.length / n) * (cardH + gap) - gap + bottom;
  }
  update(t: number, top: number, bottom: number): void {
    for (const c of this.cards) {
      if (!c.there) continue;
      const y = this.y + c.y;
      c.visible = y + M.layout.cardH > top - M.scroll.pause && y < bottom + M.scroll.pause;
      if (!c.visible) continue;
      if (y >= top && y + M.layout.cardH <= bottom && c.arrive()) this.even();
      c.update(t);
    }
  }
}
