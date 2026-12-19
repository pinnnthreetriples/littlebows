// The win window (old win.js + win/*): a dark room, turning rays in the prize's tone, the prize itself (the same rig as
// on the wheel, alive), the ribbon with the rarity word, the value counting up, the lines, the buttons, coins and
// confetti by grade. Laid out on the 390 × 700 game stage; the dark covers the whole screen.
import gsap from "gsap";
import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { grade, raysArt, rigOf, toneOf, type Prize } from "../../design/catalog";
import { ease, grid, palette, rgba } from "../../design/tokens";
import { homeLook } from "../../design/parts/home";
import { haptic } from "../../core/telegram";
import { glow, ring as ringTex } from "../../fx/textures";
import { confetti, Emitter, firework, fountain, puff } from "../../fx/particles";
import { blit, Painter } from "../../ui/pixi/painter";
import { Ribbon } from "../../ui/pixi/ribbon";
import { StarLine } from "../../ui/pixi/starLine";
import { isRtlText, letterSize, Sticker, warmStickers } from "../../ui/pixi/sticker";
import { plate } from "../../ui/pixi/frames";
import { onFrame } from "../../core/loop";
import { LampButton } from "../../ui/pixi/lampButton";
import { label, pic, pressable, sharpPic } from "../../ui/pixi/kit";
import { shine, slam, stamp } from "../../ui/pixi/letters";
import { getWallet } from "../../services/game";
import { num, t as tr } from "../../services/i18n";
import { drawRig } from "./rigs";
import { DiscountRows, ornament } from "./discount";
import { winLook as W } from "../../design/parts/win";
const LK = W.draw;

export type WinAction = "again" | "open" | "buy" | "close";
const CX: number = W.layout.cx;

/** `room`: the secret room's window, whose spins are paid with keys, not tries (its miss counts no tries) */
/** `words`: another game's own words for playing again (the wheel's say «spin») */
export interface WinInfo { prize: Prize; total?: number; againPrice?: number; room?: boolean; words?: { again: string } }

export class WinWindow {
  readonly dark = new Graphics();
  readonly root = new Container({ label: "win" });
  private raysA = new Sprite();
  private raysB = new Sprite();
  private rings: { s: Sprite; p: number }[] = [];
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
  private tl = gsap.timeline();
  private loops: gsap.core.Animation[] = [];
  private stops: (() => void)[] = [];
  private A = { rays: 0, raysS: LK.WinWindow.k1, flash: 0, charge: 0, dark: 0 };
  /** the prize's centre: short windows (tries, stars, a miss) stand lower, towards the middle */
  private hy: number = W.layout.hy;
  private H = { x: CX, y: W.layout.hy as number, s: 1, sx: 1, sy: 1, rot: 0, float: 0, a: 1 };
  private t0 = 0;
  private callT = 0;
  private done = false;
  private resolve!: (a: WinAction) => void;
  readonly result: Promise<WinAction>;
  private tier: number;
  /** the ribbon's resting y on the stage (lower on a small screen: clear of the back arrow and the cross) */
  private ribbonY: number = W.layout.ribbon.y;
  private miss: boolean;

  /** `stage`: the scale the 390 × 700 stage is drawn at (under 1 on a small window: the small lines grow back to
   *  legible.px on the screen) */
  constructor(private info: WinInfo, private screenW: number, private screenH: number, from: { x: number; y: number; s: number }, private stage = 1) {
    this.result = new Promise((r) => (this.resolve = r));
    const p = info.prize;
    this.miss = p.kind === "empty";
    const DR = W.layout.drop;
    const top = Math.max(0, this.screenH - homeLook.comp.stageH * this.stage) / 2;
    this.ribbonY = Math.max(W.layout.ribbon.y, (W.layout.ribbon.clear - top) / this.stage);
    // a miss's box (and its butterfly) goes down with the lowered ribbon
    this.hy += this.miss ? DR.miss + this.ribbonY - W.layout.ribbon.y : p.kind === "ticket" ? DR.ticket : p.kind === "stars" ? DR.stars : 0;
    this.tier = this.miss ? 0 : p.rarity;
    const G = grade[this.tier];
    const tone = toneOf(p);
    // dark room
    this.dark.rect(W.layout.darkFrom, W.layout.darkFrom, W.layout.darkSize, W.layout.darkSize).fill({ color: palette.ink6, alpha: W.layout.darkAlpha });
    this.dark.alpha = 0;
    this.dark.eventMode = "static";
    this.dark.on("pointertap", () => this.tl.progress() < 1 && this.tl.timeScale(W.fx.skipSpeed));
    // rays
    for (const [s, art, a] of [[this.raysA, raysArt[tone], W.fx.rayAlphaA], [this.raysB, "winrays", W.fx.rayAlphaB]] as const) {
      s.texture = roundRays(art);
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(CX, this.hy);
      s.alpha = 0;
      s.label = String(a);
    }
    for (let k = 0; k < G.rings; k++) {
      const s = new Sprite(ringTex());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(CX, this.hy);
      s.visible = false;
      this.rings.push({ s, p: 0 });
    }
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
    this.ribbon = new Ribbon(titleOf(p), tone);
    this.ribbon.position.set(W.layout.ribbon.x, this.ribbonY);
    this.ribbon.alpha = 0;
    // body: value, name, lines, buttons
    this.buildBody();
    this.root.addChild(this.raysA, this.raysB, ...this.rings.map((r) => r.s), this.core, this.back, ...(this.shade ? [this.shade] : []), this.heroN, this.heroG, this.ribbon, this.body, this.front, this.flashS);
    // hero starts where the prize was on the wheel
    this.H.x = from.x;
    this.H.y = from.y;
    this.H.s = from.s;
    this.entrance();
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
      const text = this.valueText(p.kind === "discount" ? p.n : 0);
      const vo = { role: "win", fit: W.layout.valueFit, letters: true, hot: true } as const;
      this.value = add(new Sticker({ text, ...vo }), W.layout.valueH);
      this.value.alpha = 0;
      // the count-up's numbers are drawn ahead, one per frame, while the window charges
      if (p.kind !== "discount") {
        const ks = [...new Set(countSteps(p.n))];
        this.stops.push(warmStickers(vo, ks.map((k) => this.valueText(k)), onFrame));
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
      lines.push(add(this.totalRow("win.triesTotal", "tk_body", this.info.total ?? p.n), W.layout.lineH));
    } else if (p.kind === "stars") {
      lines.push(add(this.totalRow("win.starsTotal", "rb_star", this.info.total ?? p.n), W.layout.lineH));
    } else if (p.kind === "discount") {
      // the old window: «-20%», the divider, «Сгорит через», «СКОЛЬКО ВИДЕО?», 1 / 3 / 5 / 10, the prices, КУПИТЬ
      const d = (this.disc = new DiscountRows(p.n, this.stage));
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
      }
    }
    lines.forEach((l) => (l.alpha = 0));
    y += W.layout.afterLines;
    // buttons
    const act: WinAction = p.kind === "video" ? "open" : p.kind === "discount" ? "buy" : "again";
    // on a small window the button grows with its word (one share of the word to the glass at every size)
    const b = mainButton(this.info, this.stage, () => this.close(act));
    // never lower than the grid margin above the screen's bottom edge: the stage is scaled by `stage`, so the margin is its px / scale,
    // and a stage that fits the screen with room to spare (a tall screen) leaves that room below it
    const gap = Math.max(0, this.screenH - homeLook.comp.stageH * this.stage) / 2;
    const edge = (this.screenW < grid.narrowBelow ? grid.marginNarrow : grid.margin) / this.stage - gap / this.stage;
    b.position.set(CX, Math.min(p.kind === "discount" ? W.discount.y.button : this.miss ? W.layout.miss.buttonY : Math.max(W.layout.button.y, y + b.h / 2), homeLook.comp.stageH - edge - b.getLocalBounds().maxY));
    b.alpha = 0;
    this.buttons.push(b);
    this.body.addChild(b);
    // close cross (top right of the stage)
    if (p.kind !== "video") {
      const x = new Container({ label: "close" });
      const base = sharpPic("cx_base", W.layout.close.base);
      const cross = sharpPic("cx_x", W.layout.close.cross);
      x.addChild(base, cross);
      x.position.set(W.layout.stageW - W.layout.close.inset - W.layout.close.half, W.layout.close.top + W.layout.close.half);
      x.alpha = 0;
      pressable(x, () => this.close("close"), { hit: { x: -W.layout.close.half, y: -W.layout.close.half, w: W.layout.close.hit, h: W.layout.close.hit } });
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

  /** «Всего звёзд: 45» as one centred row: the words, the number in gold, the prize's icon after it (plain words right to left) */
  private totalRow(key: "win.starsTotal" | "win.triesTotal", icon: ArtName, n: number): Container {
    const T = W.layout.total;
    const c = new Container({ label: "total" });
    const value = num(n), text = tr(key, { n: value });
    const at = text.lastIndexOf(value);
    if (isRtlText(text) || at < 0) {
      c.addChild(label(text, "text", { align: "center", shown: this.stage }));
      return c;
    }
    const before = label(text.slice(0, at).trim(), "text", { shown: this.stage });
    const ic = pic(icon, T.icon);
    const big = new Sticker({ text: value, role: "numS", shown: this.stage });
    const after = text.slice(at + value.length).trim();
    const tail = after ? label(after, "text", { shown: this.stage }) : null;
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

  private valueText(n: number): string {
    const p = this.info.prize;
    switch (p.kind) {
      case "video": return tr("win.valueVideos", { n });
      case "ticket": return tr("win.valueTries", { n });
      case "stars": return tr("win.valueStars", { n });
      case "discount": return tr("win.valueDiscount", { n: p.n });
      default: return "";
    }
  }

  private entrance(): void {
    const G = grade[this.tier];
    const p = this.info.prize;
    const tier = this.tier;
    const d0 = this.miss ? 0 : G.charge;
    const tl = this.tl;
    const H = this.H, A = this.A;
    const M = W.motion, Lay = W.layout;
    tl.to(this.dark, { ...M.dark }, 0);
    if (this.miss) {
      const K = M.miss;
      H.x = CX;
      H.y = Lay.missStart.y;
      H.s = Lay.missStart.s;
      tl.to(H, { y: this.hy, duration: K.drop.duration, ease: K.drop.ease }, K.drop.at);
      tl.fromTo(H, { rot: K.tilt.from }, { rot: 0, duration: K.tilt.duration, ease: K.tilt.ease }, K.tilt.at);
      tl.fromTo(H, { sx: K.squash.sx, sy: K.squash.sy }, { sx: 1, sy: 1, duration: K.squash.duration, ease: K.squash.ease }, K.squash.at);
      tl.call(() => {
        puff(this.front, CX, this.hy + Lay.puffDy);
        haptic("error");
      }, [], K.puffAt);
      tl.to(H, { float: K.float.value, duration: K.float.duration }, K.float.at);
      // no light behind the empty box (old reveal.js drop(): the rays stay at 0 for a miss)
    } else {
      const K = M.hit, C = M.charge;
      if (d0 > 0) {
        tl.to(H, { s: H.s * (C.grow.base + C.grow.step * (tier === 3 ? C.grow.jackpotK : 1)), duration: d0, ease: ease.in }, 0);
        tl.to(A, { charge: 1, duration: d0, ease: ease.in }, 0);
        tl.to(H, { rot: C.shake.rot, duration: C.shake.duration, yoyo: true, repeat: 2 * Math.round(d0 / C.shake.period) - 1, ease: ease.wave }, 0);
      }
      const L = d0 + M.land;
      tl.to(H, { s: H.s * K.squeeze.s, duration: K.squeeze.duration, ease: K.squeeze.ease }, d0);
      tl.to(H, { x: CX, duration: K.toX.duration, ease: K.toX.ease }, d0 + K.toX.at);
      tl.to(H, { y: this.hy, duration: K.toY.duration, ease: K.toY.ease }, d0 + K.toY.at);
      tl.to(H, { s: K.grow.base + K.grow.perTier * tier, duration: K.grow.duration, ease: K.grow.ease }, d0 + K.grow.at);
      tl.fromTo(H, { rot: K.tilt.from }, { rot: 0, duration: K.tilt.duration, ease: K.tilt.ease }, d0 + K.tilt.at);
      tl.to(H, { s: 1, duration: K.settle.duration, ease: K.settle.ease }, d0 + K.settle.at);
      tl.fromTo(H, { sx: K.squash.sx, sy: K.squash.sy }, { sx: 1, sy: 1, duration: K.squash.duration, ease: K.squash.ease }, L);
      tl.to(A, { rays: G.rays, raysS: tier === 3 ? K.rays.jackpotS : G.raysS, duration: tier === 3 ? K.rays.jackpotDuration : K.rays.duration, ease: tier === 3 ? K.rays.jackpotEase : K.rays.ease }, d0 + K.rays.at);
      tl.to(A, { charge: tier === 3 ? K.charge.jackpot : 0, duration: K.charge.duration }, L);
      tl.fromTo(A, { flash: G.flash }, { flash: 0, duration: K.flash.base + tier * K.flash.perTier, ease: K.flash.ease }, L);
      tl.call(() => {
        haptic("win");
        this.callT = this.t0;
        this.rings.forEach((r, k) => {
          r.s.visible = true;
          gsap.fromTo(r, { p: 0 }, { p: 1, duration: K.rings.duration + k * K.rings.step, delay: k * K.rings.step, ease: K.rings.ease, onComplete: () => void (r.s.visible = false) });
        });
        fountain(this.back, CX, this.hy + Lay.fountainDy, G.coins, tier ? K.coinsK.tier : K.coinsK.plain);
      }, [], L);
      if (G.confetti) tl.call(() => confetti(this.front, Lay.stageW, Lay.confettiY, G.confetti), [], L + K.confettiAt);
      const S = K.salvo;
      for (let k = 0; k < G.salvo; k++)
        tl.call(() => {
          fountain(this.back, CX, this.hy + Lay.fountainDy, S.fountain);
          confetti(this.front, Lay.stageW, Lay.confettiY, S.confetti);
          firework(this.front, S.firework.x + Math.random() * S.firework.xSpan, S.firework.y + Math.random() * S.firework.ySpan);
          A.flash = S.flash;
          gsap.to(A, { flash: 0, ...S.flashOut });
        }, [], L + S.at + k * (tier === 3 ? S.step.jackpot : S.step.plain));
      tl.to(H, { float: K.float.value, duration: K.float.duration }, K.float.at + d0);
      if (G.shake) tl.fromTo(this.root, { x: -G.shake }, { x: 0, ...K.shake }, L);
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
    let tD = t0;
    if (this.value) {
      const v = this.value;
      const V = M.value;
      tl.to(v, { alpha: 1, duration: V.fade.duration }, t0 + V.fade.at);
      if (p.kind === "discount") tl.add(slam(v), t0 + V.slamAt);
      else {
        tl.fromTo(v.scale, { x: V.pop.from, y: V.pop.from }, { ...W.rest, duration: V.pop.duration, ease: V.pop.ease }, t0 + V.pop.at);
        const c = { n: 0 };
        let last = -1;
        const n = p.n;
        tl.to(c, {
          n, duration: n > 1 ? G.count : V.count.single, ease: V.count.ease,
          onUpdate: () => {
            const k = stepOf(p.n, c.n);
            if (k !== last) {
              last = k;
              v.text = this.valueText(k);
              gsap.fromTo(v.scale, { x: V.step.from, y: V.step.from }, { ...W.rest, duration: V.step.duration });
            }
          },
          onComplete: () => {
            v.text = this.valueText(n);
            slam(v);
            haptic("press");
            A.flash = Math.max(A.flash, V.done.flash);
            gsap.to(A, { flash: 0, duration: V.done.flashOut });
          },
        }, t0 + V.count.at);
        tD = t0 + Math.max(0, V.count.at + (n > 1 ? G.count : V.count.single) + V.wait.tail - V.wait.drop);
      }
      tl.call(() => void this.loops.push(shine(v, { delay: V.shine.delay, rest: V.shine.rest, each: V.shine.each, lift: V.shine.lift })), [], tD + V.shine.at);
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
    }
  }

  /** the entrance timeline (the effects lab plays it faster, slower or scrubs it) */
  get timeline(): gsap.core.Timeline {
    return this.tl;
  }

  update(dt: number, t: number): void {
    this.t0 = t / 1000;
    const tt = this.t0;
    const A = this.A, H = this.H;
    const F = W.fx;
    const size = F.raySize * A.raysS * (1 + F.raySway.amp * Math.sin(tt * F.raySway.speed));
    this.raysA.rotation = F.rayRotA * tt;
    this.raysB.rotation = F.rayRotB * tt;
    this.raysA.width = this.raysA.height = size;
    this.raysB.width = this.raysB.height = size * F.rayBK;
    this.raysA.alpha = F.rayAlphaA * A.rays;
    this.raysB.alpha = F.rayAlphaB * A.rays;
    for (const r of this.rings) {
      const sz = F.ringBase + r.p * F.ringGrow;
      r.s.width = r.s.height = sz;
      r.s.alpha = (1 - r.p) * F.ringAlpha;
    }
    this.core.visible = A.charge > LK.update.k1;
    this.core.width = this.core.height = F.core.base + F.core.gain * A.charge;
    this.core.alpha = A.charge * (F.core.alpha + F.core.pulse * Math.sin(tt * F.core.speed));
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
    const hk = rig === "chest" ? F.chest.k : rig === "stack" ? F.stack.k : F.plain.k;
    const yo = rig === "chest" ? F.chest.yo : rig === "stack" ? F.stack.yo : rig === "clapper" ? F.clapper.yo : F.plain.yo;
    P.scale(H.s * H.sx * hk, H.s * H.sy * hk);
    P.translate(0, yo * F.yoK);
    const period = this.miss ? F.period.miss : F.period.hit;
    const tau = this.callT ? (tt - this.callT) % period : this.miss ? (tt % period) : LK.update.k3;
    drawRig(P, rig, tau, 1, tt);
    P.restore();
    P.end();
    this.back.step(dt);
    this.front.step(dt);
    this.ribbon.update(tt);
    for (const b of this.buttons) b.update(tt);
    this.disc?.update(tt);
  }

  close(a: WinAction): void {
    if (this.done) return;
    this.done = true;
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

/** the ribbon's word */
const titleOf = (p: Prize): string => p.kind === "empty" ? tr("win.missTitle") : p.kind === "discount" ? tr("win.discountTitle") : p.kind === "stars" ? tr(p.rarity === 3 ? "win.jackpot" : "win.starsTitle") : p.kind === "video" ? tr("win.titleVideo") : tr("win.titleTries");
/** the lit button under the prize; on a small window it grows with its word (one share of the word to the glass at every size) */
function mainButton(info: WinInfo, stage: number, onTap: () => void): LampButton {
  const p = info.prize, BT = W.layout.button, bk = letterSize("btn", stage) / letterSize("btn");
  const word = p.kind === "video" ? tr("win.open") : p.kind === "discount" ? tr("win.buy") : info.againPrice ? tr("win.againFor", { price: num(info.againPrice) }) : info.words?.again ?? tr("win.again");
  return new LampButton(word, BT.w * bk, { onTap, short: p.kind === "video" ? tr("win.open.short") : undefined, shown: stage });
}
/** The window's costly pieces (its letters, its glass, its rays), each drawn once and kept: a game that knows its end early
 *  makes them one by one while nothing moves, so the window itself opens without a pause. Needs the win bundle. */
export function winAhead(info: WinInfo, stage: number): (() => void)[] {
  const p = info.prize, gone = (c: Container) => c.destroy({ children: true, context: true });
  return [
    () => void roundRays(raysArt[toneOf(p)]), () => void roundRays("winrays"),
    () => gone(new Ribbon(titleOf(p), toneOf(p))),
    ...(p.kind === "video" ? [() => gone(label(tr("win.videosWait"), "good", { shown: stage }))] : []),
    ...(p.kind === "empty" ? [() => gone(label(tr("win.missLine"), "hot", { align: "center", wrap: W.layout.missWrap, shown: stage })), () => gone(label(tr("win.triesLeft", { n: num(getWallet().tries) }), "text", { align: "center", shown: stage }))] : []),
    () => gone(mainButton(info, stage, () => {})),
  ];
}

/** The numbers a count-up to n shows: every one up to 12, then 12 even steps (so a big prize counts as fast). */
const countSteps = (n: number): number[] => (n <= LK.countSteps.k3 ? Array.from({ length: n + 1 }, (_, i) => i) : Array.from({ length: LK.countSteps.k2 }, (_, i) => Math.round((n * i) / LK.countSteps.k1)));
const stepOf = (n: number, x: number): number => {
  const st = countSteps(n);
  let k = st[0];
  for (const v of st) if (v <= x + 0.5) k = v;
  return k;
};

// the ray pictures are square: their corners are faded out once (old: radial mask black to 55 %, clear at 97 %)
const rayCache = new Map<string, Texture>();
function roundRays(name: ArtName): Texture {
  let t = rayCache.get(name);
  if (t) return t;
  const S = LK.if.k1;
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
  t = new Texture({ source: new CanvasSource({ resource: cv }) });
  rayCache.set(name, t);
  return t;
}
