// The discount: the winners become one tag with «−25 %» (saleReveal.ts), a velvet curtain closes behind it, the sign drops over the arch's word and takes the sum in; behind the velvet a honey hall with white silk (saleHall.ts): a
// great fan of cards opens in the light, three chests on one round podium, the price in attempts in a capsule under it (till.ts, price.ts), and one button. A tapped chest opens, its
// video leaps out and stays; the button takes the opened ones, or all of them while none is open, and the sum is counted anew each time. The offer lives only while the stage is open, and closing it
// untouched asks once. Built once, ahead, in steps. Every picture is drawn for it; its numbers are on the digit drums.
// All its prices and its balance are attempts, not stars. Four comments below still say «stars» of them: the server's patches (HOST-CHANGES.md, part 3) are written against these lines.
import { Container, type FederatedPointerEvent, Rectangle, RenderLayer, type Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { layout } from "../../core/viewport";
import { ONE, reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { winLook } from "../../design/parts/reelsWin";
import { ease, legible } from "../../design/tokens";
import { typeSet } from "../../design/type-set";
import { lerp, mixTint } from "../../fx/curves";
import { Emitter, fly, scaled } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import { noticeError } from "../../ui/notice";
import { Tip } from "../../ui/pixi/bubble";
import { pressable } from "../../ui/pixi/kit";
import { LampButton, violetGlassSteps } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sheen } from "../../ui/pixi/sheen";
import { sameSize } from "../../ui/pixi/sticker";
import type { Acts } from "./acts";
import { Bought } from "./bought";
import { Chest, KNOCK, OPENED, type Place, SLAM } from "./chest";
import { Curtain } from "./curtain";
import { beam, type Cut } from "./cut";
import { Lack } from "./lack";
import { Lettering } from "./lettering";
import { burst, part, spr } from "./parts";
import { Price } from "./price";
import { Hall } from "./saleHall";
import { SaleLight } from "./saleLight";
import { Reveal } from "./saleReveal";
import { Fare, Till } from "./till";
import type { WinShow } from "./win/show";

const C = reelsLook.sale, E = C.enter, Z = prizeLook, G = Z.stage, K = Z.chest, N = C.now, STAGE = reelsLook.stage.w, MID = STAGE / 2, TEN = 10, ALL = [0, 1, 2];
type BtnName = keyof typeof C.btns;
const BTNS = Object.keys(C.btns) as BtnName[];
/** the lines of the plate; with none of them only the ribbon stands there */
type Line = "hint" | "sure" | "wait" | "bought" | "all";
/** these stand alone, in the ribbon's place */
const ALONE: readonly Line[] = ["bought", "all"];

export interface SaleHost {
  acts: Acts; sparks: Emitter; coins: Emitter;
  shake: (y: number, s: number) => void; /** a blow the whole theatre feels, units */ quake: (a: number) => void; camera: (k: number, x: number, y: number) => void;
  /** the lamps blaze, how much */
  lamps: (k: number) => void;
  /** the player goes for stars: so many are needed for what was chosen */
  topup: (need: number) => void;
  /** pays for `n` videos; false: not enough stars */
  buy: (n: number, price: number) => Promise<boolean>;
  /** the stars the player has */
  balance: () => number;
  /** the arch loses its word and counter, or has them back */
  arch: (bare: boolean) => void;
  /** the velvet is shut over the reels for the last time: they may be as they were */
  hidden: () => void;
}

export class Sale {
  readonly root = new Container({ label: "sale" });
  readonly curtain = new Curtain();
  /** three tags become one with its sum; the light of the stage and of the velvet */
  readonly reveal: Reveal;
  readonly air = new SaleLight();
  /** the lamps of the sign and of the podium: they run with the arch's */
  readonly bulbs: Sprite[] = [];
  private readonly show = new Container({ label: "stage" });
  private readonly hall = new Hall();
  private readonly glows = new Container({ label: "glows" });
  /** the mist over the floor: where each cloud is on its way, 0..1 */
  private readonly mist: { s: Sprite; d: number; y: number }[] = [];
  private readonly beams: { s: Cut; d: number }[] = [];
  /** how the podium gives under what falls on it: units, units a second */
  private readonly dip = { y: 0, v: 0 };
  /** s to the next knock out of a chest and whose it is; to the next glitter of the gold */
  private readonly next = { knock: 0, who: 0, gold: 0, ember: 0, peep: 0 };
  private readonly motes: { s: Sprite; x: number; d: number }[] = [];
  /** what a purchase throws up from behind its clapper */
  private readonly paper = new Emitter();
  /** s since the lamps began to run round */
  private laps = Infinity;
  private readonly podium = new Container({ label: "podium" });
  private readonly podiumLamps = new Container();
  /** the podium in the floor: it goes where a line of words comes */
  private readonly mirror = spr(C.podium.art);
  /** under the podium: what the button takes costs so much */
  private readonly till = new Till();
  private readonly sum = new Price();
  /** the paid tickets in the air */
  private readonly fare = new Fare((x, y) => fly(this.h.sparks, winLook.streak, x, y, Z.till.fare.streaks));
  /** what the stage turns into after a purchase */
  private readonly bought: Bought;
  /** too few attempts for what was chosen: its line and its tube are in the capsule, in place of the price */
  private readonly lack: Lack;
  private lacks = false;
  /** the price as it is struck: a clock of its own, so that a chest taken early stops nothing else */
  private counting: gsap.core.Timeline | null = null;
  /** the way in: what moves in it, whether it goes on, how much quicker a tap has made it, how quick it is now */
  private readonly way: gsap.core.Animation[] = [];
  private coming = false;
  private pace = 1;
  private run = 1;
  /** where a tap hurries it: the whole screen */
  private readonly area = new Rectangle(-STAGE, -STAGE, 3 * STAGE, 0);
  private readonly chests: Chest[] = [];
  /** over the arch: the sign that takes the place of its word, and the cross; the sign's lamps lie with the other lights */
  readonly crown = new Container({ label: "crown" });
  readonly crownLights = new Container({ label: "crownLights" });
  private readonly sign = new Container({ label: "sign" });
  /** «СКИДКА», «25%», «КУПЛЕНО»: one lettering */
  private readonly title = new Lettering(words.sale.length);
  private readonly soldWord = new Lettering(words.boughtSign.length);
  private readonly percent = new Lettering(3);
  private readonly now = new Container({ label: "now" });
  /** «ТОЛЬКО СЕЙЧАС»; under it the plate, a line of words in each */
  private ribbon!: Ribbon;
  private readonly plate = new Container({ label: "plate" });
  private readonly tips = {} as Record<Line, Tip>;
  /** a chest was tapped: the hint is not needed any more */
  private knows = false;
  private cross!: Container;
  private readonly bar = new Container({ label: "bar" });
  /** The light under the buttons is drawn with the stage's, their glints with the sign's lamps, and what runs over them (a draw call of its own)
   *  before all the lights of the theatre: beside the pictures of two buttons each of these cost a draw call more. */
  private readonly under = new RenderLayer();
  readonly runs = new RenderLayer();
  private readonly over = new RenderLayer();
  private readonly btns = {} as Record<BtnName, Container>;
  private readonly faces = {} as Record<BtnName, LampButton>;
  private readonly got = [false, false, false];
  /** which chests have come down on the podium: those answer */
  private readonly stands = [false, false, false];
  private soldK = 1;
  private charred = 0;
  /** the middle of the percent on the sign */
  private percentX = 0;
  /** where the word stands beside it */
  private titleX = 0;
  private unit = 0;
  private full = 0;
  private busy = true;
  private asking = false;
  private readonly corner = { x: 0, y: 0 };
  /** how much higher the middle video may hang */
  private rise = 0;
  /** how big things are on this phone */
  private plateK = 1;
  /** the floor the chests stand on */
  private base = 0;
  /** how dark it is round a question, 0..1 */
  private darkness = 0;
  private barY = 0;
  private t = 0;
  /** s that have really gone by, however he hurries */
  private t0 = 0;
  private swung = 0;
  private top = 0;
  /** the screen's foot */
  private low = 0;
  /** how far over its place the sign hangs before it falls */
  private lifted: number = C.sign.from;
  private tall = 1;
  private done: ((bought: number) => void) | null = null;
  on = false;
  /** «КУПЛЕНО» stands, or is on its way */
  sold = false;
  constructor(private readonly h: SaleHost) {
    this.reveal = new Reveal(h);
    this.glows.eventMode = "none";
    this.bought = new Bought(h, (y) => this.press(y), (k) => this.hall.joy(k), () => this.blast());
    this.lack = new Lack(h, (x, y) => this.inTill(x, y));
    this.root.addChild(this.hall.body, this.bought.rays, this.hall.wings, this.paper, this.show, this.glows, this.under, this.bar);
    this.crownLights.addChild(this.over);
    // a tap anywhere hurries the way in
    for (const c of [this.root, this.reveal.body]) {
      c.eventMode = "static";
      c.on("pointerdown", () => this.hurry());
    }
    this.root.hitArea = this.area;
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

  private get picked(): boolean {
    for (const c of this.chests) if (c.looks) return true;
    return false;
  }

  // ---- made ahead, a piece a step ----
  steps(): (() => void)[] {
    const text = (key: Line, s: string) => () => {
      const tip = (this.tips[key] = new Tip(s, N.room));
      tip.visible = false;
      this.plate.addChild(tip);
    };
    return [
      () => this.reveal.make(),
      ...this.sum.steps(this.onScreen),
      () => this.till.make(),
      () => this.scenery(),
      ...[0, 2, 1].map((i) => () => {
        const c = new Chest(this.h.acts, i === 1);
        c.on("pointerdown", (e: FederatedPointerEvent) => {
          if (!this.takes(i)) return;
          haptic("press");
          c.press(true);
          onCancel(e.pointerId, () => c.press(false));
        });
        c.on("pointerup", () => c.press(false));
        c.on("pointerupoutside", () => c.press(false));
        c.on("pointertap", () => this.look(i));
        this.chests[i] = c;
        this.show.addChild(c);
      }),
      () => this.board(),
      text("hint", words.hint), text("sure", words.sure), text("wait", words.wait), text("bought", words.bought), text("all", words.boughtAll),
      () => {
        const r = (this.ribbon = new Ribbon(words.only, N.ribbon.tone, N.ribbon.k, this.onScreen));
        r.pivot.copyFrom(Ribbon.mid);
        r.scale.set(N.ribbon.k * C.px);
        // (its stars' light is the last of it: one batch with the stage's)
        this.now.addChild(this.plate, r);
        this.show.addChild(this.bought, this.fare, this.now);
        this.crossButton();
      },
      ...violetGlassSteps(),
      () => this.button("all", words.takeAll, () => void this.buy()),
      () => this.button("both", words.takeBoth, () => void this.buy()),
      () => this.button("one", words.takeOne, () => void this.buy()),
      () => this.button("some", words.takeSome, () => void this.buy()),
      () => this.button("topup", words.topup, () => this.fill()),
      () => this.button("more", words.more, () => this.again()),
      () => this.button("last", words.last, () => this.again()),
      () => this.button("back", words.back, () => void this.leave(false)),
      () => this.button("alone", words.alone, () => void this.leave(false)),
      () => this.button("stay", words.stay, () => this.stay()),
      () => this.button("closeSale", words.close, () => void this.leave(true)),
      () => sameSize(BTNS.filter((n) => C.btns[n].small).map((n) => this.faces[n].word)),
    ];
  }
  /** how big one px of the main screen's things is on the screen here: their letters are drawn for that */
  private get onScreen(): number {
    const { width, height, safe } = layout();
    return (C.px * Math.min(width, (height - safe.top - safe.bottom) * reelsLook.stage.ratio)) / STAGE;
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
    const D = C.podium, { w, h } = D, [pw, ph] = reelsLook.size[D.art], mirror = this.mirror, body = spr(D.art, 0, h / 2);
    body.setSize(w, h);
    mirror.setSize(w, h * D.mirror);
    mirror.scale.y *= -1; // not-look: upside down
    mirror.y = h + (h * D.mirror) / 2;
    mirror.alpha = D.mirrorA;
    this.podium.addChild(mirror, body, this.till);
    this.till.position.copyFrom(C.priceAt);
    this.till.hold(this.bought.purse, this.lack, this.sum);
    this.show.addChild(this.podium);
    this.lamps(D.lamps.map(([x, y]) => [(x / pw - 0.5) * w, (y / ph) * h] as const), D.lampK, this.podiumLamps);
    for (const d of [-1, 1]) {
      const s = beam();
      s.alpha = G.beams.a;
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
    for (let i = 0, W = G.mist; i < W.n; i++) {
      const s = spr("rl_smoke");
      s.tint = W.tint;
      s.blendMode = "add";
      this.mist.push({ s, d: i / W.n, y: ((i * 2) % W.n) / W.n }); // not-look: neighbours are not at one height
      this.glows.addChildAt(s, 0);
    }
    this.glows.addChild(this.podiumLamps, this.air.under, this.bought.flash, this.bought.hoop);
  }
  private board(): void {
    const S = C.sign, [w, h] = reelsLook.size[S.art];
    this.title.text(words.sale);
    this.soldWord.text(words.boughtSign);
    this.title.y = this.percent.y = this.soldWord.y = S.glassY - h / 2;
    this.soldK = Math.min(S.titleK, S.glass / this.soldWord.wide);
    this.soldWord.scale.set(this.soldK);
    this.sign.addChild(spr(S.art), this.title, this.percent, this.soldWord);
    this.lamps(S.lamps.map(([x, y]) => [x - w / 2, y - h / 2] as const), S.lampK, this.crownLights);
    this.sign.scale.set(S.k);
    this.crownLights.scale.set(S.k);
    this.crown.addChildAt(this.sign, 0);
  }
  /** the cross of the app's own windows, with their answer to a touch */
  private crossButton(): void {
    const X = C.cross;
    this.cross = new Container({ label: "close" });
    this.cross.addChild(spr("cx_base", 0, 0, X.base), spr("cx_x", 0, 0, X.sign));
    pressable(this.cross, () => this.ask(), { hit: { x: -X.hit / 2, y: -X.hit / 2, w: X.hit, h: X.hit } });
    this.crown.addChild(this.cross);
  }
  private button(name: BtnName, text: string, act: () => void): void {
    const { w, ...look } = C.btns[name], box = new Container({ label: name }), lamp = new LampButton(text, w, { ...look, shown: this.onScreen });
    lamp.scale.set(C.px);
    box.addChild(lamp);
    let below = true;
    for (const c of lamp.children) {
      if (c.blendMode === "add") (below ? this.under : c instanceof Sheen ? this.runs : this.over).attach(c);
      else below = false;
    }
    box.visible = false;
    this.tap(box, w * C.px, lamp.h * C.px, act);
    this.bar.addChild(box);
    this.btns[name] = box;
    this.faces[name] = lamp;
  }
  private tap(c: Container, w: number, h: number, act: () => void): void {
    const B = reelsLook.console.button, A = this.h.acts;
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-w / 2, -h / 2, w, h);
    const to = (k: number, duration: number, e: string): void => void A.to(c.scale, { x: k, y: k, duration, ease: e, overwrite: true });
    const up = (): void => {
      if (!c.destroyed) to(1, B.upS, B.up);
    };
    c.on("pointerdown", (e: FederatedPointerEvent) => {
      haptic("press");
      to(B.down, B.downS, ease.out);
      onCancel(e.pointerId, up);
    });
    c.on("pointerup", up);
    c.on("pointerupoutside", up);
    c.on("pointertap", act);
  }

  // ---- its place ----
  /** where the cross stands: the other corner from the way back */
  seat(x: number, y: number): void {
    this.corner.x = x;
    this.corner.y = y;
    this.cross?.position.set(x, y);
  }
  /** `top`: the arch's foot; `bottom`: the stage's; `foot`, `over`: what the screen has under it and over it */
  place(top: number, bottom: number, foot: number, over: number): void {
    const low = bottom + foot + C.low, tall = bottom - top, f = tall / C.tallAt, k = Math.min(C.most, f * C.give + 1 - C.give);
    this.curtain.fit(top - reelsLook.paper.above, low);
    this.reveal.place(top, bottom);
    this.air.place(top, low, bottom + foot);
    this.area.height = STAGE + low;
    // under Telegram's own bar there is room over the arch: the sign waits higher, out of sight
    this.lifted = Math.max(C.sign.from, C.sign.y + over + reelsLook.size[C.sign.art][1] * C.sign.k);
    if (!this.cross) return;
    const base = top + C.base * f;
    this.top = top;
    this.tall = base - top;
    const l = layout();
    this.hall.place(top, base, low, k, l.width * (over + bottom + foot) / l.height);
    this.low = bottom + foot;
    for (const { s, d } of this.beams) {
      s.position.set(MID + d * C.beam.x, top - C.beam.up);
      s.scale.set(G.beams.w, (base - top + C.beam.up) / reelsLook.size.rl_haze![1]);
    }
    const H = C.chest, D = C.podium;
    this.base = base;
    this.plateK = k;
    for (const p of [this.podium, this.podiumLamps]) {
      p.position.set(MID, base - D.surface * k);
      p.scale.set(k);
    }
    this.seats(0);
    this.bought.place(MID, base - C.bought.y * k, k);
    const mid = this.chests[1].home, card = part("rl_sc_card").height * C.look.k * mid.k, plate = top + (N.y + N.low) * k;
    this.rise = Math.max(0, Math.min(H.up * k, mid.y + C.look.y * mid.k - card / 2 - plate - H.free));
    this.now.position.set(MID, top + N.y * k);
    this.now.scale.set(k);
    // on a short phone all of it is smaller, but the plate's words stay readable
    const words = C.px * Math.max(1, legible.px / (typeSet.text.size * this.onScreen * k));
    for (const t of this.plate.children) t.scale.set(words);
    this.cross.position.copyFrom(this.corner);
    this.barY = bottom - C.bar.y * k;
    this.bar.position.set(MID, this.barY);
  }

  /** where the chest `i` stands; `fore`: so many at the sides have stepped forward, this one too */
  private spot(i: number, fore = 0): Place {
    const H = C.chest, F = H.fore, k = this.plateK, mid = i === 1, much = fore > 1 ? F.two : F;
    return { x: MID + (i - 1) * (H.dx - (fore ? much.in : 0)) * k, y: this.base + (mid ? H.midY : fore ? F.y : H.sideY) * k, k: (mid ? H.mid : H.side) * (fore ? much.k : 1) * k };
  }
  /** one at the side steps forward before the shut middle one when its video is out, so that its frame is seen whole; and before the empty middle one when it may still be bought */
  private leads(i: number): boolean {
    const { chests, got } = this;
    return i !== 1 && !chests[1].looks && (chests[i].looks || (got[1] && !got[i]));
  }
  /** each chest goes to its place in `s` (0: it is there at once) */
  private seats(s: number): void {
    const { show, chests } = this, n = (this.leads(0) ? 1 : 0) + (this.leads(2) ? 1 : 0); // not-look: how many step forward
    let at = show.getChildIndex(this.podium) + 1; // not-look: they lie over it
    for (const fore of [false, true]) for (const i of [0, 2, 1]) {
      const c = chests[i];
      if (this.leads(i) !== fore) continue;
      show.setChildIndex(c, at++);
      c.move(this.spot(i, fore ? n : 0), s);
    }
  }

  // ---- the show ----
  /** The winners' tags wind into one, the sum is struck on it. When (s from now) the velvet may close behind it. */
  born(percent: number, win: WinShow): number {
    this.depart();
    return this.reveal.begin(percent, win);
  }
  /** resolves when the sum has stood and the velvet may close behind it, sooner if a tap has hurried it */
  shown(): Promise<void> {
    return this.reveal.shown();
  }
  /** a way in begins, at its own pace */
  private depart(): void {
    this.coming = true;
    this.pace = this.run = 1;
    this.way.length = 0;
  }
  private arrive(): void {
    this.coming = false;
    this.pace = 1;
    this.way.length = 0;
  }
  /** the player has seen it: the rest of the way in runs quicker */
  private hurry(): void {
    if (!this.coming || this.pace > 1) return;
    this.pace = Z.hurry.k;
    for (const a of this.way) a.timeScale(this.pace);
  }
  /** a move of the way in, which a tap hurries. (Its `delay` would not be: a wait before it is a place on a timeline.) */
  private go<T extends gsap.core.Animation>(a: T): T {
    a.timeScale(this.pace);
    this.way.push(a);
    return a;
  }
  private after(s: number): Promise<void> {
    return new Promise((done) => void this.go(this.h.acts.line().add(done, s)));
  }
  /** a place of the capsule on the stage */
  private inTill(x: number, y: number): { x: number; y: number } {
    const { till, podium: p } = this;
    return { x: p.x + (till.x + x) * p.scale.x, y: p.y + (till.y + y) * p.scale.y };
  }
  /** Opens at `percent` off `full` attempts a video. Resolves with how many were bought once the curtain has gone. */
  async open(percent: number, full: number): Promise<number> {
    const { acts } = this.h, V = C.curtain, began = this.t0;
    this.full = full;
    this.unit = Math.max(1, Math.floor((full * (100 - percent)) / 100)); // not-look: a whole number of attempts, at least one
    this.busy = this.on = true;
    if (!this.coming) this.depart();
    this.reveal.cover();
    this.asking = this.lacks = false;
    this.got.fill(false);
    this.write(percent);
    this.knows = false;
    this.plate.scale.copyFrom(ONE);
    this.dim(false, 0);
    this.sign.position.set(C.sign.x, C.sign.y - this.lifted);
    this.sign.rotation = 0;
    this.swung = -1;
    this.page(false);
    this.title.alpha = 1;
    this.char = 0;
    // the sum itself is still in the air
    this.percent.alpha = this.reveal.on ? 0 : 1;
    if (this.reveal.on) this.title.x = 0;
    this.air.still();
    this.dip.y = this.dip.v = 0;
    this.next.knock = Infinity;
    this.crown.visible = this.crownLights.visible = true;
    this.crownLights.alpha = 1;
    this.now.alpha = this.cross.alpha = 0;
    this.say();
    this.total();
    for (const c of this.chests) c.shut();
    this.seats(0);
    this.arrange([]);
    for (const c of this.chests) c.alpha = 0;
    this.till.still();
    this.drop();
    await this.close(V.shutS);
    this.reveal.struck();
    await this.after(Z.curtain.throwS);
    // the word gives way just before the sum strikes in beside it
    this.go(acts.line()).to(this.title, { x: this.titleX, duration: Z.rise.room, ease: ease.inOut, overwrite: true }, this.reveal.flight - Z.rise.room - Z.rise.before);
    await this.reveal.fly(...this.inSign);
    this.strikes();
    // who hurries is quicker than the console, which goes down at its own pace: the velvet hides it till then
    const left = V.sunkS - (this.t0 - began);
    if (left > 0) await acts.wait(left);
    // the stage is there only when the velvet begins to open, as the sum strikes the sign: it waits for the sum itself, not for a clock
    // (on a slow machine the sum came later than its clock, and both were drawn at once: nine draw calls)
    this.root.visible = true;
    this.hall.start();
    void this.draw(0, V.openS, ease.inOut);
    const result = new Promise<number>((done) => (this.done = done));
    this.enter(C.curtain.openS * E.wait);
    return result;
  }
  /** the sum has struck the sign and stands in it */
  private strikes(): void {
    this.percent.alpha = 1;
    this.swung = 0;
    this.h.acts.fromTo(this.sign.scale, { x: C.sign.k * (1 + Z.rise.hit.k), y: C.sign.k * (1 + Z.rise.hit.k) }, { x: C.sign.k, y: C.sign.k, duration: Z.rise.hit.s, ease: ease.popStrong, overwrite: true });
  }
  /** the sign falls over the arch's word, which is gone when it strikes */
  private drop(): void {
    const { acts, sparks } = this.h, S = C.sign;
    this.go(acts.line()).to(this.sign, { y: S.y, duration: S.inS, ease: ease.in, overwrite: true, onComplete: () => {
      this.h.arch(true);
      this.swung = 0;
      haptic("big");
      burst(sparks, S.x, S.y, S.thud, S.thudW);
    } }, S.at);
  }
  /** where the percent stands on the sign, on the stage */
  private get inSign(): [number, number] {
    return [C.sign.x + this.percentX * C.sign.k, C.sign.y + this.percent.y * C.sign.k];
  }
  /** the halves meet: gold dust along the seam */
  private async close(s: number): Promise<void> {
    await this.draw(1, s, ease.in);
    haptic("land");
    this.h.lamps(G.lamps);
    // the hem comes after the rail: the seam shuts from the top down
    const { sparks, acts } = this.h, D = Z.curtain.dust;
    for (let i = 0; i < D.rows; i++) {
      const at = this.curtain.y + this.curtain.high * ((i + 0.5) / D.rows);
      acts.call(i * D.lag, () => {
        burst(sparks, MID, at, C.curtain.dust.burst, D.wide);
        fly(sparks, winLook.streak, MID, at, D.n);
      });
    }
  }
  private draw(to: number, s: number, e: string): Promise<void> {
    return this.h.acts.end(this.go(this.h.acts.to(this.curtain, { shut: to, duration: s, ease: e, overwrite: true })));
  }
  /** «СКИДКА 25%»: the word and the sum side by side, their middle on the sign's glass */
  private write(percent: number): void {
    const S = C.sign, { title, percent: sum } = this;
    sum.text(`${percent}%`);
    const all = title.wide + S.gap + sum.wide, k = Math.min(S.titleK, S.glass / all);
    title.scale.set(k);
    sum.scale.set(k);
    title.x = this.titleX = ((title.wide - all) / 2) * k;
    sum.x = this.percentX = ((all - sum.wide) / 2) * k;
  }
  /** `wait`: s until its first move */
  private enter(wait: number): void {
    const { acts } = this.h, tl = this.go(acts.line()), F = G.fall, big = this.plateK, small = big * N.turn.from;
    this.stands.fill(false);
    tl.to(this.now, { alpha: 1, duration: E.fadeS }, wait + E.now).fromTo(this.now.scale, { x: small, y: small }, { x: big, y: big, duration: N.turn.inS, ease: ease.pop, immediateRender: false }, wait + E.now).to(this.cross, { alpha: 1, duration: E.fadeS }, wait + E.cross);
    this.chests.forEach((c, i) => {
      const at = wait + E.chest + i * F.gap, k = c.home.k;
      c.alpha = 0;
      c.y = c.home.y - F.from;
      tl.set(c, { alpha: 1, rotation: (i - 1 || 1) * F.tilt }, at).to(c, { y: c.home.y, rotation: 0, duration: F.s, ease: ease.in }, at)
        .fromTo(c.scale, { x: k, y: k }, { x: k * (1 - F.stretch), y: k * (1 + F.stretch), duration: F.s, ease: ease.in, immediateRender: false }, at)
        .add(() => this.thud(i), at + F.s)
        .fromTo(c.scale, { x: k * F.wide, y: k * F.flat }, { x: k, y: k, duration: F.settleS, ease: ease.spring, immediateRender: false }, at + F.s);
    });
    const R = Z.till.rise;
    tl.fromTo(this.till.scale, { x: R.from, y: 0 }, { ...ONE, duration: R.s, ease: ease.popStrong }, wait + R.at);
    this.counting = this.go(acts.line());
    this.sum.strike(this.counting, wait + E.strike, (n, x) => this.struck(n, x));
    // from the first chest that stands on, what is seen answers
    tl.add(() => (this.busy = false), wait + E.chest + F.s);
    tl.add(() => {
      this.next.knock = K.first;
      // the first to look out is the middle one
      this.next.who = this.next.peep = 0;
      // a chest was quicker, or the cross
      if (!this.busy && !this.asking && !BTNS.some((n) => this.btns[n].visible)) this.offer();
    }, wait + E.bar);
    tl.add(() => this.arrive(), wait + E.ready);
  }
  /** the chest `i` has come down: the podium gives, dust and sparks fly, a ring of light runs out from under it */
  private thud(i: number): void {
    const { h } = this, { x, y, k } = this.chests[i].home;
    this.stands[i] = true;
    haptic("land");
    this.press(i === 1 ? G.dip.mid : G.dip.chest);
    this.air.ring(i, x, y, k);
    this.hall.blow(i - 1);
    burst(h.sparks, x, y, C.bangs, C.chest.dustW);
    for (let j = -1; j < 2; j += 2) fly(h.sparks, winLook.streak, x + j * G.dust.wide, y, G.streaks / 2);
    this.dust(x, y);
    h.lamps(G.lamps);
  }
  /** a cloud of dust to both sides */
  private dust(x: number, y: number): void {
    const D = G.dust;
    for (let j = 0, n = scaled(D.n); j < n; j++) {
      const side = j % 2 ? 1 : -1, a = Math.random();
      this.h.coins.add({ art: "rl_smoke", x: x + side * D.wide * a, y: y - D.up * a, vx: side * D.v * (1 + a), vy: -D.up * a, g: 0, drag: D.drag, size: lerp(D.size, D.sizeMax, a), grow: D.grow, life: D.life, fade: D.fade, alpha: D.a, tint: D.tint, vr: side * a });
    }
  }
  /** the podium gives, `y` units a blow */
  private press(y: number): void {
    this.dip.v += y * G.dip.hz;
  }
  /** the old price is cut (0), the new one strikes (1) at `x` in the capsule */
  private struck(n: 0 | 1, x: number): void {
    const { h } = this, Q = Z.price, B = Z.till.blows, at = this.inTill(x, 0);
    haptic(n ? "big" : "tick");
    this.till.jolt(n ? B.strike : B.cut);
    if (!n) return void fly(h.sparks, winLook.streak, at.x, at.y, Q.cutStreaks);
    this.ends(Q.streaks);
    this.light(x, Q.glow);
    this.press(G.dip.chest);
    h.lamps(G.lamps);
  }
  /** a light flares up at `x` in the capsule */
  private light(x: number, look: typeof Z.price.glow | typeof Z.price.spark): void {
    const at = this.inTill(x, 0);
    this.h.sparks.add({ art: "rl_glow", x: at.x, y: at.y, vx: 0, vy: 0, g: 0, tint: Z.colors.gold, ...look });
  }
  /** sparks fly from both ends of the capsule, none over its digits */
  private ends(n: number): void {
    for (let d = -1; d < 2; d += 2) {
      const at = this.inTill((d * this.till.wide) / 2, 0);
      fly(this.h.sparks, winLook.streak, at.x, at.y, n / 2);
    }
  }
  /** a line of words on the plate under the ribbon; with none the hint, till a chest was tapped */
  private say(line: Line | null = this.knows ? null : "hint"): void {
    for (const [k, w] of Object.entries(this.tips)) w.visible = k === line;
    this.ribbon.visible = !line || !ALONE.includes(line);
    this.plate.y = this.ribbon.visible ? N.line : N.alone;
  }
  /** the same, and it is noticed: the old plate folds away, the new one leaps in */
  private speak(line?: Line): void {
    const T = N.turn, { scale } = this.plate, { acts } = this.h;
    acts.to(this.now, { alpha: 1, duration: T.outS, overwrite: true });
    acts.line().to(scale, { x: T.from, y: 0, duration: T.outS, ease: ease.in, overwrite: true })
      .add(() => this.say(line))
      .to(scale, { ...ONE, duration: T.inS, ease: ease.pop });
  }
  /** the hall, the podium and the chests in the dark round a question */
  private get asks(): number {
    return this.darkness;
  }
  private set asks(v: number) {
    if (v === this.darkness) return;
    this.darkness = v;
    this.hall.body.tint = this.podium.tint = mixTint(0xffffff, 0, Z.asks.dark * v); // not-look: from its own light to none
    for (const c of this.chests) c.tint = this.podium.tint;
  }
  private shade(on: boolean): void {
    this.h.acts.to(this, { asks: on ? 1 : 0, duration: Z.asks.s, overwrite: "auto" });
  }
  private dim(on: boolean, s: number = C.dimS, to: number = C.dim): void {
    this.h.acts.to(this.glows, { alpha: on ? to : 1, duration: s, overwrite: true });
  }

  // ---- the row of buttons ----
  /** «ВЗЯТЬ ЭТОТ», «ВЗЯТЬ ЭТИ», or for all that are left «ВЗЯТЬ ВСЕ 3», «ВЗЯТЬ ОБА» */
  private offer(): void {
    const n = this.wanted.length;
    this.arrange([n === 1 ? "one" : n < this.left ? "some" : n === C.n ? "all" : "both"]);
  }
  /** the full sum of what the button takes, not struck out yet */
  private total(): void {
    const n = this.wanted.length;
    this.counting?.kill();
    this.sum.visible = true;
    this.sum.set(this.full * n, this.unit * n);
  }
  private recount(): void {
    this.total();
    this.counting = this.h.acts.line();
    this.sum.renew(this.counting);
    this.till.jolt(Z.till.blows.short);
    this.light(this.sum.middle, Z.price.spark);
    this.ends(Z.price.short.sparks);
  }
  private arrange(names: BtnName[]): void {
    const wide = (n: BtnName): number => C.btns[n].w * C.px, gap = C.bar.gap, all = names.reduce((s, n) => s + wide(n) + gap, -gap);
    for (const b of Object.values(this.btns)) b.visible = false;
    let x = -all / 2;
    for (const n of names) {
      const box = this.btns[n], w = wide(n);
      this.faces[n].setOff(false);
      box.visible = true;
      box.x = x + w / 2;
      x += w + gap;
    }
    if (!names.length) return;
    this.bar.scale.set(Math.min(1, C.bar.most / all));
    this.h.acts.fromTo(this.bar, { alpha: 0, y: this.barY + C.bar.from }, { alpha: 1, y: this.barY, duration: C.bar.inS, ease: ease.pop, overwrite: true });
  }

  // ---- what the player does ----
  /** the chest `i` stands there and may be opened */
  private takes(i: number): boolean {
    return !this.busy && !this.sold && !this.got[i] && this.stands[i];
  }
  private look(i: number): void {
    if (!this.takes(i)) return;
    // who takes a chest stays, and needs no hint
    this.knows = true;
    if (this.asking) this.stay();
    else if (this.tips.hint.visible) this.speak();
    haptic("tick");
    const c = this.chests[i], before = this.lacks ? 0 : this.wanted.length;
    if (this.lacks) this.rest();
    c.look(!c.looks, i - 1);
    this.seats(C.chest.upS);
    if (c.looks) burst(this.h.sparks, c.x, c.y - C.bangY * c.home.k, C.bangs);
    this.room();
    this.offer();
    if (this.wanted.length !== before) this.recount();
  }
  /** Air for the videos that are out: the middle one hangs over the frames of its neighbours, the fan behind them goes darker. */
  private room(): void {
    const [a, mid, b] = this.chests, H = C.chest, any = a.looks || mid.looks || b.looks;
    const high = mid.looks && (a.looks || b.looks), less = high ? H.less : 1; // not-look: as laid out
    mid.raise(high ? this.rise : 0, 0, less);
    // on a short phone it cannot hang high enough: the ones at the sides give way downwards
    for (const c of [a, b]) c.raise(high && c.looks ? (this.rise - H.up * this.plateK) * H.give : 0, high ? H.out * (c === a ? -1 : 1) : 0, less);
    this.chests.forEach((c, i) => this.hall.heated(i, this.got[i] ? 0 : c.looks ? Z.hall.warm.open : 1)); // not-look: its own light
    this.h.acts.to(this.hall, { dusk: any ? H.dusk : 0, duration: Z.hall.duskS, overwrite: true });
  }
  private async buy(): Promise<void> {
    const want = this.wanted;
    if (this.busy || this.asking || !want.length) return;
    this.busy = true;
    const price = this.unit * want.length, had = this.h.balance();
    let paid = false;
    // a slow payment: the button goes dim, so it shows that it was taken
    const slow = had >= price ? this.h.acts.call(Z.button.wait, () => this.off(true)) : null;
    try {
      if (slow) paid = await this.h.buy(want.length, price);
    } catch (e) {
      return this.refused(e);
    } finally {
      slow?.kill();
    }
    // the player has gone meanwhile
    if (this.root.destroyed) return;
    if (!paid) return void this.short(price);
    this.sold = true;
    haptic("win");
    // the button strikes too
    fly(this.h.sparks, winLook.streak, MID, this.barY, Z.joy.streaks, { exact: true });
    burst(this.h.sparks, MID, this.barY, C.bangs, C.sign.thudW);
    this.press(G.dip.mid);
    this.h.lamps(1);
    const { acts } = this.h, T = C.take, L = C.bought, chests = want.map((i) => this.chests[i]), alone = want.length === 1 ? L.one : null, quick = alone && chests[0].looks ? alone : null;
    acts.to([this.bar, this.cross, this.now], { alpha: 0, duration: C.bar.outS, overwrite: true });
    this.counting?.kill();
    // it folds, and the attempts that are left leap out of the same place
    acts.to(this.sum.scale, { y: 0, duration: L.pay.foldS, ease: ease.in, overwrite: true });
    // the fan comes to its full colours
    acts.to(this.hall, { glad: 1, duration: Z.hall.gladS }); // not-look: all of its light
    if (alone) acts.to(this.hall, { dusk: 0, duration: alone.dawnS, overwrite: "auto" });
    acts.to(this.mirror, { alpha: 0, duration: Z.hall.duskS, overwrite: true });
    this.payTickets(had, price, chests, !!quick);
    want.forEach((i, n) => {
      const c = this.chests[i], at = n * T.lagS;
      this.got[i] = true;
      c.take(i - 1, at);
      this.air.column(i, c.home.x, c.home.y - C.bangY * c.home.k * 0.8, c.home.k, at + T.lockS, alone?.column.a, alone?.column.s); // not-look: out of its mouth
      acts.call(at + T.lockS, () => this.opened(c));
    });
    // its video is out already: nothing to wait for
    await acts.wait(quick ? quick.wait : T.wait);
    this.clearOff(want);
    this.flip();
    await this.bought.join(chests);
    this.page(true);
    this.say(want.length === C.n ? "all" : "bought");
    acts.fromTo(this.now, { alpha: 0 }, { alpha: 1, duration: L.sayS, overwrite: true });
    this.arrange(this.left ? [this.left > 1 ? "more" : "last", "back"] : ["alone"]);
    this.busy = false;
  }
  /** The bought chests fly into the blow, the middle one last; what stands there besides hops off the stage. */
  private clearOff(want: readonly number[]): void {
    const X = C.gone, meet = Bought.meets(want.length), to = this.bought.at, last = want.includes(1) ? 1 : want[want.length - 1];
    let n = want.length;
    if (n === 1) {
      this.chests[last].move(this.spot(1), C.bought.one.slideS);
      this.air.lead(last, MID);
    }
    for (const i of want) if (i !== last) this.chests[i].dive(to, meet - --n * X.lag - Chest.dives);
    this.chests[last].dive(to, meet - Chest.dives);
    ALL.forEach((i) => {
      this.hall.heated(i, 0);
      if (!want.includes(i)) this.chests[i].hop(i - 1 || (want.includes(2) ? -1 : 1), (i * X.lag) / 2); // not-look: away from the bought one, one just after another
    });
  }
  /** the videos have met: the theatre jumps, the fan fires, paper and cards fly up from behind the clapper, the lamps run round */
  private blast(): void {
    const { h, hall, paper } = this, J = Z.joy.blast, { x, y } = this.bought.at;
    h.quake(J.quake);
    this.laps = 0;
    hall.fire();
    h.acts.line({ overwrite: true }).to(hall, { dusk: 0, duration: C.bar.outS, overwrite: true }).to(hall, { dusk: Z.hall.bought, duration: Z.hall.duskS }, Z.hall.standS);
    for (const P of [J.paper, J.cards]) for (let i = 0, n = scaled(P.n); i < n; i++) {
      // from the middle straight up, from its sides aslant
      const d = 2 * ((i + Math.random()) / n) - 1, a = -Math.PI / 2 + d * J.lean, v = J.up + J.more * Math.random();
      paper.add({ art: P.arts[i % P.arts.length], x: x + d * J.dx * this.plateK, y: y + J.dy * this.plateK, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: J.g, drag: J.drag, size: P.size + P.more * Math.random(), life: J.life * (0.7 + 0.3 * Math.random()), fade: J.fade, vf: J.flip * (Math.random() - 0.5) * 2, vr: J.spin * (Math.random() - 0.5) * 2 }); // not-look: they differ
    }
  }
  /** the buttons that stand there go dim, or have their light back */
  private off(on: boolean): void {
    for (const n of BTNS) if (this.btns[n].visible) this.faces[n].setOff(on);
  }
  /** The payment did not go through: it is said, nothing is bought, the button is back. */
  private refused(e: unknown): void {
    noticeError(e);
    if (this.root.destroyed) return;
    haptic("error");
    this.busy = false;
    this.offer();
  }
  /** Too few stars for it: nothing is bought. The chests knock in vain, the light goes down, the price folds away and the window shows how far the stars go. */
  private async short(price: number): Promise<void> {
    const { acts, balance } = this.h, L = Z.lack;
    this.lacks = true;
    haptic("error");
    this.next.knock = Infinity;
    for (const i of this.wanted) this.chests[i].rattle();
    this.counting?.kill();
    acts.to(this.bar, { alpha: 0, duration: C.bar.outS, overwrite: true });
    this.dim(true, C.dimS, L.dim);
    this.speak("wait");
    await acts.end(acts.to(this.sum.scale, { y: 0, duration: L.foldS, ease: ease.in, overwrite: true }));
    this.sum.visible = false;
    this.till.jolt(Z.till.blows.fold);
    await this.lack.show(balance(), price);
    if (this.root.destroyed) return;
    this.arrange(["topup"]);
    this.busy = false;
    // what is in them waits with the player
    this.next.knock = K.first;
    void this.funds();
  }
  private fill(): void {
    if (!this.busy) this.h.topup(this.unit * this.wanted.length);
  }
  /** The wallet has changed: when it is enough now, the tube fills and the price is back. Nothing is bought by itself. */
  async funds(): Promise<void> {
    const had = this.h.balance();
    if (!this.lacks || this.busy || had === this.lack.had) return;
    this.busy = true;
    // the sheet it was paid on goes first
    await this.h.acts.wait(Z.lack.back.waitS);
    const full = await this.lack.more(this.h.balance(), this.unit * this.wanted.length);
    this.busy = false;
    if (!full) return void this.funds();
    this.press(G.dip.mid);
    this.h.lamps(1);
    this.enough();
  }
  /** the capsule shows the price again, the light is back */
  private rest(): void {
    this.lacks = false;
    this.lack.hide();
    this.sum.visible = true;
    this.next.knock = K.first;
    this.dim(false);
    this.speak();
  }
  private enough(): void {
    if (this.busy) return;
    this.rest();
    this.recount();
    this.offer();
  }
  /** The price goes as tickets: one after another leaps up out of the counter's own, which counts down with each, and falls into a chest. */
  private payTickets(had: number, price: number, into: readonly Chest[], quick: boolean): void {
    const F = Z.till.fare, { at, every, s } = quick ? F.one : F, n = Math.min(F.most, price), { purse } = this.bought;
    this.bought.pay(had, price, n, at, every);
    const from = this.inTill((purse.mark?.x ?? 0) * purse.scale.x, 0);
    for (let i = 0; i < n; i++) {
      const { home } = into[i % into.length], wait = at + i * every;
      this.fare.go(wait, from.x, from.y, home.x, home.y - C.bangY * home.k, s);
      this.h.acts.call(wait, () => this.till.jolt(Z.till.blows.paid));
    }
  }
  /** a lid has flown open: lights are thrown up out of the chest */
  private opened(c: Chest): void {
    const { h } = this, J = Z.joy, y = c.home.y - C.bangY * c.home.k;
    haptic("land");
    burst(h.sparks, c.home.x, y, C.bangs);
    fly(h.sparks, winLook.streak, c.home.x, y, J.streaks);
    this.press(-G.dip.chest);
    this.hall.joy();
    h.lamps(1);
  }
  /** what is written on the sign turns over: «КУПЛЕНО» */
  private flip(): void {
    const { acts, sparks } = this.h, S = C.sign, s = C.bought.signS, old = this.title.scale.x;
    this.soldWord.visible = true;
    this.soldWord.scale.y = 0;
    acts.line().to([this.title.scale, this.percent.scale], { y: 0, duration: s, ease: ease.in }).add(() => {
      this.name(true);
      this.title.scale.y = this.percent.scale.y = old;
      this.swung = 0;
      burst(sparks, S.x, S.y, C.bangs, S.thudW);
    }).fromTo(this.soldWord.scale, { y: 0 }, { y: this.soldK, duration: s * 2, ease: ease.popStrong, immediateRender: false }, s * 0.7); // not-look: before the old words are quite shut
  }
  private name(bought: boolean): void {
    this.soldWord.visible = bought;
    this.title.visible = this.percent.visible = !bought;
  }
  /** the stage as it is with the videos bought, or as it was before */
  private page(bought: boolean): void {
    this.name(bought);
    this.sum.visible = !bought;
    this.lack.hide();
    this.sum.alpha = 1;
    this.hall.light.tint = bought ? C.bought.tint : G.light.tint;
    if (!bought) this.hall.dusk = this.hall.glad = 0;
    this.cross.visible = !bought;
    if (bought) return;
    this.h.acts.to(this.mirror, { alpha: C.podium.mirrorA, duration: C.bought.sayS, overwrite: true });
    this.asks = 0;
    this.sold = false;
    this.bought.hide(true);
  }
  /** «ЕЩЁ ДВА»: back to the chests that are left, at the same price */
  private again(): void {
    if (this.busy) return;
    this.busy = true;
    haptic("press");
    this.bought.away();
    this.next.knock = Infinity;
    this.page(false);
    this.say();
    this.total();
    this.chests.forEach((c, i) => (this.got[i] ? c.spent() : c.shut()));
    this.seats(0);
    this.arrange([]);
    this.depart();
    this.enter(0);
  }
  /** the cross, Telegram's Back: a discount nobody used asks once */
  ask(): void {
    if (!this.answers) return;
    if (this.left < C.n) return void this.leave(false);
    if (this.asking) return this.stay();
    if (this.lacks) return this.enough();
    this.asking = true;
    this.speak("sure");
    this.dim(true);
    this.shade(true);
    this.arrange(["stay", "closeSale"]);
  }
  /** its stage stands and the buttons answer */
  get answers(): boolean {
    return this.on && !this.busy;
  }
  private stay(): void {
    this.asking = false;
    this.speak();
    this.dim(false);
    this.shade(false);
    this.offer();
  }
  private async leave(burnt: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.arrive();
    const { acts } = this.h, V = C.curtain, B = C.burn;
    acts.to([this.bar, this.cross], { alpha: 0, duration: C.bar.outS, overwrite: true });
    if (burnt) {
      acts.to(this.now, { alpha: 0, duration: C.bar.outS });
      // the sign shudders, what was written on it and its lamps go dark
      this.swung = 0;
      this.counting?.kill();
      this.sum.back(acts);
      burst(this.h.sparks, C.sign.x, C.sign.y, C.sign.thud, C.sign.thudW);
      this.scorch(C.sign.x, C.sign.y, Z.scorch.signW);
      const price = this.inTill(0, 0);
      this.scorch(price.x, price.y, Z.scorch.priceW);
      acts.to(this, { char: 1, duration: B.goS });
      acts.to([this.title, this.percent], { alpha: 0, duration: Z.scorch.goneS, delay: Z.scorch.goneAt });
      acts.to(this.crownLights, { alpha: B.a, duration: B.goS });
      await acts.wait(B.waitS);
    }
    // what is written on it has burnt: an empty sign does not wait for the velvet
    const empty = burnt ? this.unhook() : null;
    await this.close(V.endS);
    await acts.wait(Z.curtain.settleS);
    this.root.visible = false;
    this.paper.clear();
    this.fare.away();
    this.h.hidden();
    const away = this.draw(0, V.awayS, ease.out);
    await (empty ?? this.unhook());
    this.crown.visible = this.crownLights.visible = false;
    this.sign.rotation = 0;
    this.on = false;
    const bought = C.n - this.left;
    void away.then(() => this.done?.(bought));
  }
  /** the arch's word is back, the sign flies up off it */
  private unhook(): Promise<void> {
    const S = C.sign, { h } = this;
    h.arch(false);
    burst(h.sparks, S.x, S.y, S.thud, S.thudW);
    return h.acts.end(h.acts.to(this.sign, { y: S.y - this.lifted, duration: S.upS, ease: ease.windup, overwrite: true }));
  }
  /** how black the words of the sign have burnt, 0..1 */
  private get char(): number {
    return this.charred;
  }
  private set char(v: number) {
    this.charred = v;
    this.title.tint = this.percent.tint = mixTint(0xffffff, Z.scorch.char, v); // not-look: no tint
  }
  /** embers fly up from a line of words `w` wide */
  private scorch(x: number, y: number, w: number): void {
    const F = Z.scorch;
    for (let i = 0, n = scaled(F.n); i < n; i++) {
      const a = Math.random(), b = Math.random();
      this.h.sparks.add({ art: "rl_glow", x: x + (a - 0.5) * w, y, vx: (b - 0.5) * F.vx, vy: -F.up - F.more * b, g: F.g, size: lerp(F.size, F.sizeMax, a * b), life: F.life * (0.6 + 0.4 * a), fade: F.fade, sway: F.sway, tint: F.tint }); // not-look: they differ
    }
  }
  /** its scenery stands before the reels: nothing of them is seen */
  get covers(): boolean {
    return this.root.visible;
  }
  step(real: number): void {
    this.t0 += real;
    this.run += (this.pace - this.run) * Math.min(1, real * Z.hurry.ease);
    const dt = real * this.run;
    this.reveal.step(dt);
    this.curtain.step(dt);
    this.air.step(dt, this.curtain, this.root.visible);
    if (this.crown.visible) this.shudder(dt);
    if (!this.root.visible) return;
    this.t += dt;
    this.paper.step(dt * 1000); // not-look: ms
    this.lap(dt);
    const M = C.motes, L = C.beam;
    for (const { s, d } of this.beams) s.rotation = d * L.turn + L.sway * Math.sin(this.t * L.w0 + d);
    for (const m of this.motes) {
      const u = (this.t / M.s + m.d) % 1;
      m.s.position.set(m.x + M.sway * Math.sin(this.t + m.d * TEN), this.top + this.tall * (1 - u));
      m.s.scale.set(M.k * (1 + m.d));
      m.s.alpha = M.a * Math.sin(u * Math.PI);
    }
    this.hall.step(dt, this.glows.alpha, !this.bought.rays.visible);
    this.floorAir(dt);
    this.bought.step(dt);
    this.till.step(dt);
    this.sum.step(dt);
    this.lack.step(dt);
    this.fare.step(dt);
    for (const c of this.chests) {
      const did = c.step(dt);
      if (did) this.stirred(c, did);
    }
    this.give(dt);
    this.alive(dt);
  }
  /** after a purchase light runs round the lamps of the podium and the sign */
  private lap(dt: number): void {
    const J = Z.joy.blast.lamps, { bulbs } = this;
    if ((this.laps += dt) >= J.s) return;
    for (let i = 0; i < bulbs.length; i++) {
      const u = i / bulbs.length - (this.laps / J.s) * J.laps, d = u - Math.round(u);
      bulbs[i].alpha = Math.max(bulbs[i].alpha * J.long, 1 - Math.abs(d) / J.long); // not-look: the rest is dark
    }
  }
  /** the mist creeps over the floor, embers rise from it */
  private floorAir(dt: number): void {
    const W = G.mist, E = G.embers, wide = STAGE + 2 * W.y;
    for (let i = 0; i < this.mist.length; i++) {
      const m = this.mist[i], side = i % 2 ? 1 : -1, u = (m.d + (this.t * W.v) / wide) % 1, k = W.size + W.more * m.y;
      m.s.position.set((side > 0 ? u : 1 - u) * wide - W.y, this.low - W.high * m.y);
      m.s.scale.set(k, k * W.breath);
      m.s.rotation = side * u;
      m.s.alpha = W.a * Math.sin(u * Math.PI);
    }
    if (this.curtain.shut === 1 || (this.next.ember -= dt) > 0) return;
    this.next.ember = E.every;
    const a = Math.random(), b = Math.random();
    this.h.sparks.add({ art: "rl_glow", x: a * STAGE, y: this.low, vx: (b - 0.5) * E.v, vy: -E.up * (0.5 + b), g: 0, size: E.size + E.more * a * b, life: E.life * (0.6 + 0.4 * b), fade: E.fade, sway: E.sway, tint: E.tint }); // not-look: they differ
  }
  /** the podium and all on it give under a blow and swing back */
  private give(dt: number): void {
    const { dip } = this, D = G.dip;
    dip.v += (-dip.y * D.hz * D.hz - dip.v * D.damp) * dt;
    dip.y = Math.max(-D.most, Math.min(D.most, dip.y + dip.v * dt));
    this.show.y = this.glows.y = dip.y;
  }
  /** something in a chest has thrown its lid up, or has thrown it back, or was shut in again: lights fly out from under it */
  private stirred(c: Chest, did: number): void {
    haptic("tick");
    if (did !== KNOCK) this.press(did === OPENED ? -K.peep.press : K.peep.press);
    burst(this.h.sparks, c.home.x, c.home.y + K.sparkY * c.home.k, did === SLAM ? C.bangs : K.sparks, K.sparkW * c.home.k);
  }
  /** what the stage does while the player thinks */
  private alive(dt: number): void {
    const { next, chests } = this, idle = !this.sold && !this.asking && this.curtain.shut < 1;
    if (idle && (next.knock -= dt) < 0) {
      next.who = (next.who + 1) % C.n;
      // (a lid that flies open beside a chosen chest would look chosen too)
      const out = !this.picked && next.peep++ % K.peep.every === 0;
      next.knock = out ? K.peep.wait : K.every;
      if (out) chests[next.who].peep();
      else chests[next.who].rattle();
    }
    if (idle && (next.gold -= dt) < 0) {
      const c = chests[Math.floor(Math.random() * C.n)], [x, y] = K.twinkle.at[Math.floor(Math.random() * K.twinkle.at.length)];
      next.gold = K.twinkle.every;
      // (a tween ends on a rounded place: on a low field that is not quite its home)
      if (c.alpha === 1 && !c.open && Math.abs(c.y - c.home.y) < 1) this.glint(c.x + x * c.home.k, c.y + y * c.home.k);
    }
    // the main screen's things live by their own clocks: the light that runs over a button, the ribbon in the wind
    if (this.ribbon.visible && this.now.alpha > 0) this.ribbon.update(this.t);
    // (no light runs over them while the velvet moves or a chest is opened: all that at once was nine draw calls)
    for (const n of BTNS) if (this.btns[n].visible) this.faces[n].update(this.t, this.busy);
  }
  private glint(x: number, y: number): void {
    const Q = winLook.glint;
    this.h.sparks.add({ art: "fx_glint", x, y, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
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
