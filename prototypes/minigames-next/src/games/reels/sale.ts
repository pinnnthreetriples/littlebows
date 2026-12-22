// The discount: a velvet curtain closes over the reels, behind it a small clockwork theatre: the sign with the won percent on its chains, a
// great wheel turning in the light, three chests on one round podium with the price of a video in its window, and one button. A tapped chest
// looks out and the button is for it alone; nothing tapped, it is for all of them. The offer lives only while the stage is open, and closing it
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
import { Chest, chestAhead } from "./chest";
import { Curtain } from "./curtain";
import { Digits } from "./digits";
import { burst, part, spr, word } from "./parts";
import { Price } from "./price";

const C = reelsLook.sale, E = C.enter, STAGE = reelsLook.stage.w, MID = STAGE / 2, SIGNS = reelsLook.digit.signs, TEN = 10;
type Word = ReturnType<typeof word>;
type BtnName = keyof typeof C.btns;
interface Btn { box: Container; price: Price | null; label: Word }

export interface SaleHost {
  acts: Acts; sparks: Emitter;
  /** pays for `n` videos; false: not enough stars */
  buy: (n: number, price: number) => Promise<boolean>;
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
  private readonly tag = new Price(true);
  private readonly chests: Chest[] = [];
  /** the sign and, over everything, its lamps: they swing as one */
  private readonly sign = new Container({ label: "sign" });
  private readonly signLamps = new Container();
  private title!: Word;
  private readonly percent = new Digits("rl_dw", 4);
  private readonly now = new Container();
  private readonly lines: Record<string, Word> = {};
  private readonly plates: Record<string, Word> = {};
  private readonly only = new Container();
  private cross!: Container;
  private readonly bar = new Container({ label: "bar" });
  private readonly btns = {} as Record<BtnName, Btn>;
  private readonly count = new Digits("rl_dl", 1);
  private readonly got = [false, false, false];
  /** the chest that looks out; under 0: none */
  private pick = -1;
  private unit = 0;
  private full = 0;
  private busy = true;
  private asking = false;
  private barY = 0;
  private barK = 1;
  private signY = 0;
  private t = 0;
  private swung = 0;
  private top = 0;
  private tall = 1;
  private done: ((bought: number) => void) | null = null;
  on = false;
  constructor(private readonly h: SaleHost) {
    this.back.anchor.set(0);
    this.floor.anchor.set(0);
    this.wheel.anchor.set(...C.wheel.pivot);
    this.wheel.tint = C.wheel.tint;
    this.light.tint = C.light.tint;
    this.light.alpha = C.light.a;
    this.far.addChild(this.back, this.floor, this.light, this.wheel);
    this.glows.eventMode = "none";
    this.root.addChild(this.far, this.show, this.glows);
    this.root.visible = false;
  }
  private get left(): number {
    return this.got.filter((x) => !x).length;
  }

  // ---- made ahead, a piece a step ----
  steps(): (() => void)[] {
    const N = C.now, text = (into: Record<string, Word>, key: string, s: string, fit: number, parent: Container) => () => {
      const w = word(s, "head", fit);
      w.visible = false;
      parent.addChild(w);
      into[key] = w;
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
      () => void this.only.addChild(spr("rl_sc_btn2", 0, 0, N.plateK)),
      text(this.lines, "three", words.three, N.wide, this.now), text(this.lines, "sure", words.sure, N.wide, this.now),
      text(this.lines, "bought", words.bought, N.wide, this.now), text(this.lines, "all", words.boughtAll, N.wide, this.now),
      text(this.plates, "only", words.only, N.plate, this.only), text(this.plates, "burns", words.burns, N.plate, this.only), text(this.plates, "chat", words.inChat, N.plate, this.only),
      () => {
        this.only.y = N.only;
        this.now.addChild(this.only);
        this.show.addChild(this.now, this.bar);
        this.crossButton();
      },
      () => this.button("all", words.takeAll, () => void this.buy([0, 1, 2])),
      () => this.button("one", words.takeOne, () => void this.buy([this.pick])),
      () => {
        this.button("more", words.more, () => void this.buy([0, 1, 2]));
        this.btns.more.box.addChild(this.count);
      },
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
    this.podium.addChild(mirror, spr("rl_sc_podium", 0, h / 2), spr("ic_video", D.icon[0], D.window, D.icon[1]), this.tag);
    this.tag.position.set(D.price, D.window);
    this.tag.scale.set(D.priceK);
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
    this.glows.addChild(this.podiumLamps, this.signLamps);
  }
  private board(): void {
    const S = C.sign, [w, h] = reelsLook.size.rl_sc_sign;
    this.title = word(words.sale, "big", undefined, S.titleK);
    this.title.y = this.percent.y = S.y;
    this.sign.addChild(spr("rl_sc_sign", 0, h / 2), this.title, this.percent);
    this.lamps(S.lamps.map(([x, y]) => [x - w / 2, y] as const), S.lampK, this.signLamps);
    this.show.addChild(this.sign);
  }
  private crossButton(): void {
    const X = C.cross;
    this.cross = new Container({ label: "close" });
    this.cross.addChild(spr("cx_base", 0, 0, X.base), spr("cx_x", 0, 0, X.x0));
    this.tap(this.cross, X.hit, X.hit, () => this.ask());
    this.show.addChild(this.cross);
  }
  private button(name: BtnName, text: string, act: () => void): void {
    const { art, k, priced } = C.btns[name], pic: ArtName = art, face = spr(pic, 0, 0, k), box = new Container({ label: name });
    const inner = face.width * C.bar.inner, label = word(text, "btn", priced ? inner * C.bar.share : inner), price = priced ? new Price() : null;
    box.addChild(face, label);
    if (price) box.addChild(price);
    box.visible = false;
    this.tap(box, face.width, face.height, act);
    this.bar.addChild(box);
    this.btns[name] = { box, price, label };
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
  /** `top`: the arch's foot; `desk`: where the console begins */
  place(top: number, desk: number): void {
    const low = desk + C.low, bottom = desk + C.floor, tall = bottom - top, f = tall / C.tallAt, k = Math.min(C.most, f * C.give + 1 - C.give);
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
    this.signY = top - C.sign.up;
    for (const s of [this.sign, this.signLamps]) {
      s.position.set(MID, this.signY);
      s.scale.set(C.sign.k * k);
    }
    this.now.position.set(MID, top + C.now.y * k);
    this.now.scale.set(k);
    this.cross.position.set(C.cross.x, top + C.cross.y);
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
    this.pick = -1;
    this.got.fill(false);
    this.write(percent);
    this.dim(false, 0);
    this.sign.y = this.signY - C.sign.from;
    this.swung = -1;
    this.now.alpha = this.cross.alpha = 0;
    this.say("three", "only");
    this.tag.set(full, this.unit);
    this.chests.forEach((c) => {
      c.shut();
      c.alpha = 0;
      c.position.y = c.home.y - C.chest.drop;
    });
    this.arrange([]);
    acts.to(this.wheel, { rotation: this.wheel.rotation + Math.PI * 2, duration: C.wheel.turnS, ease: ease.linear, repeat: -1, overwrite: true });
    acts.fromTo(this.only.scale, { ...ONE }, { x: C.now.beat, y: C.now.beat, duration: C.now.beatS, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
    await this.close(V.shutS);
    this.root.visible = true;
    await acts.wait(V.pause);
    void this.draw(0, V.openS, ease.inOut);
    const result = new Promise<number>((done) => (this.done = done));
    this.enter();
    return result;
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
  /** «СКИДКА −25%»: the word and the digits side by side, their middle on the sign's glass */
  private write(percent: number): void {
    const S = C.sign, D = reelsLook.digit, glyphs = [TEN + SIGNS.indexOf("−"), Math.floor(percent / TEN), percent % TEN, TEN + SIGNS.indexOf("%")], num = glyphs.length * S.step;
    const wide = this.title.wide * S.titleK, all = wide + S.gap + num, k = Math.min(1, S.glass / all);
    this.title.scale.set(S.titleK * k);
    this.title.x = (-all / 2 + wide / 2) * k;
    this.percent.begin();
    glyphs.forEach((g, i) => this.percent.put(g, (all / 2 - num + (i + 0.5) * S.step) * k, 0, S.digit * k, S.digit * k, -D.h, D.h));
    this.percent.end();
  }
  private enter(): void {
    const { acts, sparks } = this.h, tl = acts.line({ delay: C.curtain.openS * E.wait }), H = C.chest;
    tl.to(this.sign, { y: this.signY, duration: C.sign.inS, ease: ease.pop }, 0).add(() => (this.swung = 0), C.sign.inS / 3)
      .to(this.now, { alpha: 1, duration: E.fadeS }, E.now).to(this.cross, { alpha: 1, duration: E.fadeS }, E.now);
    this.chests.forEach((c, i) => {
      const at = E.chest + i * E.chestGap, k = c.home.k;
      tl.to(c, { alpha: 1, duration: E.fadeS }, at).to(c, { y: c.home.y, duration: E.chestS, ease: ease.in }, at)
        .add(() => {
          haptic("land");
          burst(sparks, c.x, c.home.y, C.bangs, H.dustW);
        }, at + E.chestS)
        .fromTo(c.scale, { x: k * H.wideK, y: k * H.flatK }, { x: k, y: k, duration: E.settleS, ease: ease.spring, immediateRender: false }, at + E.chestS);
    });
    this.tag.strike(tl, E.strike);
    tl.add(() => this.offer(false), E.bar);
    this.btns.all.price?.strike(tl, E.all);
    tl.add(() => (this.busy = false), E.ready);
  }
  private say(line: string, plate: string): void {
    for (const [k, w] of Object.entries(this.lines)) w.visible = k === line;
    for (const [k, w] of Object.entries(this.plates)) w.visible = k === plate;
  }
  private dim(on: boolean, s: number = C.dimS): void {
    const { acts } = this.h, a = on ? C.dim : 1;
    acts.to(this.glows, { alpha: a, duration: s, overwrite: true });
    acts.to(this.light, { alpha: C.light.a * a, duration: s, overwrite: true });
  }

  // ---- the row of buttons ----
  private offer(settled: boolean): void {
    const n = this.left;
    if (this.pick >= 0) {
      this.priced("one", 1, true);
      this.arrange(["one"]);
    } else if (n === C.n) {
      this.priced("all", n, settled);
      this.arrange(["all"]);
    } else if (n) {
      this.priced("more", n, true);
      this.arrange(["more", "back"]);
    } else this.arrange(["alone"]);
  }
  /** the word, how many (for «ЕЩЁ 2») and the price, their middle on the button's */
  private priced(name: "all" | "more" | "one", n: number, settled: boolean): void {
    const { price, label } = this.btns[name], P = C.price, D = reelsLook.digit;
    if (!price) return;
    price.set(this.full * n, this.unit * n);
    if (settled) price.settle();
    const num = name === "more" ? P.step + P.gap : 0, all = label.wide + num + P.wordGap + price.wide;
    label.x = -all / 2 + label.wide / 2;
    price.x = all / 2 - price.wide / 2;
    if (!num) return;
    this.count.begin();
    this.count.put(n, -all / 2 + label.wide + P.gap + P.step / 2, 0, P.big, P.big, -D.h, D.h);
    this.count.end();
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
    this.pick = this.pick === i ? -1 : i;
    this.chests.forEach((c, j) => c.look(j === this.pick));
    this.offer(true);
  }
  private async buy(ids: number[]): Promise<void> {
    const want = ids.filter((i) => this.got[i] === false);
    if (this.busy || this.asking || !want.length) return;
    this.busy = true;
    if (!(await this.h.buy(want.length, this.unit * want.length))) {
      this.busy = false;
      return;
    }
    haptic("win");
    this.pick = -1;
    this.h.acts.to(this.bar, { alpha: 0, duration: C.bar.outS, overwrite: true });
    want.forEach((i, n) => {
      const c = this.chests[i], at = n * C.take.lagS;
      this.got[i] = true;
      c.take(at);
      this.h.acts.call(at + C.take.lockS, () => burst(this.h.sparks, c.x, c.y - C.bangY * c.home.k, C.bangs));
    });
    await this.h.acts.wait(C.take.wait);
    this.say(this.left ? "bought" : "all", this.left ? "only" : "chat");
    this.offer(true);
    this.busy = false;
  }
  /** the cross, Telegram's Back: a discount nobody used asks once */
  ask(): void {
    if (this.busy) return;
    if (this.left < C.n) return void this.leave(false);
    if (this.asking) return this.stay();
    this.asking = true;
    this.pick = -1;
    for (const c of this.chests) c.look(false);
    this.say("sure", "burns");
    this.dim(true);
    this.arrange(["stay", "closeSale"]);
  }
  private stay(): void {
    this.asking = false;
    this.say("three", "only");
    this.dim(false);
    this.offer(true);
  }
  private async leave(burnt: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { acts } = this.h, V = C.curtain, B = C.burn;
    acts.to([this.bar, this.cross], { alpha: 0, duration: C.bar.outS, overwrite: true });
    if (burnt) {
      acts.to(this.now, { alpha: 0, duration: C.bar.outS });
      this.swung = -1;
      this.tag.back(acts);
      await acts.end(acts.line()
        .to(this.sign, { rotation: B.turn, duration: B.turnS, ease: ease.in }, 0)
        .to(this.sign, { y: this.signY + B.fall, rotation: B.fallTurn, duration: B.fallS, ease: ease.in }, B.turnS));
    }
    await this.close(V.endS);
    this.root.visible = false;
    acts.to([this.only.scale, this.wheel], { duration: 0, overwrite: true });
    this.sign.rotation = 0;
    this.on = false;
    const bought = C.n - this.left;
    void this.draw(0, V.awayS, ease.inOut).then(() => this.done?.(bought));
  }
  step(dt: number): void {
    this.curtain.step(dt);
    if (!this.root.visible) return;
    this.t += dt;
    const M = C.motes, L = C.beam, S = C.sign;
    for (const { s, d } of this.beams) s.rotation = d * L.turn + L.sway * Math.sin(this.t * L.w0 + d);
    for (const m of this.motes) {
      const u = (this.t / M.s + m.d) % 1;
      m.s.position.set(m.x + M.sway * Math.sin(this.t + m.d * TEN), this.top + this.tall * (1 - u));
      m.s.scale.set(M.k * (1 + m.d));
      m.s.alpha = M.a * Math.sin(u * Math.PI);
    }
    // the sign swings on its chains, less and less, and never quite stops
    if (this.swung >= 0) {
      this.swung += dt;
      this.sign.rotation = (S.idle + S.swing * Math.exp(-this.swung / S.calm)) * Math.sin(this.swung * S.w0);
    }
    this.signLamps.position.copyFrom(this.sign.position);
    this.signLamps.rotation = this.sign.rotation;
    this.light.alpha = C.light.a * this.glows.alpha * (1 - C.light.breath * clamp01(flash(this.t * C.light.w0, 1)));
    for (const c of this.chests) c.step(dt);
  }
}
