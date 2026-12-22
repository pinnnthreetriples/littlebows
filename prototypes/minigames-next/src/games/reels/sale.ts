// The discount: a velvet curtain closes over the reels, behind it a stage with three chests of videos at the won price. The offer lives only
// while the stage is open, and closing it untouched asks once. Built once, ahead, in steps; every number on it is on the digit drums.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook, type Tone } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import type { TextRole } from "../../design/type-set";
import { rays } from "../../fx/textures";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import { Chest, chestAhead } from "./chest";
import { Digits } from "./digits";
import { bake, burst, down, middle, pill, rounded, spr, word } from "./parts";
import { Price } from "./price";

const C = reelsLook.sale, E = C.enter, STAGE = reelsLook.stage.w, MID = STAGE / 2, SIGNS = reelsLook.digit.signs, TEN = 10;
type Word = ReturnType<typeof word>;
interface Btn { box: Container; wide: number; price: Price | null; label: Word }

const strip = (key: string, h: number, stops: readonly (readonly [number, string])[]): Texture => bake(key, 24, h, (c) => { // not-look: a strip to be stretched
  c.fillStyle = down(c, 0, h, stops);
  c.fillRect(0, 0, 24, h); // not-look: as above
}, 3); // not-look: units left off the picture's clear edge

/** the two halves of the velvet: 0 is open (gathered at the sides), 1 is shut */
class Curtain extends Container {
  private readonly halves = [spr("rl_cloth"), spr("rl_cloth")];
  private readonly hems = [new Container(), new Container()];
  private v = 0;
  private tall = 0;
  constructor() {
    super({ label: "curtain" });
    for (const h of this.hems) {
      const edge = middle(Texture.WHITE), light = middle(Texture.WHITE);
      edge.tint = C.curtain.hemTint;
      light.tint = C.curtain.hemLight;
      h.addChild(edge, light);
    }
    for (const s of this.halves) s.anchor.set(0);
    this.addChild(...this.halves, ...this.hems);
    this.eventMode = "none";
  }
  fit(top: number, bottom: number): void {
    this.y = top;
    this.tall = bottom - top;
    for (const h of this.hems)
      h.children.forEach((c, i) => {
        c.setSize(C.curtain.hem / (i ? 4 : 1), this.tall);
        c.y = this.tall / 2;
      });
    this.shut = this.v;
  }
  get shut(): number {
    return this.v;
  }
  set shut(v: number) {
    this.v = v;
    this.visible = v > 0;
    const w = v * (MID + C.curtain.over);
    this.halves.forEach((c, i) => {
      c.x = i ? STAGE : 0;
      c.setSize(Math.max(1, w), this.tall);
      if (i) c.scale.x = -Math.abs(c.scale.x);
      this.hems[i].x = i ? STAGE - w : w;
    });
  }
}

export interface SaleHost {
  acts: Acts; sparks: Emitter;
  /** pays for `n` videos; false: not enough stars */
  buy: (n: number, price: number) => Promise<boolean>;
}

export class Sale {
  readonly root = new Container({ label: "sale" });
  readonly curtain = new Curtain();
  readonly bulbs: Sprite[] = [];
  private readonly show = new Container({ label: "stage" });
  private readonly beams = new Container();
  private readonly back: Sprite;
  private readonly fan: Sprite;
  private readonly light: Sprite;
  private readonly drapes: Sprite[] = [];
  private readonly lamps: { lamp: Sprite; beam: Sprite; d: number }[] = [];
  private podium!: Sprite;
  private readonly chests: Chest[] = [];
  private readonly tags: { box: Container; price: Price }[] = [];
  private sign!: Container;
  private title!: Word;
  private percent!: Digits;
  private readonly now = new Container();
  private readonly lines: Record<string, Word> = {};
  private readonly plates: Record<string, Word> = {};
  private readonly only = new Container();
  private cross!: Container;
  private readonly bar = new Container({ label: "bar" });
  private readonly btns = {} as Record<"all" | "more" | "back" | "alone" | "stay" | "closeSale", Btn>;
  private readonly count = new Digits("rl_dl", 1);
  private readonly got = [false, false, false];
  private unit = 0;
  private full = 0;
  private busy = true;
  private asking = false;
  private barY = 0;
  private signY = 0;
  private done: ((bought: number) => void) | null = null;
  on = false;
  constructor(private readonly h: SaleHost) {
    this.back = middle(strip("rl:saleBack", 900, C.back)); // not-look: the gradient's own picture
    this.back.anchor.set(0);
    this.fan = middle(rays("reels", "gold7", 1));
    this.fan.setSize(C.rays.r * 2);
    this.fan.alpha = C.rays.a / 4;
    this.light = spr("rl_glow", MID, 0, C.light.k);
    this.light.tint = C.light.tint;
    this.light.alpha = C.light.a;
    this.beams.addChild(this.fan, this.light);
    this.root.addChild(this.back, this.beams, this.show);
    this.root.visible = this.curtain.visible = false;
  }
  private get left(): number {
    return this.got.filter((x) => !x).length;
  }

  // ---- made ahead, a piece a step ----
  steps(): (() => void)[] {
    const text = (into: Record<string, Word>, key: string, s: string, role: TextRole, fit: number, parent: Container) => () => {
      const w = word(s, role, fit);
      w.visible = false;
      parent.addChild(w);
      into[key] = w;
    };
    const N = C.now, wide = STAGE - 2 * C.podium.dy;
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
      () => void this.only.addChild(pill(N.w, N.h, "ruby")),
      text(this.lines, "three", words.three, "head", wide, this.now), text(this.lines, "sure", words.sure, "head", wide, this.now),
      text(this.lines, "bought", words.bought, "head", wide, this.now), text(this.lines, "all", words.boughtAll, "head", wide, this.now),
      text(this.plates, "only", words.only, "head", N.w - N.h, this.only), text(this.plates, "burns", words.burns, "head", N.w - N.h, this.only), text(this.plates, "chat", words.inChat, "head", N.w - N.h, this.only),
      () => {
        this.only.y = N.only;
        this.now.addChild(this.only);
        this.show.addChild(this.now, this.bar);
        this.crossButton();
      },
      ...[0, 1, 2].map((i) => () => this.tag(i)),
      () => this.button("all", words.takeAll, C.bar.all, "green", () => void this.buy([0, 1, 2]), true),
      () => {
        this.button("more", words.more, C.bar.more, "green", () => void this.buy([0, 1, 2]), true);
        this.btns.more.box.addChild(this.count);
      },
      () => this.button("back", words.back, C.bar.back, "ruby", () => void this.leave(false)),
      () => this.button("alone", words.back, C.bar.alone, "green", () => void this.leave(false)),
      () => this.button("stay", words.stay, C.bar.stay, "green", () => this.stay()),
      () => this.button("closeSale", words.close, C.bar.close, "ruby", () => void this.leave(true)),
    ];
  }
  private scenery(): void {
    for (let i = 0; i < 2; i++) {
      const s = spr("rl_curtain");
      s.anchor.set(0);
      this.drapes.push(s);
      this.show.addChild(s);
    }
    for (const d of [-1, 1]) {
      const beam = spr("rl_beam"), lamp = spr("rl_lamp", 0, 0, C.lamp.k);
      beam.anchor.set(0.5, 0);
      beam.alpha = C.lamp.beamA;
      lamp.scale.x *= -d;
      this.lamps.push({ lamp, beam, d });
      this.show.addChild(beam, lamp);
    }
    this.podium = spr("rl_podium", MID, 0, C.podium.k);
    this.show.addChild(this.podium);
    for (let i = 0; i < C.bulbs.n; i++) {
      const g = spr("rl_glow", 0, 0, C.bulbs.k);
      this.bulbs.push(g);
      this.show.addChild(g);
    }
  }
  private board(): void {
    const S = C.sign, glass = bake("rl:saleSign", S.w, S.h, (c) => rounded(c, 0, 0, S.w, S.h, S.r, down(c, 0, S.h, S.glass))), rim = spr("rl_rim").texture;
    this.sign = new Container({ label: "sign" });
    this.sign.addChild(middle(glass));
    for (const side of [1, -1]) {
      const f = rim.frame, half = new Texture({ source: rim.source, frame: new Rectangle(f.x, f.y, f.width / 2, f.height) }), s = middle(half);
      s.anchor.set(0, 0.5);
      s.setSize(S.rimW, S.rimH);
      s.x = -side * S.rimW;
      s.scale.x *= side;
      this.sign.addChild(s);
    }
    this.title = word(words.sale, "big");
    this.percent = new Digits("rl_dw", 4);
    this.sign.addChild(this.title, this.percent);
    this.show.addChild(this.sign);
  }
  private crossButton(): void {
    const X = C.cross, x = spr("cx_x", 0, 0, X.x0);
    this.cross = new Container({ label: "close" });
    this.cross.addChild(spr("cx_base", 0, 0, X.base), x);
    this.tap(this.cross, X.hit, X.hit, () => this.ask());
    this.show.addChild(this.cross);
  }
  private tag(i: number): void {
    const T = C.tag, box = new Container({ label: `tag${i}` }), price = new Price();
    box.addChild(pill(T.w, T.h, "dark"), price);
    this.tap(box, T.w, T.hit, () => void this.buy([i]));
    this.tags[i] = { box, price };
    this.show.addChildAt(box, this.show.getChildIndex(this.now));
  }
  private button(name: keyof Sale["btns"], text: string, wide: number, tone: Tone, act: () => void, priced = false): void {
    const h = C.bar.h, box = new Container({ label: name }), label = word(text, "btn", (priced ? wide * 0.6 : wide) - h / 2), price = priced ? new Price() : null; // not-look: the word's share beside a price
    box.addChild(pill(wide, h, tone), label);
    if (price) box.addChild(price);
    box.visible = false;
    this.tap(box, wide, h, act);
    this.bar.addChild(box);
    this.btns[name] = { box, wide, price, label };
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
    const up = reelsLook.paper.above, low = desk + C.low;
    this.curtain.fit(top - up, low);
    if (!this.cross) return;
    const bottom = desk + C.floor, tall = bottom - top, base = top + tall * C.base, k = Math.min(1, tall / C.tallAt);
    this.back.position.set(0, top - up);
    this.back.setSize(STAGE, low - top + up);
    this.fan.position.set(MID, base + C.rays.r / -TEN);
    this.light.y = this.fan.y;
    this.drapes.forEach((s, i) => {
      const q = (tall + C.drape.over) / C.drape.h;
      s.scale.set(q * C.drape.w * (i ? -1 : 1), q);
      s.position.set(i ? STAGE + C.drape.x : -C.drape.x, top - C.drape.up);
    });
    for (const { lamp, beam, d } of this.lamps) {
      lamp.position.set(MID + d * C.lamp.x, top + C.lamp.y * k);
      beam.position.set(lamp.x - d * C.lamp.beamDx, lamp.y + C.lamp.beamDy);
      beam.rotation = d * C.lamp.turn;
      beam.scale.set(C.lamp.w, (base - lamp.y) / C.lamp.h);
    }
    this.podium.y = base + C.podium.dy;
    const B = C.bulbs, H = C.chest;
    this.bulbs.forEach((g, i) => {
      const a = Math.PI * (B.from + (B.span * i) / (B.n - 1));
      g.position.set(MID - Math.cos(a) * B.x, base + B.y + Math.sin(a) * B.dy);
    });
    this.chests.forEach((c, i) => {
      const mid = i === 1;
      c.home = { x: MID + (i - 1) * H.dx, y: base + (mid ? H.midY : H.sideY), k: (mid ? H.mid : H.side) * Math.max(H.least, k) };
      c.position.set(c.home.x, c.home.y);
      c.scale.set(c.home.k);
      this.tags[i].box.position.set(c.home.x, base + C.tag.y + (mid ? C.tag.mid : 0));
    });
    this.signY = top + C.sign.y * k;
    this.sign.position.set(MID, this.signY);
    this.sign.scale.set(k);
    this.now.position.set(MID, top + C.now.y * k);
    this.now.scale.set(k);
    this.cross.position.set(C.cross.x, top + C.cross.y);
    this.barY = bottom - C.bar.y;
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
    this.sign.rotation = 0;
    this.sign.y = this.signY - C.sign.from;
    this.now.alpha = this.cross.alpha = 0;
    this.title.alpha = 1;
    this.say("three", "only");
    this.only.alpha = 1;
    this.chests.forEach((c, i) => {
      c.shut();
      c.alpha = 0;
      c.position.y = c.home.y - C.chest.drop;
      const t = this.tags[i];
      t.box.alpha = 0;
      t.box.eventMode = "static";
      t.price.set(full, this.unit);
    });
    this.arrange([]);
    acts.to(this.fan, { rotation: this.fan.rotation + Math.PI * 2, duration: C.rays.turnS, ease: ease.linear, repeat: -1, overwrite: true });
    acts.fromTo(this.only.scale, { ...ONE }, { x: C.now.beat, y: C.now.beat, duration: C.now.beatS, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
    await this.draw(1, V.shutS, ease.in);
    this.root.visible = true;
    await acts.wait(V.pause);
    void this.draw(0, V.openS, ease.inOut);
    const result = new Promise<number>((done) => (this.done = done));
    this.enter();
    return result;
  }
  private draw(to: number, s: number, e: string): Promise<void> {
    return this.h.acts.end(this.h.acts.to(this.curtain, { shut: to, duration: s, ease: e, overwrite: true }));
  }
  /** «СКИДКА −20%»: the word and the digits side by side, their middle on the sign's */
  private write(percent: number): void {
    const S = C.sign, D = reelsLook.digit, glyphs = [TEN + SIGNS.indexOf("−"), Math.floor(percent / TEN), percent % TEN, TEN + SIGNS.indexOf("%")], num = glyphs.length * S.step;
    const all = this.title.wide + S.gap + num, k = Math.min(1, (S.w - S.h) / all);
    this.title.scale.set(k);
    this.title.x = (-all / 2 + this.title.wide / 2) * k;
    this.percent.begin();
    glyphs.forEach((g, i) => this.percent.put(g, (all / 2 - num + (i + 0.5) * S.step) * k, 0, S.digit * k, S.digit * k, -D.h, D.h));
    this.percent.end();
  }
  private enter(): void {
    const { acts } = this.h, tl = acts.line({ delay: C.curtain.shutS / 2 });
    tl.to(this.sign, { y: this.signY, duration: C.sign.inS, ease: ease.bounce }, 0).to(this.now, { alpha: 1, duration: E.tagS }, E.now).to(this.cross, { alpha: 1, duration: E.tagS }, E.tag);
    this.chests.forEach((c, i) => {
      const at = E.chest + i * E.chestGap;
      tl.to(c, { alpha: 1, duration: E.tagS }, at).to(c, { y: c.home.y, duration: E.chestS, ease: ease.bounce }, at);
      tl.to(this.tags[i].box, { alpha: 1, duration: E.tagS }, E.tag + i * E.tagGap);
      this.tags[i].price.strike(tl, E.strike + i * E.strikeGap);
    });
    tl.add(() => this.offer(false), E.bar);
    this.btns.all.price?.strike(tl, E.all);
    tl.add(() => (this.busy = false), E.ready);
  }
  private say(line: string, plate: string): void {
    for (const [k, w] of Object.entries(this.lines)) w.visible = k === line;
    for (const [k, w] of Object.entries(this.plates)) w.visible = k === plate;
  }
  private dim(on: boolean, s: number = C.dimS): void {
    this.h.acts.to(this.beams, { alpha: on ? C.dim : 1, duration: s, overwrite: true });
    for (const { beam } of this.lamps) this.h.acts.to(beam, { alpha: on ? C.dim : C.lamp.beamA, duration: s, overwrite: true });
  }

  // ---- the row of buttons ----
  private offer(settled: boolean): void {
    const n = this.left;
    if (n === C.n) {
      this.priced("all", n, settled);
      this.arrange(["all"]);
    } else if (n) {
      this.priced("more", n, true);
      this.arrange(["more", "back"]);
    } else this.arrange(["alone"]);
  }
  /** the word, how many (for «ЕЩЁ 2») and the price, their middle on the button's */
  private priced(name: "all" | "more", n: number, settled: boolean): void {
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
  private arrange(names: (keyof Sale["btns"])[]): void {
    const gap = C.bar.gap, all = names.reduce((s, n) => s + this.btns[n].wide + gap, -gap);
    for (const b of Object.values(this.btns)) b.box.visible = false;
    let x = -all / 2;
    for (const n of names) {
      const b = this.btns[n];
      b.box.visible = true;
      b.box.x = x + b.wide / 2;
      x += b.wide + gap;
    }
    if (!names.length) return;
    this.bar.scale.set(Math.min(1, C.bar.most / all));
    this.h.acts.fromTo(this.bar, { alpha: 0, y: this.barY + C.bar.from }, { alpha: 1, y: this.barY, duration: C.bar.inS, ease: ease.pop, overwrite: true });
  }

  // ---- what the player does ----
  private look(i: number): void {
    if (this.busy || this.asking) return;
    this.chests.forEach((c, j) => c.look(j === i && !c.looks));
  }
  private async buy(ids: number[]): Promise<void> {
    const want = ids.filter((i) => !this.got[i]);
    if (this.busy || this.asking || !want.length) return;
    this.busy = true;
    if (!(await this.h.buy(want.length, this.unit * want.length))) {
      this.busy = false;
      return;
    }
    haptic("win");
    for (const c of this.chests) c.look(false);
    want.forEach((i, n) => {
      const c = this.chests[i], t = this.tags[i].box;
      this.got[i] = true;
      this.h.acts.to(t, { alpha: 0, duration: L_FADE, overwrite: "auto" });
      t.eventMode = "none";
      c.take(n * C.take.lagS);
      burst(this.h.sparks, c.x, c.y - C.bangY, C.bangs);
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
    for (const c of this.chests) c.look(false);
    this.say("sure", "burns");
    this.dim(true);
    for (const t of this.tags) this.h.acts.to(t.box, { alpha: C.price.old, duration: C.dimS, overwrite: "auto" });
    this.arrange(["stay", "closeSale"]);
  }
  private stay(): void {
    this.asking = false;
    this.say("three", "only");
    this.dim(false);
    for (const t of this.tags) this.h.acts.to(t.box, { alpha: 1, duration: C.dimS, overwrite: "auto" });
    this.offer(true);
  }
  private async leave(burnt: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { acts } = this.h, V = C.curtain, B = C.burn;
    if (burnt) {
      acts.to(this.now, { alpha: 0, duration: C.bar.outS });
      for (const t of this.tags) t.price.back(acts);
      await acts.end(acts.line()
        .to(this.sign, { rotation: B.turn, duration: B.turnS, ease: ease.in }, B.at)
        .to(this.sign, { y: this.signY + B.fall, rotation: B.fallTurn, duration: B.fallS, ease: ease.in }, B.at + B.turnS));
    }
    await this.draw(1, V.endS, ease.in);
    this.root.visible = false;
    acts.to([this.only.scale, this.fan], { duration: 0, overwrite: true });
    this.on = false;
    const bought = C.n - this.left;
    void this.draw(0, V.awayS, ease.inOut).then(() => this.done?.(bought));
  }
  step(dt: number): void {
    if (!this.root.visible) return;
    for (const c of this.chests) c.step(dt);
  }
}
const L_FADE = C.bar.outS;
