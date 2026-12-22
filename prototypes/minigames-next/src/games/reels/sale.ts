// The discount: a velvet curtain closes over the reels, the sign with the won percent drops over the arch's word, behind it a small clockwork theatre: a
// great wheel turning in the light, three chests on one round podium with the sum in its window, and one button. A tapped chest opens, its
// video leaps out and stays; the button takes the opened ones, or all of them while none is open, and the sum is counted anew each time. The offer lives only while the stage is open, and closing it
// untouched asks once. Built once, ahead, in steps. Every picture is drawn for it; its numbers are on the digit drums.
import { Container, Rectangle, type Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01, flash } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import { Bought } from "./bought";
import { Chest, chestAhead } from "./chest";
import { Curtain } from "./curtain";
import { Digits } from "./digits";
import { burst, part, spr, word } from "./parts";
import { Price } from "./price";

const C = reelsLook.sale, E = C.enter, STAGE = reelsLook.stage.w, MID = STAGE / 2, SIGNS = reelsLook.digit.signs, TEN = 10, ALL = [0, 1, 2];
type Word = ReturnType<typeof word>;
type BtnName = keyof typeof C.btns;
interface Btn { box: Container; label: Word; count: Digits | null }

export interface SaleHost {
  acts: Acts; sparks: Emitter;
  /** pays for `n` videos; false: not enough stars */
  buy: (n: number, price: number) => Promise<boolean>;
  /** the stars the player has */
  balance: () => number;
  /** the paid stars fly */
  stars: (x: number, y: number, toX: number, toY: number) => void;
  /** the arch loses its word and counter, or has them back */
  arch: (bare: boolean) => void;
}

export class Sale {
  readonly root = new Container({ label: "sale" });
  readonly curtain = new Curtain();
  /** the lamps of the sign and of the podium: they run with the arch's */
  readonly bulbs: Sprite[] = [];
  private readonly show = new Container({ label: "stage" });
  private readonly far = new Container({ label: "far" });
  private readonly glows = new Container({ label: "glows" });
  private readonly back = spr("rl_sc_back");
  private readonly floor = spr("rl_sc_floor");
  private readonly wheel = spr("rl_sc_wheel");
  private readonly light = spr("rl_glow");
  private readonly beams: { s: Sprite; d: number }[] = [];
  private readonly motes: { s: Sprite; x: number; d: number }[] = [];
  private readonly podium = new Container({ label: "podium" });
  private readonly podiumLamps = new Container();
  /** what the button takes costs so much */
  private readonly sum = new Price();
  private icon!: Sprite;
  /** what the stage turns into after a purchase */
  private readonly bought: Bought;
  private counting: gsap.core.Timeline | null = null;
  private readonly chests: Chest[] = [];
  /** over the arch: the sign that takes the place of its word, and the cross; the sign's lamps lie with the other lights */
  readonly crown = new Container({ label: "crown" });
  readonly crownLights = new Container({ label: "crownLights" });
  private readonly sign = new Container({ label: "sign" });
  private title!: Word;
  private soldWord!: Word;
  private readonly percent = new Digits("rl_dw", 3);
  private readonly now = new Container();
  private readonly lines: Record<string, Word> = {};
  private readonly only = new Container();
  private cross!: Container;
  private readonly bar = new Container({ label: "bar" });
  private readonly btns = {} as Record<BtnName, Btn>;
  private readonly got = [false, false, false];
  private unit = 0;
  private full = 0;
  private busy = true;
  private asking = false;
  private readonly corner = { x: 0, y: 0 };
  private barY = 0;
  private barK = 1;
  private t = 0;
  private swung = 0;
  private top = 0;
  private tall = 1;
  private done: ((bought: number) => void) | null = null;
  on = false;
  /** «КУПЛЕНО» stands, or is on its way */
  sold = false;
  constructor(private readonly h: SaleHost) {
    this.back.anchor.set(0);
    this.floor.anchor.set(0);
    this.wheel.anchor.set(...C.wheel.pivot);
    this.wheel.tint = C.wheel.tint;
    this.light.tint = C.light.tint;
    this.light.alpha = C.light.a;
    this.far.addChild(this.back, this.floor, this.light, this.wheel);
    this.glows.eventMode = "none";
    this.bought = new Bought(h);
    this.root.addChild(this.far, this.bought.rays, this.show, this.glows);
    this.root.visible = this.crown.visible = this.crownLights.visible = false;
  }
  private get left(): number {
    return this.got.filter((x) => !x).length;
  }
  /** the chests the button takes: the opened ones, or all that are left while none is open */
  private get wanted(): number[] {
    const open = ALL.filter((i) => this.chests[i].looks);
    return open.length ? open : ALL.filter((i) => !this.got[i]);
  }

  // ---- made ahead, a piece a step ----
  steps(): (() => void)[] {
    const N = C.now, text = (key: string, s: string) => () => {
      const w = word(s, "head", N.wide);
      w.visible = false;
      this.now.addChild(w);
      this.lines[key] = w;
    };
    return [
      ...chestAhead(),
      () => this.scenery(),
      ...[0, 2, 1].map((i) => () => {
        const c = new Chest(this.h.acts);
        c.on("pointertap", () => this.look(i));
        this.chests[i] = c;
        this.show.addChild(c);
      }),
      () => this.board(),
      ...this.bought.steps(),
      () => void this.only.addChild(spr("rl_sc_btn2", 0, 0, N.plateK)),
      text("sure", words.sure),
      text("bought", words.bought), text("all", words.boughtAll),
      () => void this.only.addChild(word(words.only, "head", N.plate)),
      () => {
        this.now.addChild(this.only);
        this.show.addChild(this.bought, this.now, this.bar);
        this.crossButton();
      },
      () => this.button("all", words.takeAll, () => void this.buy()),
      () => this.button("take", words.take, () => void this.buy(), true),
      () => this.button("more", words.more, () => this.again(), true),
      () => this.button("back", words.back, () => void this.leave(false)),
      () => this.button("alone", words.back, () => void this.leave(false)),
      () => this.button("stay", words.stay, () => this.stay()),
      () => this.button("closeSale", words.close, () => void this.leave(true)),
    ];
  }
  private lamps(at: readonly (readonly [number, number])[], k: number, into: Container): void {
    for (const [x, y] of at) {
      const g = spr("rl_glow", x, y, k);
      g.blendMode = "add";
      this.bulbs.push(g);
      into.addChild(g);
    }
  }
  private scenery(): void {
    const D = C.podium, [w, h] = reelsLook.size.rl_sc_podium, mirror = spr("rl_sc_podium", 0, h + (h * D.mirror) / 2);
    mirror.scale.y = -D.mirror;
    mirror.alpha = D.mirrorA;
    this.icon = spr("ic_video", D.icon[0], D.window, D.icon[1]);
    this.podium.addChild(mirror, spr("rl_sc_podium", 0, h / 2), this.icon, this.sum, this.bought.purse);
    this.bought.purse.position.set(C.bought.purse.x, D.window);
    this.sum.position.set(D.price, D.window);
    this.show.addChild(this.podium);
    this.lamps(D.lamps.map(([x, y]) => [x - w / 2, y] as const), D.lampK, this.podiumLamps);
    for (const d of [-1, 1]) {
      const s = spr("rl_beam");
      s.anchor.set(0.5, 0);
      s.alpha = C.beam.a;
      s.tint = C.beam.tint;
      s.blendMode = "add";
      this.beams.push({ s, d });
      this.glows.addChild(s);
    }
    for (let i = 0; i < C.motes.n; i++) {
      const s = spr("rl_glow");
      s.tint = C.motes.tint;
      s.blendMode = "add";
      this.motes.push({ s, x: Math.random() * STAGE, d: Math.random() });
      this.glows.addChild(s);
    }
    this.glows.addChild(this.podiumLamps, this.bought.flash);
  }
  private board(): void {
    const S = C.sign, [w, h] = reelsLook.size.rl_sc_sign;
    this.title = word(words.sale, "big", undefined, S.titleK);
    this.title.y = this.percent.y = S.glassY - h / 2;
    this.soldWord = word(words.boughtSign, "big", undefined, S.titleK);
    this.soldWord.y = this.title.y;
    this.soldWord.scale.set(S.titleK);
    this.sign.addChild(spr("rl_sc_sign"), this.title, this.percent, this.soldWord);
    this.lamps(S.lamps.map(([x, y]) => [x - w / 2, y - h / 2] as const), S.lampK, this.crownLights);
    this.sign.scale.set(S.k);
    this.crownLights.scale.set(S.k);
    this.crown.addChildAt(this.sign, 0);
  }
  private crossButton(): void {
    const X = C.cross;
    this.cross = new Container({ label: "close" });
    this.cross.addChild(spr("cx_base", 0, 0, X.base), spr("cx_x", 0, 0, X.x0));
    this.tap(this.cross, X.hit, X.hit, () => this.ask());
    this.crown.addChild(this.cross);
  }
  private button(name: BtnName, text: string, act: () => void, counts = false): void {
    const { art, k } = C.btns[name], pic: ArtName = art, face = spr(pic, 0, 0, k), box = new Container({ label: name });
    const label = word(text, "btn", face.width * C.bar.inner), count = counts ? new Digits("rl_dl", 1) : null;
    box.addChild(face, label);
    if (count) box.addChild(count);
    box.visible = false;
    this.tap(box, face.width, face.height, act);
    this.bar.addChild(box);
    this.btns[name] = { box, label, count };
  }
  private tap(c: Container, w: number, h: number, act: () => void): void {
    const B = reelsLook.console.button, A = this.h.acts;
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-w / 2, -h / 2, w, h);
    const to = (k: number, duration: number, e: string): void => void A.to(c.scale, { x: k, y: k, duration, ease: e, overwrite: true });
    c.on("pointerdown", () => {
      haptic("press");
      to(B.down, B.downS, ease.out);
    });
    c.on("pointerup", () => to(1, B.upS, B.up));
    c.on("pointerupoutside", () => to(1, B.upS, B.up));
    c.on("pointertap", act);
  }

  // ---- its place ----
  /** where the cross stands: the other corner from the way back */
  seat(x: number, y: number): void {
    this.corner.x = x;
    this.corner.y = y;
    this.cross?.position.set(x, y);
  }
  /** `top`: the arch's foot; `bottom`: the stage's; `foot`: what the screen has under it */
  place(top: number, bottom: number, foot: number): void {
    const low = bottom + foot + C.low, tall = bottom - top, f = tall / C.tallAt, k = Math.min(C.most, f * C.give + 1 - C.give);
    this.curtain.fit(top - reelsLook.paper.above, low);
    if (!this.cross) return;
    const base = top + C.base * f, B = C.back, wall = B.h * (STAGE / B.w);
    this.top = top;
    this.tall = base - top;
    // the wall stands on the floor's far edge: on a short phone its top goes up behind the arch
    const edge = base - C.horizon * k;
    this.back.setSize(STAGE, Math.max(wall, edge - top + B.over));
    this.back.y = edge - this.back.height;
    this.floor.position.set(0, edge - 1);
    this.floor.setSize(STAGE, low - edge + 1);
    this.wheel.position.set(MID, base - C.wheel.y * k);
    this.wheel.scale.set(C.wheel.k * k);
    this.light.position.copyFrom(this.wheel.position);
    this.light.scale.set(C.light.k * k);
    for (const { s, d } of this.beams) {
      s.position.set(MID + d * C.beam.x, top - C.beam.up);
      s.scale.set(C.beam.w, (base - top + C.beam.up) / C.beam.h);
    }
    const H = C.chest, D = C.podium;
    for (const p of [this.podium, this.podiumLamps]) {
      p.position.set(MID, base - D.surface * D.k * k);
      p.scale.set(D.k * k);
    }
    this.chests.forEach((c, i) => {
      const mid = i === 1;
      c.home = { x: MID + (i - 1) * H.dx * k, y: base + (mid ? H.midY : H.sideY) * k, k: (mid ? H.mid : H.side) * k };
      c.position.set(c.home.x, c.home.y);
      c.scale.set(c.home.k);
    });
    this.bought.place(MID, base - C.bought.y * k, k, base + C.bought.foot * k);
    this.now.position.set(MID, top + C.now.y * k);
    this.now.scale.set(k);
    this.cross.position.copyFrom(this.corner);
    this.barY = bottom - C.bar.y * k;
    this.barK = k;
    this.bar.position.set(MID, this.barY);
  }

  // ---- the show ----
  /** Opens at `percent` off `full` stars a video. Resolves with how many were bought once the curtain has gone. */
  async open(percent: number, full: number): Promise<number> {
    const { acts } = this.h, V = C.curtain;
    this.full = full;
    this.unit = Math.round(full * (1 - percent / 100));
    this.busy = this.on = true;
    this.asking = false;
    this.got.fill(false);
    this.write(percent);
    this.dim(false, 0);
    this.sign.position.set(C.sign.x, C.sign.y - C.sign.from);
    this.sign.rotation = 0;
    this.swung = -1;
    this.page(false);
    this.title.alpha = this.percent.alpha = 1;
    this.crown.visible = this.crownLights.visible = true;
    this.now.alpha = this.cross.alpha = 0;
    this.say();
    this.total();
    for (const c of this.chests) c.shut();
    this.arrange([]);
    for (const c of this.chests) c.alpha = 0;
    acts.to(this.wheel, { rotation: this.wheel.rotation + Math.PI * 2, duration: C.wheel.turnS, ease: ease.linear, repeat: -1, overwrite: true });
    acts.fromTo(this.only.scale, { ...ONE }, { x: C.now.beat, y: C.now.beat, duration: C.now.beatS, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
    this.drop();
    await this.close(V.shutS);
    this.root.visible = true;
    await acts.wait(V.pause);
    void this.draw(0, V.openS, ease.inOut);
    const result = new Promise<number>((done) => (this.done = done));
    this.enter();
    return result;
  }
  /** the sign falls over the arch's word, which is gone when it strikes */
  private drop(): void {
    const { acts, sparks } = this.h, S = C.sign;
    acts.to(this.sign, { y: S.y, duration: S.inS, delay: S.at, ease: ease.in, overwrite: true, onComplete: () => {
      this.h.arch(true);
      this.swung = 0;
      haptic("big");
      burst(sparks, S.x, S.y, S.thud, S.thudW);
    } });
  }
  /** the halves meet: gold dust along the seam */
  private async close(s: number): Promise<void> {
    await this.draw(1, s, ease.in);
    haptic("land");
    const { y } = this.curtain, D = C.curtain.dust;
    for (let i = 0; i < D.rows; i++) burst(this.h.sparks, MID, y + this.curtain.height * ((i + 0.5) / D.rows), D.burst);
  }
  private draw(to: number, s: number, e: string): Promise<void> {
    return this.h.acts.end(this.h.acts.to(this.curtain, { shut: to, duration: s, ease: e, overwrite: true }));
  }
  /** «СКИДКА 25%»: the word and the digits side by side, their middle on the sign's glass */
  private write(percent: number): void {
    const S = C.sign, D = reelsLook.digit, glyphs = [Math.floor(percent / TEN), percent % TEN, TEN + SIGNS.indexOf("%")], num = glyphs.length * S.step;
    const wide = this.title.wide * S.titleK, all = wide + S.gap + num, k = Math.min(1, S.glass / all);
    this.title.scale.set(S.titleK * k);
    this.title.x = (-all / 2 + wide / 2) * k;
    this.percent.begin();
    glyphs.forEach((g, i) => this.percent.put(g, (all / 2 - num + (i + 0.5) * S.step) * k, 0, S.digit * k, S.digit * k, -D.h, D.h));
    this.percent.end();
  }
  private enter(): void {
    const { acts, sparks } = this.h, tl = acts.line({ delay: C.curtain.openS * E.wait }), H = C.chest;
    tl.to(this.now, { alpha: 1, duration: E.fadeS }, E.now).to(this.cross, { alpha: 1, duration: E.fadeS }, E.now);
    this.chests.forEach((c, i) => {
      const at = E.chest + i * E.chestGap, k = c.home.k;
      c.alpha = 0;
      c.y = c.home.y - H.drop;
      tl.to(c, { alpha: 1, duration: E.fadeS }, at).to(c, { y: c.home.y, duration: E.chestS, ease: ease.in }, at)
        .add(() => {
          haptic("land");
          burst(sparks, c.x, c.home.y, C.bangs, H.dustW);
        }, at + E.chestS)
        .fromTo(c.scale, { x: k * H.wideK, y: k * H.flatK }, { x: k, y: k, duration: E.settleS, ease: ease.spring, immediateRender: false }, at + E.chestS);
    });
    this.sum.strike(tl, E.strike);
    tl.add(() => this.offer(), E.bar);
    tl.add(() => (this.busy = false), E.ready);
  }
  /** a line of words, or with none the plate «ТОЛЬКО СЕЙЧАС», under the sign */
  private say(line = ""): void {
    for (const [k, w] of Object.entries(this.lines)) w.visible = k === line;
    this.only.visible = !line;
  }
  private dim(on: boolean, s: number = C.dimS): void {
    const { acts } = this.h, a = on ? C.dim : 1;
    acts.to(this.glows, { alpha: a, duration: s, overwrite: true });
    acts.to(this.light, { alpha: C.light.a * a, duration: s, overwrite: true });
  }

  // ---- the row of buttons ----
  private offer(): void {
    const n = this.wanted.length, opened = this.chests.some((c) => c.looks);
    if (n === C.n && !opened) return this.arrange(["all"]);
    this.counted("take", n);
    this.arrange(["take"]);
  }
  /** «ВЗЯТЬ 2»: the word and how many, their middle on the button's */
  private counted(name: "take" | "more", n: number): void {
    const { count, label } = this.btns[name], N = C.count, D = reelsLook.digit, all = label.wide + N.gap + N.step;
    label.x = (label.wide - all) / 2;
    count?.begin();
    count?.put(n, (all - N.step) / 2, 0, N.k, N.k, -D.h, D.h);
    count?.end();
  }
  /** the full sum of what the button takes, not struck out yet */
  private total(): void {
    const n = this.wanted.length, D = C.podium;
    this.counting?.kill();
    this.sum.set(this.full * n, this.unit * n);
    this.sum.scale.set(Math.min(D.priceK, D.room / this.sum.wide));
  }
  private recount(): void {
    this.total();
    this.counting = this.h.acts.line();
    this.sum.strike(this.counting, 0);
  }
  private arrange(names: BtnName[]): void {
    const wide = (n: BtnName): number => part(C.btns[n].art).width * C.btns[n].k, gap = C.bar.gap, all = names.reduce((s, n) => s + wide(n) + gap, -gap);
    for (const b of Object.values(this.btns)) b.box.visible = false;
    let x = -all / 2;
    for (const n of names) {
      const { box } = this.btns[n], w = wide(n);
      box.visible = true;
      box.x = x + w / 2;
      x += w + gap;
    }
    if (!names.length) return;
    this.bar.scale.set(Math.min(this.barK, C.bar.most / all));
    this.h.acts.fromTo(this.bar, { alpha: 0, y: this.barY + C.bar.from }, { alpha: 1, y: this.barY, duration: C.bar.inS, ease: ease.pop, overwrite: true });
  }

  // ---- what the player does ----
  private look(i: number): void {
    if (this.busy || this.asking || this.got[i]) return;
    haptic("press");
    const c = this.chests[i], before = this.wanted.length;
    c.look(!c.looks, i - 1);
    if (c.looks) burst(this.h.sparks, c.x, c.y - C.bangY * c.home.k, C.bangs);
    this.offer();
    if (this.wanted.length !== before) this.recount();
  }
  private async buy(): Promise<void> {
    const want = this.wanted;
    if (this.busy || this.asking || !want.length) return;
    this.busy = true;
    const price = this.unit * want.length, had = this.h.balance();
    if (!(await this.h.buy(want.length, price))) {
      this.busy = false;
      return;
    }
    this.sold = true;
    haptic("win");
    const { acts } = this.h, T = C.take, G = C.gone, L = C.bought, chests = want.map((i) => this.chests[i]);
    acts.to([this.bar, this.cross, this.now], { alpha: 0, duration: C.bar.outS, overwrite: true });
    this.counting?.kill();
    this.icon.visible = this.sum.visible = false;
    this.bought.pay(had, price);
    this.h.stars(MID, this.podium.y + C.podium.window * this.podium.scale.y, MID, this.chests[1].home.y - C.bangY * this.chests[1].home.k);
    want.forEach((i, n) => {
      const c = this.chests[i], at = n * T.lagS;
      this.got[i] = true;
      c.take(i - 1, at);
      acts.call(at + T.lockS, () => burst(this.h.sparks, c.x, c.y - C.bangY * c.home.k, C.bangs));
    });
    await acts.wait(T.wait);
    this.chests.forEach((c, i) => c.go(G.at + i * G.lag));
    this.flip();
    await this.bought.join(chests);
    this.page(true);
    this.say(want.length === C.n ? "all" : "bought");
    acts.fromTo(this.now, { alpha: 0 }, { alpha: 1, duration: L.sayS, overwrite: true });
    if (this.left) this.counted("more", this.left);
    this.arrange(this.left ? ["more", "back"] : ["alone"]);
    this.busy = false;
  }
  /** what is written on the sign turns over: «КУПЛЕНО» */
  private flip(): void {
    const { acts, sparks } = this.h, S = C.sign, s = C.bought.signS, old = this.title.scale.y;
    acts.line().to([this.title.scale, this.percent.scale], { y: 0, duration: s, ease: ease.in }).add(() => {
      this.name(true);
      this.title.scale.y = old;
      this.percent.scale.y = ONE.y;
      this.swung = 0;
      burst(sparks, S.x, S.y, C.bangs, S.thudW);
    }).fromTo(this.soldWord.scale, { y: 0 }, { y: S.titleK, duration: s * 2, ease: ease.popStrong, immediateRender: false });
  }
  private name(bought: boolean): void {
    this.soldWord.visible = bought;
    this.title.visible = this.percent.visible = !bought;
  }
  /** the stage as it is with the videos bought, or as it was before */
  private page(bought: boolean): void {
    this.name(bought);
    this.icon.visible = this.sum.visible = !bought;
    this.light.tint = bought ? C.bought.tint : C.light.tint;
    this.wheel.tint = bought ? C.bought.wheel : C.wheel.tint;
    this.cross.visible = !bought;
    if (bought) return;
    this.sold = false;
    this.bought.hide();
  }
  /** «ЕЩЁ 2»: back to the chests that are left, at the same price */
  private again(): void {
    if (this.busy) return;
    this.busy = true;
    haptic("press");
    this.page(false);
    this.say();
    this.total();
    this.chests.forEach((c, i) => (this.got[i] ? c.spent() : c.shut()));
    this.arrange([]);
    this.enter();
  }
  /** the cross, Telegram's Back: a discount nobody used asks once */
  ask(): void {
    if (this.busy) return;
    if (this.left < C.n) return void this.leave(false);
    if (this.asking) return this.stay();
    this.asking = true;
    this.say("sure");
    this.dim(true);
    this.arrange(["stay", "closeSale"]);
  }
  private stay(): void {
    this.asking = false;
    this.say();
    this.dim(false);
    this.offer();
  }
  private async leave(burnt: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { acts } = this.h, V = C.curtain, B = C.burn;
    acts.to([this.bar, this.cross], { alpha: 0, duration: C.bar.outS, overwrite: true });
    if (burnt) {
      acts.to(this.now, { alpha: 0, duration: C.bar.outS });
      // the sign shudders and what was written on it is gone
      this.swung = 0;
      this.counting?.kill();
      this.sum.back(acts);
      burst(this.h.sparks, C.sign.x, C.sign.y, C.sign.thud, C.sign.thudW);
      acts.to([this.title, this.percent], { alpha: 0, duration: B.goS });
      await acts.wait(B.waitS);
    }
    await this.close(V.endS);
    this.root.visible = false;
    // the arch's word is back, the sign flies up off it
    this.h.arch(false);
    burst(this.h.sparks, C.sign.x, C.sign.y, C.sign.thud, C.sign.thudW);
    await acts.end(acts.to(this.sign, { y: C.sign.y - C.sign.from, duration: C.sign.upS, ease: ease.in, overwrite: true }));
    this.crown.visible = this.crownLights.visible = false;
    acts.to([this.only.scale, this.wheel], { duration: 0, overwrite: true });
    this.sign.rotation = 0;
    this.on = false;
    const bought = C.n - this.left;
    void this.draw(0, V.awayS, ease.inOut).then(() => this.done?.(bought));
  }
  step(dt: number): void {
    this.curtain.step(dt);
    if (this.crown.visible) this.shudder(dt);
    if (!this.root.visible) return;
    this.t += dt;
    const M = C.motes, L = C.beam;
    for (const { s, d } of this.beams) s.rotation = d * L.turn + L.sway * Math.sin(this.t * L.w0 + d);
    for (const m of this.motes) {
      const u = (this.t / M.s + m.d) % 1;
      m.s.position.set(m.x + M.sway * Math.sin(this.t + m.d * TEN), this.top + this.tall * (1 - u));
      m.s.scale.set(M.k * (1 + m.d));
      m.s.alpha = M.a * Math.sin(u * Math.PI);
    }
    this.light.alpha = C.light.a * this.glows.alpha * (1 - C.light.breath * clamp01(flash(this.t * C.light.w0, 1)));
    this.bought.step(dt);
    for (const c of this.chests) c.step(dt);
  }
  /** the sign shakes from its fall, less and less; its lamps go with it */
  private shudder(dt: number): void {
    const S = C.sign;
    if (this.swung >= 0) {
      this.swung += dt;
      this.sign.rotation = S.swing * Math.exp(-this.swung / S.calm) * Math.sin(this.swung * S.w0);
    }
    this.crownLights.position.copyFrom(this.sign.position);
    this.crownLights.rotation = this.sign.rotation;
  }
}
