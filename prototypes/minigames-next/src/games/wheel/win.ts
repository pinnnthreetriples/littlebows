// The win window (old win.js + win/*): a dark room, turning rays in the prize's tone, the prize itself (the same rig as
// on the wheel, alive), the ribbon with the rarity word, the value counting up, the lines, the buttons, coins and
// confetti by grade. Laid out on the 390 × 700 game stage; the dark covers the whole screen.
import gsap from "gsap";
import { Container, Graphics, Sprite, Texture, type TextureSource } from "pixi.js";
import type { ArtName } from "../../design/art";
import { grade, JACKPOT, raysArt, rigOf, rigScale, toneOf, type Prize, type Rig } from "../../design/catalog";
import { grid, palette, rgba, touch } from "../../design/tokens";
import { homeLook } from "../../design/parts/home";
import type { Sfx } from "../../audio/engine";
import { award, cue, endShow, hurryShow, musicUnder, prizeLevel, sfx, showSound, winSound } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { flare as flareTex, glow } from "../../fx/textures";
import { acquire, tex, warm } from "../../core/assets";
import { cannon, confetti, Emitter, firework, fountain, popper, puff, salvo, scaled, sparks } from "../../fx/particles";
import { blit, Painter, pixelsOf } from "../../ui/pixi/painter";
import { Ribbon } from "../../ui/pixi/ribbon";
import { StarLine } from "../../ui/pixi/starLine";
import { holdWide, isRtlText, letterSize, Sticker, warmStickers, wideSources } from "../../ui/pixi/sticker";
import { plate } from "../../ui/pixi/frames";
import { runAhead, type Step } from "../../core/ahead";
import { onFrame, setWaiting } from "../../core/loop";
import { layout } from "../../core/viewport";
import { priceLamp, type LampButton } from "../../ui/pixi/lampButton";
import { label, pic, pressable, sharpPic } from "../../ui/pixi/kit";
import { slam, stamp } from "../../ui/pixi/letters";
import { getOffer, getWallet, onWallet } from "../../services/game";
import { num, t as tr } from "../../services/i18n";
import { drawRig, fineStep, fineSteps } from "./rigs";
import { DiscountRows, ornament } from "./discount";
import { lettersLook } from "../../design/parts/letters";
import { soundLook } from "../../design/parts/sound";
import { winLook as W } from "../../design/parts/win";
import { sheenLook } from "../../design/parts/sheen";
import { Sheen } from "../../ui/pixi/sheen";
import { canvasSource } from "../../ui/pixi/canvasSource";
const LK = W.draw;

export type WinAction = "again" | "open" | "buy" | "close";
const CX: number = W.layout.cx;

/** `room`: the secret room's window, whose spins are paid with keys, not tries (its miss counts no tries) */
/** `words`: another game's own words for playing again (the wheel's say «spin») */
export interface WinInfo { prize: Prize; total?: number; againPrice?: number; room?: boolean; words?: { again: string } }
/** Where the hero starts on the stage: its centre and scale; with `rig`, the rig's own origin, its scale (rig units →
 *  stage) and its turn, as a wheel's cell drew it (`WheelView.prizeAt`) */
export interface HeroFrom { x: number; y: number; s: number; rot?: number; rig?: boolean }
/** The hero's size over the rig's own and its drop (rig units), per rig */
function heroFit(rig: Rig): { hk: number; yo: number } {
  const F = W.fx;
  const hk = rig === "chest" ? F.chest.k : rig === "stack" ? F.stack.k : rig === "tag" || rig === "tagBig" ? F.tag.k : F.plain.k;
  const yo = rig === "chest" ? F.chest.yo : rig === "stack" ? F.stack.yo : rig === "clapper" ? F.clapper.yo : F.plain.yo;
  return { hk, yo: yo * F.yoK };
}

export class WinWindow {
  readonly dark = new Graphics();
  readonly root = new Container({ label: "win" });
  private raysA = new Sprite();
  private raysB = new Sprite();
  private core = new Sprite();
  private flashS = new Sprite();
  /** the jackpot: a soft dark pool under the words, so the gold letters read on the gold light */
  private shade: Sprite | null = null;
  private heroN = new Container({ label: "heroN" });
  private heroG = new Container({ label: "heroG" });
  private hero = new Painter(this.heroN, this.heroG);
  private back = new Emitter();
  private front = new Emitter();
  private ribbon: Ribbon;
  private value: Sticker | null = null;
  private body = new Container({ label: "body" });
  private buttons: LampButton[] = [];
  /** the discount window's rows: timer, quantity chips, prices */
  private disc: DiscountRows | null = null;
  /** the videos picked in the coupon's window (the action «buy») */
  get count(): number {
    return this.disc?.pick ?? 0;
  }
  /** the running light over the prize's word, once it stands */
  private valueLight: Sheen | null = null;
  private tl = gsap.timeline();
  private loops: gsap.core.Animation[] = [];
  private stops: (() => void)[] = [];
  private A = { rays: 0, raysS: LK.WinWindow.k1, flash: 0, charge: 0, dark: 0, zoom: 1, pulse: 0 };
  /** the hero is in its toss: it leaves glitter behind */
  private trail = false;
  /** the charge's star of light behind the prize and the stars that spiral into it (`u`: 0 far … 1 there) */
  private flare = new Sprite();
  private comets: { s: Sprite; u: number; dx: number; dy: number; dir: number; size: number }[] = [];
  private frames = 0;
  /** the hero starts in its cell on the wheel */
  private fromCell = false;
  /** glitter owed to the trails (they are fed by the clock, not by the frame) */
  private trailN = 0;
  private cometN = 0;
  private comets$ = new Container({ label: "comets" });
  /** the prize's centre: short windows (tries, stars, a miss) stand lower, towards the middle */
  private hy: number = W.layout.hy;
  private H = { x: CX, y: W.layout.hy as number, s: 1, sx: 1, sy: 1, rot: 0, float: 0, a: 1 };
  private t0 = 0;
  private callT = 0;
  private done = false;
  /** what «ОТКРЫТЬ» shows next, in pieces: made while the window waits for the tap */
  private next: Step[] = [];
  /** gives back the pictures held for it; the window is taken down */
  private freeNext: (() => void) | null = null;
  private gone = false;
  private resolve!: (a: WinAction) => void;
  readonly result: Promise<WinAction>;
  private tier: number;
  /** the ribbon's resting y on the stage (lower on a small screen: clear of the back arrow and the cross) */
  private ribbonY: number = W.layout.ribbon.y;
  private miss: boolean;
  /** the prize's parts are baked this many times finer than the wheel's: at the size the window shows them */
  private fine = 1;

  /** `stage`: the scale the 390 × 700 stage is drawn at (under 1 on a small window: the small lines grow back to
   *  legible.px on the screen) */
  constructor(private info: WinInfo, private screenW: number, private screenH: number, from: HeroFrom, private stage = 1) {
    stopDuring?.();
    keepWords();
    this.result = new Promise((r) => (this.resolve = r));
    const p = info.prize;
    this.miss = p.kind === "empty";
    const DR = W.layout.drop;
    const top = Math.max(0, this.screenH - homeLook.comp.stageH * this.stage) / 2;
    this.ribbonY = Math.max(W.layout.ribbon.y, (W.layout.ribbon.clear - top) / this.stage);
    // a miss's box (and its butterfly) goes down with the lowered ribbon
    this.hy += DR[p.kind] + (this.miss ? this.ribbonY - W.layout.ribbon.y : 0);
    this.tier = this.miss ? 0 : Math.max(LK.WinWindow.minTier, p.rarity);
    this.fine = heroFine(p, this.stage);
    // whatever a game that knew its end did not make ahead (winAhead) is made now, before the show starts
    for (const bake of fineSteps(rigOf(p), this.fine)) bake();
    const tone = toneOf(p);
    // dark room
    this.dark.rect(W.layout.darkFrom, W.layout.darkFrom, W.layout.darkSize, W.layout.darkSize).fill({ color: palette.ink6, alpha: W.layout.darkAlpha });
    this.dark.alpha = 0;
    this.dark.eventMode = "static";
    this.dark.on("pointertap", () => {
      if (this.tl.progress() === 1 || this.tl.timeScale() !== 1) return;
      this.tl.timeScale(W.fx.skipSpeed);
      hurryShow(W.fx.skipSpeed);
    });
    // rays
    for (const [s, art, a] of [[this.raysA, raysArt[tone], W.fx.rayAlphaA], [this.raysB, "winrays", W.fx.rayAlphaB]] as const) {
      s.texture = roundRays(art);
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(CX, this.hy);
      s.alpha = 0;
      s.label = String(a);
    }
    this.flare.texture = flareTex();
    this.flare.anchor.set(0.5);
    this.flare.blendMode = "add";
    this.flare.visible = false;
    this.core.texture = glow();
    this.core.anchor.set(0.5);
    this.core.blendMode = "add";
    this.core.position.set(CX, this.hy);
    this.core.alpha = 0;
    this.flashS.texture = glow();
    this.flashS.anchor.set(0.5);
    this.flashS.blendMode = "add";
    this.flashS.position.set(CX, this.hy);
    this.flashS.width = this.flashS.height = W.layout.flashSize;
    this.flashS.alpha = 0;
    this.front.additive = false;
    if (this.tier === LK.WinWindow.jackpot) {
      const SH = W.layout.shade;
      const s = (this.shade = new Sprite(glow()));
      s.anchor.set(0.5);
      s.tint = palette[SH.tint];
      s.position.set(CX, SH.y + (this.hy - W.layout.hy));
      s.width = SH.w;
      s.height = SH.h;
      s.alpha = 0;
    }
    // ribbon
    // the ribbon says what was won (not how rare it is)
    this.ribbon = new Ribbon(titleOf(p), tone, 1, this.stage, true);
    this.ribbon.position.set(W.layout.ribbon.x, this.ribbonY);
    this.ribbon.alpha = 0;
    // body: value, name, lines, buttons
    this.buildBody();
    this.root.addChild(this.raysA, this.raysB, this.core, this.flare, this.back, ...(this.shade ? [this.shade] : []), this.heroN, this.heroG, this.comets$, this.front, this.ribbon, this.body, this.flashS);
    // hero starts where the prize was on the wheel; given the rig's own origin and scale there (a wheel's cell), exactly
    // as it was drawn, so the hand-over from the cell to the window does not jump
    if (from.rig) {
      this.fromCell = true;
      const { hk, yo } = heroFit(rigOf(p));
      this.H.s = from.s / hk;
      const a = from.rot ?? 0;
      this.H.x = from.x + Math.sin(a) * yo * from.s;
      this.H.y = from.y - Math.cos(a) * yo * from.s;
      this.H.rot = a;
    } else {
      this.H.x = from.x;
      this.H.y = from.y;
      this.H.s = from.s;
    }
    this.entrance();
    this.stops.push(setWaiting(this.still));
    // the chest's own pictures once the window stands: asked for here, they went to the graphics card two frames into its show
    if (p.kind === "video" || isSale(p)) this.tl.eventCallback("onComplete", () => {
      this.tl.eventCallback("onComplete", null);
      if (!this.done && !this.gone) this.askNext(p);
    });
  }

  private askNext(p: Prize): void {
    void import("../chest/open").then((m) => m.openAhead(layout(), p)).then(({ steps, free }) => {
      if (this.gone) return free();
      this.next = steps;
      this.freeNext = free;
    }, () => undefined);
  }

  private buildBody(): void {
    const p = this.info.prize;
    let y: number = W.layout.bodyTop + (this.hy - W.layout.hy);
    const add = <T extends Container>(c: T, h: number): T => {
      c.y = y + h / 2;
      c.x = CX;
      this.body.addChild(c);
      y += h + W.layout.rowGap;
      return c;
    };
    // value
    if (!this.miss) {
      this.value = add(new Sticker({ ...VALUE, ...valueAt(p, firstOf(p)), shown: this.stage }), W.layout.valueH);
      this.value.alpha = 0;
      // the count-up's numbers are drawn ahead, one per frame, while the window charges
      if (p.kind !== "discount") {
        const ks = [...new Set(shownSteps(p.n))];
        this.stops.push(warmStickers({ ...VALUE, shown: this.stage }, ks.map((k) => valueAt(p, k)), onFrame));
      }
    }
    const lines: Container[] = [];
    if (p.kind === "video") {
      // the shop's price in stars, as every other price of the game; with no star price there is no line (not dollars)
      if (p.priceStars) {
        const price = new StarLine(tr("win.shopPrice", { price: num(p.priceStars) }), "text", { align: 0.5, shown: this.stage });
        lines.push(add(price, W.layout.priceH));
      }
      lines.push(add(this.pill(tr("win.videosWait")), W.layout.pillH));
    } else if (p.kind === "ticket") {
      lines.push(add(totalRow(this.info, this.stage), W.layout.lineH));
    } else if (p.kind === "stars") {
      lines.push(add(totalRow(this.info, this.stage), W.layout.lineH));
    } else if (isSale(p)) {
      // the chests of a «Скидка» sector wait (games/chest/saleDeck.ts): the button opens them
      lines.push(add(this.pill(tr("win.saleWait")), W.layout.pillH));
    } else if (p.kind === "discount") {
      // the coupon's window: «-20%», the divider, «Сгорит через», «СКОЛЬКО ВИДЕО?», 1 / 3 / 5 / 10, the prices, КУПИТЬ
      const d = (this.disc = new DiscountRows(p.n, this.stage, getOffer()));
      const DY = W.discount.y;
      if (this.value) this.value.y = DY.value;
      this.body.addChild(d.orn, ...d.lines, ...d.later);
      lines.push(...d.lines);
      d.later.forEach((c) => (c.alpha = 0));
      d.onLand = () => {
        this.A.flash = W.discount.price.land.flash;
        gsap.to(this.A, { flash: 0, duration: W.discount.price.land.flashOut });
      };
    } else {
      // the old miss: the divider with its star, one smaller gold line under it, the button low (old .k-empty, .orn + .ln)
      const M = W.layout.miss;
      const orn = new Container({ label: "ornament" });
      ornament(orn);
      orn.position.set(CX, M.ornY);
      const ln = label(tr("win.missLine"), "hot", { align: "center", wrap: W.layout.missWrap, shown: this.stage });
      ln.position.set(CX, M.lineY);
      this.body.addChild(orn, ln);
      lines.push(orn, ln);
      // how many spins are left (the room is played with keys: its miss counts no tries)
      if (!this.info.room) {
        const left = label(tr("win.triesLeft", { n: num(getWallet().tries) }), "text", { align: "center", shown: this.stage });
        // a long line above (two rows) moves it down
        left.position.set(CX, Math.max(M.leftY, M.lineY + (ln.height + left.height) / 2 + M.gap));
        this.body.addChild(left);
        lines.push(left);
        // tries bought before the spin may come while the window stands
        this.stops.push(onWallet((w) => {
          const says = tr("win.triesLeft", { n: num(w.tries) });
          if (left.text !== says) left.text = says;
        }));
      }
    }
    lines.forEach((l) => (l.alpha = 0));
    y += W.layout.afterLines;
    // buttons
    const act: WinAction = p.kind === "video" || isSale(p) ? "open" : p.kind === "discount" ? "buy" : "again";
    // on a small window the button grows with its word (one share of the word to the glass at every size)
    const presses = act === "again" && !this.info.words;
    const b = mainButton(this.info, this.stage, () => {
      this.close(act);
      // the press of the next spin is heard under the finger, not after the wheel has squared up
    }, presses ? "press" : "tap");
    // never lower than the grid margin above the screen's bottom edge: the stage is scaled by `stage`, so the margin is its px / scale,
    // and a stage that fits the screen with room to spare (a tall screen) leaves that room below it
    const gap = Math.max(0, this.screenH - homeLook.comp.stageH * this.stage) / 2;
    const edge = (this.screenW < grid.narrowBelow ? grid.marginNarrow : grid.margin) / this.stage - gap / this.stage;
    b.position.set(CX, Math.min(p.kind === "discount" && !isSale(p) ? W.discount.y.button : this.miss ? W.layout.miss.buttonY : Math.max(W.layout.button.y, y + b.h / 2), homeLook.comp.stageH - edge - b.getLocalBounds().maxY));
    b.alpha = 0;
    this.buttons.push(b);
    this.body.addChild(b);
    // close cross (top right of the stage)
    // (none over a video or the sale's chests: the way on is to open them)
    if (p.kind !== "video" && !isSale(p)) {
      const x = new Container({ label: "close" });
      const base = sharpPic("cx_base", W.layout.close.base);
      const cross = sharpPic("cx_x", W.layout.close.cross);
      x.addChild(base, cross);
      x.position.set(W.layout.stageW - W.layout.close.inset - W.layout.close.half, W.layout.close.top + W.layout.close.half);
      x.alpha = 0;
      pressable(x, () => this.close("close"), { hit: { x: -W.layout.close.half, y: -W.layout.close.half, w: W.layout.close.hit, h: W.layout.close.hit }, tone: touch.tone.away });
      this.body.addChild(x);
      this.loops.push(gsap.to(cross.scale, { x: -cross.scale.x, ...W.motion.close.flip, repeat: -1, yoyo: true }));
    }
    (this.body as Container & { lines?: Container[] }).lines = lines;
  }

  private pill(text: string): Container {
    const P = W.layout.pill;
    const c = new Container({ label: "pill" });
    const l = label(text, "good", { shown: this.stage });
    const ck = pic("ui_check", P.check);
    // [side · check · gap · words · side]: the same room at both ends, the row centred on 0
    const w = P.side * 2 + P.check + P.gap + l.textWidth;
    // the game's one plain plate (ui/pixi/frames.ts plate), green with its rim
    const bg = plate(w, P.h, { fill: P.fill, alpha: P.fillAlpha, rim: P.stroke, rimAlpha: P.strokeAlpha, rimW: P.strokeW });
    bg.anchor.set(0.5);
    ck.x = -w / 2 + P.side + P.check / 2;
    l.x = ck.x + P.check / 2 + P.gap;
    l.y = P.textDy;
    c.addChild(bg, ck, l);
    return c;
  }

  private entrance(): void {
    const G = grade[this.tier], SN = soundLook.win;
    const p = this.info.prize;
    const tier = this.tier;
    const d0 = this.miss ? 0 : G.charge;
    const tl = this.tl;
    const H = this.H, A = this.A;
    const M = W.motion, Lay = W.layout;
    tl.to(this.dark, { ...M.dark }, 0);
    if (this.miss) {
      const K = M.miss;
      // out of its cell (as a win's prize) up over the middle, then the drop; with no cell it falls from above
      const lift = this.fromCell ? K.lift.duration : 0, late = lift ? lift - K.drop.at : 0;
      if (lift) {
        tl.to(H, { x: CX, duration: lift, ease: K.lift.x }, 0);
        tl.to(H, { y: this.hy - K.lift.rise, s: Lay.missStart.s, rot: K.tilt.from, duration: lift, ease: K.lift.ease }, 0);
      } else {
        H.x = CX;
        H.y = Lay.missStart.y;
        H.s = Lay.missStart.s;
        H.rot = K.tilt.from;
      }
      tl.to(H, { y: this.hy, duration: K.drop.duration, ease: K.drop.ease }, K.drop.at + late);
      tl.to(H, { rot: 0, duration: K.tilt.duration, ease: K.tilt.ease }, K.tilt.at + late);
      tl.fromTo(H, { sx: K.squash.sx, sy: K.squash.sy }, { sx: 1, sy: 1, duration: K.squash.duration, ease: K.squash.ease, immediateRender: false }, K.squash.at + late);
      // (after the bomb of «Сапёр», whose window has words of its own, a box that drops is one blow too many)
      if (!this.info.words) tl.call(() => showSound("miss", K.puffAt + late), [], 0);
      tl.call(() => {
        puff(this.front, CX, this.hy + Lay.puffDy);
        haptic("error");
      }, [], K.puffAt + late);
      tl.to(H, { float: K.float.value, duration: K.float.duration }, K.float.at);
      // no light behind the empty box (old reveal.js drop(): the rays stay at 0 for a miss)
    } else {
      const K = M.hit, C = M.charge, Wu = K.windup, T = K.toss, I = K.impact, Bu = K.burst;
      const L = d0 + M.land, fly = M.land - Wu.duration, up = fly * T.upShare;
      const s0 = H.s, y0 = H.y, r0 = H.rot;
      const rnd = (r: readonly number[]) => r[0] + Math.random() * (r[1] - r[0]);
      // the rise began as the prize lit up on the wheel (round.ts); its blow is on the burst
      tl.call(() => winSound(p), [], 0);
      // 1. the wind-up in the cell: it ducks
      tl.to(H, { sx: Wu.sx, sy: Wu.sy, s: s0 * Wu.k, y: y0 + Wu.dy * s0, duration: Wu.duration, ease: Wu.ease }, 0);
      // 2. the toss: up and over into the middle, stretched, leaning back and swinging through, glitter behind it
      tl.to(H, { sx: T.sx, sy: T.sy, duration: up, ease: T.upEase }, Wu.duration);
      tl.to(H, { sx: 1, sy: 1, duration: fly - up, ease: T.downEase }, Wu.duration + up);
      tl.to(H, { x: CX, duration: fly, ease: T.x }, Wu.duration);
      tl.to(H, { y: Math.min(y0, this.hy) - T.rise, duration: up, ease: T.upEase }, Wu.duration);
      tl.to(H, { y: this.hy, duration: fly - up, ease: T.downEase }, Wu.duration + up);
      tl.to(H, { s: T.over, duration: fly, ease: T.sEase }, Wu.duration);
      tl.to(H, { rot: r0 * 0.5 + T.lean, duration: up, ease: T.upEase }, Wu.duration);
      tl.to(H, { rot: T.swing, duration: fly - up, ease: T.downEase }, Wu.duration + up);
      tl.call(() => void (this.trail = true), [], Wu.duration);
      // 3. it lands: squash, sparks, back with one overshoot
      tl.call(() => {
        this.trail = false;
        sparks(this.back, CX, this.hy + I.dy, I.sparks, I.power);
        if (d0 > 0) haptic("tap");
      }, [], M.land);
      tl.to(H, { sx: I.sx, sy: I.sy, duration: I.in }, M.land);
      // one tween per property at a time: two on the same one fight frame by frame, and the prize twitches
      if (d0 > 0) {
        const rest = M.land + I.in + I.settle;
        tl.to(H, { sx: 1, sy: 1, duration: I.settle, ease: I.settleEase }, M.land + I.in);
        tl.to(H, { s: 1, rot: 0, duration: I.in + I.settle, ease: I.settleEase }, M.land);
        // 4. the charge: it rises and grows faster and faster; energy streams in, rings close in on it, the light gathers
        const jk = tier === 3 ? C.jackpotK : 1, big = 1 + C.grow * jk, W0 = C.wind;
        tl.to(H, { s: big, y: this.hy - C.lift, duration: L - W0.duration - rest, ease: C.ease }, rest);
        tl.to(A, { charge: 1, duration: d0, ease: C.ease }, M.land);
        tl.to(A, { rays: C.rays, duration: d0, ease: C.ease }, M.land);
        const Sk = C.suck, n = scaled(d0 * Sk.perSecond * (tier === 3 ? Sk.jackpotK : 1)), span = d0 - Sk.startAt - Sk.endBefore;
        for (let k = 0; k < n; k++)
          tl.call(() => {
            const a = Math.random() * Math.PI * 2, r = rnd(Sk.from), life = rnd(Sk.life);
            this.back.add({ art: k % 2 ? "fx_star" : "fx_glint", x: H.x + Math.cos(a) * r, y: H.y + Math.sin(a) * r, vx: (-Math.cos(a) * r) / life, vy: (-Math.sin(a) * r) / life, g: 0, size: rnd(Sk.size), life });
          }, [], M.land + Sk.startAt + span * (k / n) ** Sk.bunch);
        // the pulse: rings close in faster and faster; each arrival kicks the prize, flares the light, throws sparks
        const Co = C.comet, Tw = C.twinkle, tn = scaled(d0 * Tw.perSecond), per = Math.max(2, scaled(Co.per));
        for (let k = 0; k < tn; k++)
          tl.call(() => this.back.add({ art: k % 3 ? "fx_star" : "fx_glint", x: CX + (Math.random() * 2 - 1) * Tw.w, y: this.hy - Tw.up + Math.random() * (Tw.up + Tw.down), vx: 0, vy: 0, g: 0, size: rnd(Tw.size), life: rnd(Tw.life), grow: Tw.grow }), [], M.land + (d0 * k) / tn);
        tl.to(A, { zoom: 1 + C.push, duration: d0, ease: C.ease }, M.land);
        const Pu = C.pulse, pn = Math.max(2, Math.round(d0 / Pu.every)), pspan = d0 - Pu.startAt;
        const psum = (1 - Pu.ratio ** pn) / (1 - Pu.ratio);
        let pt = M.land + Pu.startAt;
        for (let k = 0; k < pn; k++) {
          const dur = (pspan * Pu.ratio ** k) / psum, hit = pt + dur;
          pt = hit;
          // stars spiral in from opposite sides and reach the prize at the pulse
          const a0 = Math.random() * Math.PI * 2, dir = k % 2 ? 1 : -1;
          for (let j = 0; j < per; j++) {
            const s = new Sprite(tex("fx_star"));
            s.anchor.set(0.5);
            s.visible = false;
            this.comets$.addChild(s);
            const a = a0 + ((j + Math.random() * 0.5) * Math.PI * 2) / per;
            const c = { s, u: 0, dx: Math.cos(a) * rnd(Co.rx), dy: Math.sin(a) * rnd(Co.ry), dir: j % 2 ? 1 : -1, size: rnd(Co.size) };
            this.comets.push(c);
            // not before the prize has landed
            const c0 = Math.max(M.land, hit - Co.duration);
            tl.fromTo(c, { u: 0 }, { u: 1, duration: hit - c0, ease: Co.clock, immediateRender: false }, c0);
          }
          // the last wave arrives with the burst itself
          if (k === pn - 1) continue;
          // every wave flares the light and throws sparks; the faster they come, the shorter the flare
          const next = (pspan * Pu.ratio ** (k + 1)) / psum;
          tl.fromTo(A, { pulse: 1 }, { pulse: 0, duration: Math.min(Pu.up + Pu.down, next), ease: Pu.downEase, immediateRender: false }, hit);
          tl.call(() => {
            sparks(this.back, H.x, H.y, Pu.sparks, Pu.power);
            haptic("tick");
          }, [], hit);
          // the prize kicks with it, if the kick fits: it ends before the next one and before the prize ducks, and
          // starts once the prize has settled from its landing
          const down = Math.min(Pu.down, next - Pu.up, L - W0.duration - hit - Pu.up);
          if (down < Pu.downMin || hit < rest) continue;
          const amp = 1 + Pu.amp + (Pu.ampGrow * k) / (pn - 1);
          tl.to(H, { sx: amp, sy: amp, rot: dir * Pu.tilt, duration: Pu.up, ease: Pu.upEase }, hit);
          tl.to(H, { sx: 1, sy: 1, rot: 0, duration: down, ease: Pu.downEase }, hit + Pu.up);
        }
        // 5. it ducks before the burst
        tl.to(H, { s: big * W0.k, sx: W0.sx, sy: W0.sy, duration: W0.duration, ease: W0.ease }, L - W0.duration);
        tl.to(H, { sx: 1, sy: 1, duration: I.out, ease: I.outEase }, L);
        tl.to(H, { y: this.hy, duration: Bu.yT, ease: Bu.yEase }, L);
      } else tl.to(H, { sx: 1, sy: 1, duration: I.out, ease: I.outEase }, M.land + I.in);
      // 6. the burst: past its size, once under it, rest; the tilt kicks; the whole window punches in
      const b0 = L + (d0 > 0 ? 0 : I.in);
      tl.to(H, { s: Bu.peak + Bu.perTier * tier, duration: Bu.up, ease: Bu.upEase }, b0);
      tl.to(H, { s: Bu.back, duration: Bu.backT, ease: Bu.backEase }, b0 + Bu.up);
      tl.to(H, { s: 1, duration: Bu.rest, ease: Bu.restEase }, b0 + Bu.up + Bu.backT);
      tl.to(H, { rot: Bu.rot[0], duration: Bu.rotT[0], ease: Bu.upEase }, L);
      tl.to(H, { rot: Bu.rot[1], duration: Bu.rotT[1], ease: Bu.backEase }, L + Bu.rotT[0]);
      tl.to(H, { rot: 0, duration: Bu.rotT[2], ease: Bu.restEase }, L + Bu.rotT[0] + Bu.rotT[1]);
      const Pn = K.punch;
      tl.to(A, { zoom: 1 + (d0 > 0 ? C.push : 0) + Pn.base + G.shake * Pn.k, duration: Pn.up, ease: Pn.upEase }, L);
      tl.to(A, { zoom: 1, duration: Pn.down, ease: Pn.downEase }, L + Pn.up);
      tl.call(() => void this.loops.push(gsap.to(H, { sx: K.pulse.k, sy: K.pulse.k, duration: K.pulse.duration, ease: K.pulse.ease, yoyo: true, repeat: -1 })), [], L + K.pulse.after);
      tl.to(A, { rays: G.rays, raysS: tier === 3 ? K.rays.jackpotS : G.raysS, duration: tier === 3 ? K.rays.jackpotDuration : K.rays.duration, ease: tier === 3 ? K.rays.jackpotEase : K.rays.ease }, d0 > 0 ? L : d0 + K.rays.at);
      tl.to(A, { charge: tier === 3 ? K.charge.jackpot : 0, duration: K.charge.duration }, L);
      tl.fromTo(A, { flash: G.flash }, { flash: 0, duration: K.flash.base + tier * K.flash.perTier, ease: K.flash.ease, immediateRender: false }, L);
      tl.call(() => {
        award(p.kind === "stars" ? p.n : 0, p.rarity, p.kind === "video" ? p.n : 0);
        haptic("win");
        this.callT = this.t0;
        fountain(this.back, CX, this.hy + Lay.fountainDy, G.coins, tier ? K.coinsK.tier : K.coinsK.plain);
        sparks(this.front, CX, this.hy, K.stars.base + K.stars.n * tier, K.stars.power[tier ? 1 : 0]);
      }, [], L);
      if (G.confetti) tl.call(() => confetti(this.front, Lay.stageW, Lay.confettiY, G.confetti), [], L + K.confettiAt);
      const S = K.salvo;
      for (let k = 0; k < G.salvo; k++) {
        const at = L + S.at + k * (tier === 3 ? S.step.jackpot : S.step.plain);
        // (the first goes with the burst itself, the last with the number's last blow)
        if (k && k < G.salvo - 1) cue(tl, "salvo", at, 1, SN.salvo[k % SN.salvo.length]);
        tl.call(() => {
          fountain(this.back, CX, this.hy + Lay.fountainDy, S.fountain);
          confetti(this.front, Lay.stageW, Lay.confettiY, S.confetti);
          firework(this.front, S.firework.x + Math.random() * S.firework.xSpan, S.firework.y + Math.random() * S.firework.ySpan);
          A.flash = S.flash;
          gsap.to(A, { flash: 0, ...S.flashOut });
        }, [], at);
      }
      tl.to(H, { float: K.float.value, duration: K.float.duration }, K.float.at + d0);
    }
    // words
    const RB = M.ribbon;
    const t0 = (this.miss ? RB.at.miss : RB.at.hit) + d0;
    const R = this.ribbon;
    tl.fromTo(R, { alpha: 0 }, { alpha: 1, ...RB.fade }, t0);
    if (this.shade) tl.to(this.shade, { alpha: Lay.shade.alpha, ...RB.fade }, t0);
    tl.fromTo(R.scale, { ...RB.scaleFrom }, { ...W.rest, ...RB.fade }, t0);
    tl.fromTo(R, { y: this.ribbonY - Lay.ribbon.rise }, { y: this.ribbonY, ...RB.drop }, t0);
    tl.fromTo(R, { tailK: 0 }, { tailK: 1, duration: RB.tail.duration, ease: RB.tail.ease }, t0 + RB.tail.at);
    tl.fromTo(R, { starK: 0 }, { starK: 1, duration: RB.star.duration, ease: RB.star.ease }, t0 + RB.star.at);
    tl.add(stamp(R.title), t0 + RB.stampAt);
    let tD = t0, last = t0;
    if (this.value) {
      const v = this.value;
      const V = M.value;
      tl.to(v, { alpha: 1, duration: V.fade.duration }, t0 + V.fade.at);
      last = lettersLook.slam.row.duration + (t0 + (p.kind === "discount" ? V.slamAt : V.count.at + (p.n > 1 ? G.count : V.count.single)));
      cue(tl, tier > 1 ? "crown" : "slam", last, SN.slam[tier] * prizeLevel(p, tier));
      if (p.kind === "discount") tl.add(slam(v, Lay.slamMax), t0 + V.slamAt);
      else {
        tl.fromTo(v.scale, { x: V.pop.from, y: V.pop.from }, { ...W.rest, duration: V.pop.duration, ease: V.pop.ease }, t0 + V.pop.at);
        const c = { n: 0 };
        let shown = -1, ticked = 0;
        const n = p.n;
        tl.to(c, {
          n, duration: n > 1 ? G.count : V.count.single, ease: V.count.ease,
          onUpdate: () => {
            const k = stepOf(p.n, c.n);
            if (k !== shown) {
              shown = k;
              v.say(valueText(p, k), undefined, k === n);
              if (tl.time() - ticked > SN.tick.every * tl.timeScale() && k < n) {
                ticked = tl.time();
                sfx("count", 0, SN.tick.level, 1 + SN.tick.higher * (k / n));
              }
              gsap.fromTo(v.scale, { x: V.step.from, y: V.step.from }, { ...W.rest, duration: V.step.duration });
            }
          },
          onComplete: () => {
            v.say(valueText(p, n), undefined, true);
            slam(v, Lay.slamMax);
            haptic("press");
            A.flash = Math.max(A.flash, V.done.flash);
            gsap.to(A, { flash: 0, duration: V.done.flashOut });
          },
        }, t0 + V.count.at);
        tD = t0 + Math.max(0, V.count.at + (n > 1 ? G.count : V.count.single) + V.wait.tail - V.wait.drop);
      }
      tl.call(() => void (this.valueLight = new Sheen(this.t0 + sheenLook.word).word(v)), [], tD + V.lightAt);
    } else tD = t0 + G.hold;
    const lines = (this.body as Container & { lines?: Container[] }).lines ?? [];
    const LN = M.lines;
    lines.forEach((l, i) => {
      tl.fromTo(l, { alpha: 0 }, { alpha: 1, ...LN.fade }, tD + LN.at + i * LN.step);
      tl.fromTo(l, { y: l.y + LN.rise }, { y: l.y, ...LN.fade }, tD + LN.at + i * LN.step);
    });
    if (this.disc) {
      const E = W.discount.enter;
      this.disc.enterOrn(tl, tD);
      this.disc.later.forEach((c, i) => tl.fromTo(c, { alpha: 0 }, { alpha: 1, duration: E.fade.duration }, tD + E.fade.at + i * E.fade.step));
      tl.call(() => this.disc?.cue(), [], tD + E.price.at);
    }
    const BT = M.buttons;
    // the music answers the last blow; after a miss it calls together with the button
    tl.call(() => musicUnder(this.miss ? "rest" : "win"), [], this.miss ? tD + BT.at : last + SN.rises);
    this.buttons.forEach((b, i) => {
      tl.fromTo(b, { alpha: 0 }, { alpha: 1, ...BT.fade }, tD + BT.at + i * BT.step);
      tl.fromTo(b.scale, { x: BT.pop.from, y: BT.pop.from }, { ...W.rest, duration: BT.pop.duration, ease: BT.pop.ease }, tD + BT.at + i * BT.step);
    });
    const x = this.body.children.find((c) => c.label === "close");
    if (x) {
      const X = M.close;
      tl.fromTo(x, { alpha: 0, rotation: X.from.rotation }, { alpha: 1, rotation: 0, duration: X.duration, ease: X.ease }, tD + X.at);
      tl.fromTo(x.scale, { x: X.from.scale, y: X.from.scale }, { ...W.rest, duration: X.duration, ease: X.ease }, tD + X.at);
    }
    if (tier === 3) {
      const F = M.fireworks;
      const fire = () => {
        if (this.done) return;
        firework(this.front, F.x + Math.random() * F.xSpan, F.y + Math.random() * F.ySpan);
        this.loops.push(gsap.delayedCall(F.gap + Math.random() * F.span, fire));
      };
      this.loops.push(gsap.delayedCall(d0 + F.first, fire));
      // the jackpot's own show: paper cannons from the corners, a popper under the prize, coloured fireworks, paper rain
      const J = M.jackpot, L = d0 + M.land, CN = J.cannons, SV = J.salvos, RN = J.rain;
      const rnd = (r: readonly number[]) => r[0] + Math.random() * (r[1] - r[0]);
      // half of the screen's width on the stage: a wide screen shows more than the stage
      const half = Math.max(Lay.stageW, this.screenW / this.stage) / 2;
      for (const [at, n, power] of CN.volleys)
        tl.call(() => {
          // behind the prize and the words: they stay readable through the paper
          cannon(this.back, CX - half - CN.inset, CN.y, CN.angle, n, power);
          cannon(this.back, CX + half + CN.inset, CN.y, -Math.PI - CN.angle, n, power);
        }, [], L + at);
      tl.call(() => popper(this.back, CX, this.hy + J.popper.dy, J.popper.w, J.popper.n), [], L);
      for (let k = 0; k < SV.n; k++)
        tl.call(() => salvo(this.back, SV.x + Math.random() * SV.xSpan, SV.y + Math.random() * SV.ySpan, SV.pieces, palette[SV.colors[k % SV.colors.length]], "sk_streak"), [], L + SV.at + k * SV.step);
      const papers = ["c0", "c1", "c2", "c3", "c4", "c5"] as ArtName[];
      const rn = scaled(RN.n);
      for (let k = 0; k < rn; k++)
        tl.call(() => this.front.add({ art: papers[k % papers.length], x: CX + (Math.random() * 2 - 1) * half, y: RN.y, vx: (Math.random() * 2 - 1) * RN.vx, vy: rnd(RN.vy), g: RN.g, drag: RN.drag, size: rnd(RN.size), life: RN.life, vf: rnd(RN.flip), flipY: true, sway: rnd(RN.sway) }), [], L + RN.at + (RN.time * k) / rn);
    }
  }

  /** the entrance timeline (the effects lab plays it faster, slower or scrubs it) */
  get timeline(): gsap.core.Timeline {
    return this.tl;
  }

  /** The window only waits for a tap: its entrance and its prize's own show are over, the next screen's pieces are made, nothing flies */
  private still = (): boolean =>
    !this.done && this.tl.progress() === 1 && !this.next.length && this.back.count === 0 && this.front.count === 0 && (this.miss || this.t0 - this.callT > W.fx.period.hit);

  update(dt: number, t: number): void {
    this.t0 = t / 1000;
    const tt = this.t0;
    const A = this.A, H = this.H;
    const F = W.fx;
    if (this.next.length && this.tl.progress() === 1) runAhead(this.next);
    const size = F.raySize * A.raysS * (1 + F.raySway.amp * Math.sin(tt * F.raySway.speed));
    this.raysA.rotation = F.rayRotA * tt;
    this.raysB.rotation = F.rayRotB * tt;
    this.raysA.width = this.raysA.height = size;
    this.raysB.width = this.raysB.height = size * F.rayBK;
    this.raysA.alpha = F.rayAlphaA * A.rays;
    this.raysB.alpha = F.rayAlphaB * A.rays;
    this.core.visible = A.charge > LK.update.k1;
    const PU = W.motion.charge.pulse;
    this.core.width = this.core.height = (F.core.base + F.core.gain * A.charge) * (1 + PU.core * A.pulse);
    this.core.alpha = Math.min(1, A.charge * (F.core.alpha + F.core.pulse * Math.sin(tt * F.core.speed)) + PU.glow * A.pulse);
    this.flashS.alpha = Math.min(1, A.flash * F.flashK);
    this.flashS.visible = this.flashS.alpha > LK.update.k2;
    // the prize, alive: called again every 3.4 s
    const P = this.hero;
    P.begin();
    P.alpha = H.a;
    P.save();
    P.translate(H.x, H.y + H.float * Math.sin(tt * F.float.speed) * F.float.y);
    P.rotate(H.rot + H.float * Math.sin(tt * F.float.speed) * F.float.tilt);
    const rig = rigOf(this.info.prize);
    const { hk, yo } = heroFit(rig);
    P.scale(H.s * H.sx * hk, H.s * H.sy * hk);
    P.translate(0, yo);
    const period = F.period.miss;
    // a win's prize plays its own show once, at the burst (it played again every 3.4 s: owner 2026-12-19, «дёргается»)
    const tau = this.miss ? tt % period : this.callT ? tt - this.callT : LK.update.k3;
    drawRig(P, rig, tau, 1, tt, this.fine);
    P.restore();
    P.end();
    const TR = W.motion.hit.trail;
    // `perSecond` counts seconds, `dt` is in ms: taken as it was, the trails filled the emitter to its limit and the coins found no room
    this.trailN = this.trail ? this.trailN + (dt / 1000) * scaled(TR.perSecond) : 0;
    for (; this.trailN >= 1; this.trailN--)
      this.back.add({ art: this.frames % 4 ? "fx_glint" : "fx_star", x: H.x, y: H.y, vx: (Math.random() - 0.5) * TR.drift, vy: (Math.random() - 0.5) * TR.drift, g: TR.g, size: TR.size[0] + Math.random() * (TR.size[1] - TR.size[0]), life: TR.life });
    // the charge: the star of light behind the prize, the stars spiralling in
    const CH = W.motion.charge, FL = CH.flare, CO = CH.comet;
    this.flare.visible = A.charge > LK.update.k1;
    this.flare.position.set(H.x, H.y);
    this.flare.rotation = tt * FL.speed;
    this.flare.width = this.flare.height = FL.size * A.charge * (1 + FL.kick * A.pulse);
    this.flare.alpha = Math.min(1, A.charge * FL.early) * FL.alpha;
    this.cometN += (dt / 1000) * scaled(CO.trail.perSecond);
    const cometN = Math.floor(this.cometN);
    this.cometN -= cometN;
    for (const c of this.comets) {
      const on = c.u > 0 && c.u < 1;
      c.s.visible = on;
      if (!on) continue;
      // pops up, hangs backing away a touch, then dashes straight into the prize
      const pop = Math.min(1, c.u / CO.pop), back = 1 + (CO.over + 1) * (pop - 1) ** 3 + CO.over * (pop - 1) ** 2;
      const v = Math.max(0, (c.u - CO.hold) / (1 - CO.hold)), e = v ** CO.dash;
      const far = (1 + CO.recoil * Math.min(1, c.u / CO.hold)) * (1 - e);
      c.s.position.set(H.x + c.dx * far, H.y + c.dy * far);
      c.s.width = c.s.height = c.size * back * (1 - (1 - CO.shrink) * e);
      c.s.rotation = c.dir * (tt * CO.spin + e * CO.dashSpin);
      for (let k = v > 0 ? cometN : 0; k > 0; k--)
        this.back.add({ art: "fx_glint", x: c.s.x, y: c.s.y, vx: (Math.random() - 0.5) * CO.trail.drift, vy: (Math.random() - 0.5) * CO.trail.drift, g: 0, size: CO.trail.size[0] + Math.random() * (CO.trail.size[1] - CO.trail.size[0]), life: CO.trail.life });
    }
    this.frames++;
    this.root.scale.set(A.zoom);
    this.root.position.set(CX * (1 - A.zoom), this.hy * (1 - A.zoom));
    this.back.step(dt);
    this.front.step(dt);
    this.ribbon.update(tt);
    for (const b of this.buttons) b.update(tt);
    this.disc?.update(tt);
    this.valueLight?.tick(tt);
  }

  close(a: WinAction): void {
    if (this.done) return;
    this.done = true;
    endShow(a === "again");
    this.disc?.dispose();
    this.tl.kill();
    this.loops.forEach((l) => l.kill());
    const out = gsap.timeline({ onComplete: () => this.resolve(a) });
    const O = W.motion.out;
    out.to(this.body, { alpha: 0, y: O.body.y, duration: O.body.duration, ease: O.body.ease }, 0);
    out.to(this.ribbon, { y: O.ribbon.y, alpha: 0, duration: O.ribbon.duration, ease: O.ribbon.ease }, O.ribbon.at);
    out.to(this.H, { s: this.H.s * O.hero.k, a: 0, duration: O.hero.duration, ease: O.hero.ease }, O.hero.at);
    out.to(this.A, { rays: 0, raysS: O.rays.s, duration: O.rays.duration, ease: O.rays.ease }, O.rays.at);
    out.to(this.root, { alpha: 0, duration: O.root.duration }, O.root.at);
    // «ОТКРЫТЬ СУНДУК»: the dark stays, the chest's shade comes over it and only then is the window taken down
    // (owner 2026-12-19: the wheel flashed between the window and the chest)
    if (a !== "open") out.to(this.dark, { alpha: 0, duration: O.dark.duration, ease: O.dark.ease }, O.dark.at);
  }

  dispose(): void {
    this.gone = true;
    this.next = [];
    this.freeNext?.();
    this.freeNext = null;
    freeWords?.();
    freeWords = null;
    this.disc?.dispose();
    for (const s of this.stops) s();
    this.tl.kill();
    this.loops.forEach((l) => l.kill());
    this.root.destroy({ children: true, context: true });
    this.dark.destroy();
  }
  get size(): { w: number; h: number } {
    return { w: this.screenW, h: this.screenH };
  }
}

/** how much finer than the wheel's the window's prize is baked: as big as it stands there on a stage drawn at `stage` */
const heroFine = (p: Prize, stage: number): number => fineStep(rigScale[rigOf(p)] * heroFit(rigOf(p)).hk * stage);
/** a discount that comes as the sale's three chests (no coupon) */
const isSale = (p: Prize): boolean => p.kind === "discount" && !p.coupon;
/** the ribbon's word */
const titleOf = (p: Prize): string => p.kind === "empty" ? tr("win.missTitle") : p.kind === "discount" ? tr("win.discountTitle") : p.kind === "stars" ? tr(p.n >= JACKPOT ? "win.jackpot" : "win.starsTitle") : p.kind === "video" ? tr("win.titleVideo") : tr("win.titleTries");
/** the lit button under the prize; on a small window it grows with its word (one share of the word to the glass at every size) */
function mainButton(info: WinInfo, stage: number, onTap: () => void, sound: Sfx = "tap"): LampButton {
  const p = info.prize, BT = W.layout.button, bk = letterSize("btn", stage) / letterSize("btn");
  const word = p.kind === "video" ? tr("win.open") : isSale(p) ? tr("win.saleOpen") : p.kind === "discount" ? tr("win.buy") : info.againPrice ? tr("win.againFor", { price: num(info.againPrice) }) : info.words?.again ?? tr("win.again");
  return priceLamp(word, BT.w * bk, { onTap, sound, short: p.kind === "video" ? tr("win.open.short") : isSale(p) ? tr("win.saleOpen.short") : undefined, shown: stage });
}
/** how the prize's value is drawn */
const VALUE = { role: "win", fit: W.layout.valueFit, letters: true } as const;
/** the value at the count's number `n`: only the last one flashes (`slam`), so only it has a glowing twin */
const valueAt = (p: Prize, n: number): { text: string; hot: boolean } => ({ text: valueText(p, n), hot: n === p.n });
/** the number the window opens with */
const firstOf = (p: Prize): number => (p.kind === "discount" ? p.n : stepOf(p.n, 0));
function valueText(p: Prize, n: number): string {
  switch (p.kind) {
    case "video": return tr("win.valueVideos", { n });
    case "ticket": return tr("win.valueTries", { n });
    case "stars": return tr("win.valueStars", { n });
    case "discount": return tr("win.valueDiscount", { n: p.n });
    default: return "";
  }
}
/** «Всего звёзд: 45» as one centred row: the words, the number in gold, the prize's icon after it (plain words right to left) */
function totalRow(info: WinInfo, shown: number): Container {
  const tries = info.prize.kind === "ticket", key = tries ? "win.triesTotal" : "win.starsTotal", icon = tries ? "tk_body" : "rb_star", n = info.total ?? info.prize.n;
  const T = W.layout.total;
  const c = new Container({ label: "total" });
  const value = num(n), text = tr(key, { n: value });
  const at = text.lastIndexOf(value);
  if (isRtlText(text) || at < 0) {
    c.addChild(label(text, "text", { align: "center", shown }));
    return c;
  }
  const before = label(text.slice(0, at).trim(), "text", { shown });
  const ic = pic(icon, T.icon);
  const big = new Sticker({ text: value, role: "numS", shown });
  const after = text.slice(at + value.length).trim();
  const tail = after ? label(after, "text", { shown }) : null;
  const parts: [Container, number][] = [[before, before.textWidth], [big, big.textWidth], [ic, T.icon], ...(tail ? [[tail, tail.textWidth] as [Container, number]] : [])];
  let x = -(parts.reduce((a, [, w]) => a + w, 0) + T.gap * (parts.length - 1)) / 2;
  for (const [p, w] of parts) {
    // the icon and the sticker are centred on their own middle (a sticker's picture has room for its outline)
    p.x = p === ic || p === big ? x + w / 2 : x;
    x += w + T.gap;
    c.addChild(p);
  }
  return c;
}
/** The window's costly pieces (its letters, its glass, its rays), each drawn once and kept: a game that knows its end early
 *  makes them one by one while nothing moves, so the window itself opens without a pause. Needs the win bundle. */
export function winAhead(info: WinInfo, stage: number): (() => void)[] {
  const p = info.prize, gone = (c: Container) => c.destroy({ children: true, context: true });
  return [
    () => warm([roundRays(raysArt[toneOf(p)]).source]), () => warm([roundRays("winrays").source]),
    ...fineSteps(rigOf(p), heroFine(p, stage)),
    () => (keepWords(), gone(new Ribbon(titleOf(p), toneOf(p), 1, stage, true))), () => warm(wideSources()),
    ...(p.kind === "empty" ? [] : [() => gone(new Sticker({ ...VALUE, ...valueAt(p, firstOf(p)), shown: stage })), () => warm(wideSources())]),
    ...(p.kind === "video" || isSale(p) ? [() => gone(label(tr(p.kind === "video" ? "win.videosWait" : "win.saleWait"), "good", { shown: stage }))] : [() => gone(sharpPic("cx_base", W.layout.close.base)), () => gone(sharpPic("cx_x", W.layout.close.cross))]),
    ...(p.kind === "ticket" || p.kind === "stars" ? [() => gone(totalRow(info, stage))] : []),
    ...(p.kind === "empty" ? [() => gone(label(tr("win.missLine"), "hot", { align: "center", wrap: W.layout.missWrap, shown: stage })), () => gone(label(tr("win.triesLeft", { n: num(getWallet().tries) }), "text", { align: "center", shown: stage }))] : []),
    () => gone(mainButton(info, stage, () => {})), () => warm(wideSources()),
  ];
}

let stopDuring: (() => void) | null = null;
/** The window's title and numbers, too wide for the atlas, are kept from the piece that draws them ahead till the window is taken down */
let freeWords: (() => void) | null = null;
const keepWords = (): void => void (freeWords ??= holdWide());
/** The pieces of the window that ends this spin, made while the wheel turns: made all at once they stopped the picture at the best
 *  moment, the wheel's stop (250 ms on a slow phone). One now and then: a turning wheel hides one late frame, not a row of them. */
export async function winDuring(info: WinInfo, stage: number, owner: string): Promise<void> {
  await acquire("win", owner, undefined, true);
  stopDuring?.();
  const q = winAhead(info, stage);
  let n = 0;
  stopDuring = onFrame(() => {
    if (++n % 12 /* not-look: frames between two pieces */) return;
    runAhead(q, 0);
    if (!q.length) stopDuring?.();
  });
}

/** The numbers a count-up to n shows: every one up to 12, then 12 even steps (so a big prize counts as fast). */
const countSteps = (n: number): number[] => (n <= LK.countSteps.k3 ? Array.from({ length: n + 1 }, (_, i) => i) : Array.from({ length: LK.countSteps.k2 }, (_, i) => Math.round((n * i) / LK.countSteps.k1)));
/** never «+0 ЗВЁЗД»: the count starts at its first number above nothing (nor is a «0» drawn ahead that no one ever sees) */
const shownSteps = (n: number): number[] => countSteps(n).filter((v) => v > 0);
const stepOf = (n: number, x: number): number => {
  const st = shownSteps(n);
  let k = st[0];
  for (const v of st) if (v <= x + 0.5) k = v;
  return k;
};

// the ray pictures are square: their corners are faded out once (old: radial mask black to 55 %, clear at 97 %)
const rayCache = new Map<string, Texture>();
function roundRays(name: ArtName): Texture {
  let t = rayCache.get(name);
  if (t) return t;
  // never finer than the picture itself (Low and Lite load it at 1x): the pixels over that were only memory
  const S = Math.min(LK.if.k1, pixelsOf(name));
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  blit(c, name, 0, 0, S, S);
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba("black", 1));
  g.addColorStop(LK.blit.k1, rgba("black", 1));
  g.addColorStop(LK.blit.k2, rgba("black", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  t = new Texture({ source: canvasSource(cv) });
  rayCache.set(name, t);
  return t;
}
/** The lights behind the prizes shown so far: a game takes them off the graphics card as it goes, the next win's puts them back ahead (`winAhead`) */
export const winLights = (): TextureSource[] => [...rayCache.values()].map((t) => t.source);
