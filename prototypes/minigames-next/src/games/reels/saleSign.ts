// The sign of the discount (sale.ts): a marquee on two ropes, «СКИДКА» and the percent on its dark glass, the capsule «ТОЛЬКО СЕЙЧАС» on two hooks under it.
// It falls and its ropes catch it: it gives, swings and comes to rest; the tassels, the ruby in the crest and the capsule follow it late, each by a
// weight of its own. A blow (the percent that slams in, the hook, a purchase) goes through all of it. Everything is made ahead: a frame writes places.
import { Container, type Sprite } from "pixi.js";
import { accent } from "../../core/sound";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { marqueeLook as M } from "../../design/parts/reelsMarquee";
import { prizeLook } from "../../design/parts/reelsPrize";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { mixTint, springStep } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import { Bulbs } from "./bulbs";
import { Lettering } from "./lettering";
import { part, spr } from "./parts";

const C = M.cap, H = M.hang, MID = reelsLook.stage.w / 2, DIGITS = 2;
/** what the capsule says */
export type Said = "only" | "bought" | "all";
interface Weight { readonly w: number; readonly damp: number; readonly swing: number; readonly fall: number; readonly most: number; readonly idle: number; readonly hz: number }

/** something that hangs on the sign: how far it is out, rad */
class Late {
  a = 0;
  private v = 0;
  constructor(private readonly L: Weight, private readonly side: number) {}
  /** the sign's turn and its bob have changed so quickly */
  pull(turn: number, bob: number): void {
    this.v -= turn * this.L.swing * this.L.w * 0.5 + bob * this.L.fall * this.side; // not-look: half of its own speed
  }
  step(dt: number, t: number): number {
    const { L } = this;
    this.v += (-this.a * L.w * L.w - this.v * L.damp) * dt;
    this.a = Math.max(-L.most, Math.min(L.most, this.a + this.v * dt));
    return this.a + L.idle * Math.sin(t * L.hz + this.side * 2); // not-look: each side in its own time
  }
  still(): void {
    this.a = this.v = 0;
  }
}

export class SaleSign {
  readonly body = new Container({ label: "sign" });
  readonly lights = new Container({ label: "signLights" });
  private lamps!: Bulbs;
  private readonly title = new Lettering(words.sale.length);
  private readonly sum = new Container({ label: "percent" });
  private readonly digits: Sprite[] = [];
  /** the word and the percent; the word of a purchase and its stars */
  private readonly offer = new Container({ label: "offer" });
  private readonly sold = new Container({ label: "sold" });
  private readonly soldWord = new Lettering(words.boughtSign.length);
  private readonly row: Sprite[] = [];
  private readonly stars: Sprite[] = [];
  private readonly scrolls: Sprite[] = [];
  private readonly tassels: Sprite[] = [];
  private gem!: Sprite;
  private readonly cap = new Container({ label: "capsule" });
  private readonly lines = {} as Record<Said, Lettering>;
  private said: Said = "only";
  private readonly late = { tassel: [new Late(M.late.tassel, -1), new Late(M.late.tassel, 1)], gem: new Late(M.late.gem, 1), cap: new Late(M.late.cap, 1) };
  /** the ropes give and swing: units, rad, and how fast */
  private readonly bob = { y: 0, v: 0 };
  private readonly turn = { a: 0, v: 0 };
  /** 1: it hangs out of sight over the screen, 0: in its place */
  up = 1;
  /** how far the capsule hangs off its second hook, rad */
  open = 0;
  private k = 1;
  private y0 = 0;
  private lift = 0;
  private sumK = 1;
  private charred = 0;
  private t = 0;
  private glint = 0;
  constructor(private readonly acts: Acts, private readonly sparks: Emitter) {
    this.body.pivot.y = this.lights.pivot.y = -M.over;
  }
  get bulbs(): readonly Sprite[] {
    return this.lamps.glows;
  }
  /** a small piece a step */
  steps(): (() => void)[] {
    return [() => this.marquee(), () => this.wording(), () => this.capsule()];
  }
  private marquee(): void {
    const { body } = this, { rope: R, scroll: S, tassel: T, star, crest } = M;
    for (const d of [-1, 1]) {
      const r = spr("rl_sc_rope", d * R.x, R.foot);
      r.anchor.y = 1; // not-look: it hangs by its foot
      body.addChild(r);
    }
    for (const d of [-1, 1]) {
      const s = spr("rl_sc_tassel", d * T.x, T.y, T.k);
      s.anchor.y = 0;
      this.tassels.push(s);
    }
    body.addChild(...this.tassels, spr("rl_sc_sign", 0, M.frame.y));
    for (const d of [-1, 1]) {
      const s = spr("rl_dk_scroll", d * S.x, S.y, S.k), a = spr("rl_sc_star", d * star.x, star.y, star.k);
      s.anchor.set(S.ax, S.ay);
      s.scale.x *= -d;
      this.scrolls.push(s);
      this.stars.push(a);
    }
    body.addChild(...this.scrolls, ...this.stars);
    this.lamps = new Bulbs(M.lamps, body, this.lights, prizeLook.stage.bulbs);
    this.gem = spr("rl_sc_gem", 0, crest.y + crest.gem.y);
    body.addChild(spr("rl_sc_crest", 0, crest.y), this.gem);
  }
  private wording(): void {
    const { title, offer, sold, soldWord, sum } = this, S = M.sold, T = M.title;
    title.text(words.sale);
    title.scale.set(Math.min(T.k, T.room / title.wide));
    title.y = T.y;
    for (let i = 0; i <= DIGITS; i++) {
      const s = spr("rl_tag_pct");
      this.digits.push(s);
      sum.addChild(s);
    }
    sum.y = M.sum.y;
    offer.addChild(title, sum);
    soldWord.text(words.boughtSign);
    soldWord.scale.set(Math.min(S.k, S.room / soldWord.wide));
    soldWord.y = S.y;
    S.stars.k.forEach((k, i) => this.row.push(spr("rl_sc_star", (i - 1) * S.stars.dx, S.stars.y, k)));
    sold.addChild(...this.row, soldWord);
    this.body.addChild(offer, sold);
  }
  private capsule(): void {
    this.cap.addChild(spr("rl_sc_cap", 0, C.dy));
    for (const [name, s] of [["only", words.only], ["bought", words.bought], ["all", words.boughtAll]] as const) {
      const line = (this.lines[name] = new Lettering(s.length));
      line.text(s.toUpperCase());
      line.scale.set(Math.min(C.k, C.room / line.wide));
      this.cap.addChild(line);
    }
    this.body.addChild(this.cap);
    this.tell("only");
  }

  // ---- its place ----
  /** `y`: its own top on the stage; `k`: how big; `lift`: how far up it is out of sight */
  place(y: number, k: number, lift: number): void {
    this.y0 = y;
    this.k = k;
    this.lift = lift;
  }
  /** a place of the sign at rest, on the stage */
  at(x: number, y: number): [number, number] {
    return [MID + x * this.k, this.y0 + y * this.k];
  }
  /** the middle of the percent, and how big its figures are */
  get goal(): [number, number, number] {
    return [...this.at(0, M.sum.y), this.sumK * this.k];
  }
  /** the capsule's lower edge on the stage */
  get foot(): number {
    return this.y0 + (C.y + reelsLook.size.rl_sc_cap[1] / 2 - C.dy) * this.k;
  }

  // ---- what is written on it ----
  write(percent: number): void {
    const S = M.sum, text = String(percent), WIDE = reelsLook.digit.wide;
    let all: number = S.pct;
    for (const d of text) all += WIDE[+d] + S.gap;
    let x = -all / 2;
    this.digits.forEach((s, i) => {
      s.visible = i <= text.length;
      if (!s.visible) return;
      const last = i === text.length, wide = last ? S.pct : WIDE[+text[i]] + S.gap;
      s.texture = part(last ? "rl_tag_pct" : (`rl_tag_d${text[i]}` as ArtName));
      s.x = x + wide / 2;
      x += wide;
    });
    this.sumK = Math.min(S.k, S.room / all);
    this.sum.scale.set(this.sumK);
  }
  tell(line: Said): void {
    this.said = line;
    for (const [n, w] of Object.entries(this.lines)) w.visible = n === line;
  }
  /** the capsule turns over, there is another line on it */
  retell(line: Said): void {
    if (this.said === line) return;
    const [out, back] = C.turnS;
    this.acts.line().to(this.cap.scale, { y: 0, duration: out, ease: ease.in }).add(() => {
      this.tell(line);
      this.kick(M.blows.clack);
    }).to(this.cap.scale, { ...ONE, duration: back, ease: ease.popStrong });
  }
  name(bought: boolean): void {
    this.sold.visible = bought;
    this.offer.visible = !bought;
  }

  // ---- what it does ----
  /** a blow goes through it: units a second down, rad a second round */
  kick([down, round]: readonly [number, number], flare = 1): void {
    this.bob.v += down;
    this.turn.v += round;
    for (const l of this.late.tassel) l.pull(round, down);
    this.late.gem.pull(round, down);
    this.late.cap.pull(round, down);
    this.lamps.flare(flare);
  }
  /** it hangs out of sight, whole and with all its light; `sum`: the percent is on it already */
  ready(sum: boolean): void {
    this.up = 1;
    this.open = this.bob.y = this.bob.v = this.turn.a = this.turn.v = 0;
    for (const l of [...this.late.tassel, this.late.gem, this.late.cap]) l.still();
    this.cap.visible = false;
    this.cap.scale.copyFrom(ONE);
    this.tell("only");
    this.name(false);
    this.lamps.power = this.offer.alpha = 1;
    this.char = 0;
    this.sum.visible = sum;
    this.sum.scale.set(this.sumK);
    this.title.y = M.title.y;
  }
  landed(): void {
    this.kick(M.blows.land);
    const [x, y] = this.at(0, M.foot);
    fly(this.sparks, winLook.streak, x, y, 16);
  }
  /** the percent slams into its place, the word over it leaps */
  slam(): void {
    const { acts, sum, title } = this, S = M.slam, k = this.sumK;
    sum.visible = true;
    acts.line().fromTo(sum.scale, { x: k * S.from, y: k * S.from }, { x: k, y: k, duration: S.s, ease: ease.in, immediateRender: false }).add(() => this.kick(M.blows.slam))
      .fromTo(sum.scale, { x: k * S.wide, y: k * S.flat }, { x: k, y: k, duration: S.backS, ease: ease.spring, immediateRender: false });
    acts.line().to(title, { y: M.title.y - S.hop, duration: S.hopS, ease: ease.out }, S.s).to(title, { y: M.title.y, duration: S.homeS, ease: ease.bounce });
  }
  /** the capsule comes up on one hook and is clapped onto the other */
  hook(tl: gsap.core.Timeline, at: number): void {
    const { cap } = this;
    tl.add(() => {
      cap.visible = true;
      this.open = C.open;
    }, at).fromTo(cap.scale, { x: C.from, y: C.from }, { ...ONE, duration: C.inS, ease: ease.out, immediateRender: false }, at)
      .fromTo(this, { open: C.open }, { open: 0, duration: C.inS, ease: ease.windup, immediateRender: false }, at)
      .add(() => {
        accent("clasp");
        haptic("tick");
        this.kick(M.blows.clack);
        for (const d of [-1, 1]) fly(this.sparks, winLook.streak, ...this.at(d * C.hook, C.y), 4);
      }, at + C.inS);
  }
  /** «КУПЛЕНО»: what stood there folds up, the word leaps out, its stars after it */
  flip(s: number): void {
    const { acts, offer, sold, soldWord } = this, S = M.sold.stars, k = soldWord.scale.x;
    this.name(false);
    sold.visible = true;
    soldWord.scale.y = 0;
    for (const a of this.row) a.visible = false;
    const tl = acts.line().to([this.title.scale, this.sum.scale], { y: 0, duration: s, ease: ease.in }).add(() => {
      offer.visible = false;
      this.title.scale.y = this.title.scale.x;
      this.sum.scale.set(this.sumK);
      this.kick(M.blows.turn);
    }).fromTo(soldWord.scale, { y: 0 }, { y: k, duration: s * 2, ease: ease.popStrong, immediateRender: false }, s * 0.7); // not-look: before the old words are quite shut
    this.row.forEach((a, i) => {
      const at = s * 2 + i * S.lag, to = S.k[i];
      tl.add(() => void (a.visible = true), at).fromTo(a.scale, { x: 0, y: 0 }, { x: to, y: to, duration: S.s, ease: ease.popStrong, immediateRender: false }, at).fromTo(a, { rotation: -S.turn }, { rotation: 0, duration: S.s, ease: ease.outStrong, immediateRender: false }, at);
    });
  }
  /** the discount burns: its words go black, its lamps out, a hook gives way under the capsule */
  burn(): void {
    const { acts } = this, Q = reelsLook.sale.burn, Z = prizeLook.scorch;
    this.kick(M.blows.burn);
    acts.to(this, { char: 1, duration: Q.goS });
    acts.to(this.offer, { alpha: 0, duration: Z.goneS, delay: Z.goneAt });
    acts.to(this.lamps, { power: Q.a, duration: Q.goS });
    acts.to(this, { open: C.slip, duration: C.slipS, ease: ease.bounce, overwrite: "auto" });
  }
  /** how black the words have burnt, 0..1 */
  get char(): number {
    return this.charred;
  }
  set char(v: number) {
    this.charred = v;
    this.offer.tint = mixTint(0xffffff, prizeLook.scorch.char, v); // not-look: no tint
  }

  // ---- every frame ----
  step(real: number): void {
    const { bob, turn, late, body, k } = this, dt = springStep(real), t = (this.t += real);
    bob.v += (-bob.y * H.hz * H.hz - bob.v * H.damp) * dt;
    bob.y = Math.max(-H.most, Math.min(H.most, bob.y + bob.v * dt));
    turn.v += (-turn.a * H.w * H.w - turn.v * H.slow) * dt;
    turn.a += turn.v * dt;
    // what hangs feels how the sign itself is drawn back
    const pull = -turn.a * H.w * H.w * dt;
    const q = bob.y * H.stretch, a = turn.a + H.sway * Math.sin(t * H.swayHz);
    body.position.set(MID, this.y0 - M.over * k + bob.y * k - this.lift * this.up);
    body.rotation = a;
    body.scale.set(k * (1 - q / 2), k * (1 + q));
    this.lights.position.copyFrom(body.position);
    this.lights.rotation = a;
    this.lights.scale.copyFrom(body.scale);
    this.lamps.step(real);
    for (let i = 0; i < 2; i++) {
      const l = late.tassel[i], d = i ? 1 : -1, S = M.scroll, s = this.stars[i], u = t * M.star.hz + i * 2; // not-look: not both at once
      l.pull(pull, 0);
      this.tassels[i].rotation = l.step(dt, t) - a;
      this.scrolls[i].rotation = -d * (S.turn + S.breath * Math.sin(t * S.hz + i)) - q * d * 2; // not-look: a blow bends them
      s.rotation = M.star.turn * Math.sin(u);
      s.scale.set(M.star.k * (1 + M.star.breath * Math.sin(u * 2)));
    }
    late.gem.pull(pull, 0);
    this.gem.rotation = late.gem.step(dt, t);
    this.gem.y = M.crest.y + M.crest.gem.y - bob.y * M.crest.hop;
    late.cap.pull(pull, 0);
    // on one hook it turns about that, on both about its middle
    const r = this.open;
    this.cap.position.set(C.hook * (Math.cos(r) - 1), C.y + C.hook * Math.sin(r));
    this.cap.rotation = r + late.cap.step(dt, t);
    this.twinkle(real);
  }
  private twinkle(dt: number): void {
    if (this.up > 0 || (this.glint -= dt) > 0) return;
    const G = M.glint, Q = winLook.glint, p = G.at[Math.floor(Math.random() * G.at.length)];
    this.glint = G.every;
    this.sparks.add({ art: "fx_glint", x: MID + p[0] * this.k, y: this.y0 + p[1] * this.k, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn }); // frame-ok: one glint now and then
  }
}
