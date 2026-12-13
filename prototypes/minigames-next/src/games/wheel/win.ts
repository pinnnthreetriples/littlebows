// The win window (old win.js + win/*): a dark room, turning rays in the prize's tone, the prize itself (the same rig as
// on the wheel, alive), the ribbon with the rarity word, the value counting up, the lines, the buttons, coins and
// confetti by grade. Laid out on the 390 × 700 game stage; the dark covers the whole screen.
import gsap from "gsap";
import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { grade, raysArt, rigOf, toneOf, type Prize } from "../../design/catalog";
import { ease, palette, rgba } from "../../design/tokens";
import { haptic } from "../../core/telegram";
import { glow, ring as ringTex } from "../../fx/textures";
import { confetti, Emitter, firework, fountain, puff } from "../../fx/particles";
import { blit, Painter } from "../../ui/pixi/painter";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker, warmStickers } from "../../ui/pixi/sticker";
import { onFrame } from "../../core/loop";
import { LampButton } from "../../ui/pixi/lampButton";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { shine, slam, stamp } from "../../ui/pixi/letters";
import { num, t as tr } from "../../services/i18n";
import { drawRig } from "./rigs";

export type WinAction = "again" | "open" | "buy" | "close";
const CX = 195, HY = 226;

/** againCost: what the main button's next spin costs (stars with the balance, or a key with the keys left) */
export interface WinInfo { prize: Prize; total?: number; againPrice?: number; againCost?: { stars: number; balance: number } | { keys: number } }

export class WinWindow {
  readonly dark = new Graphics();
  readonly root = new Container({ label: "win" });
  private raysA = new Sprite();
  private raysB = new Sprite();
  private rings: { s: Sprite; p: number }[] = [];
  private core = new Sprite();
  private flashS = new Sprite();
  private heroN = new Container({ label: "heroN" });
  private heroG = new Container({ label: "heroG" });
  private hero = new Painter(this.heroN, this.heroG);
  private back = new Emitter();
  private front = new Emitter();
  private ribbon: Ribbon;
  private value: Sticker | null = null;
  private body = new Container({ label: "body" });
  private buttons: LampButton[] = [];
  private tl = gsap.timeline();
  private loops: gsap.core.Animation[] = [];
  private stops: (() => void)[] = [];
  private A = { rays: 0, raysS: 0.6, flash: 0, charge: 0, dark: 0 };
  private H = { x: CX, y: HY, s: 1, sx: 1, sy: 1, rot: 0, float: 0, a: 1 };
  private t0 = 0;
  private callT = 0;
  private done = false;
  private resolve!: (a: WinAction) => void;
  readonly result: Promise<WinAction>;
  private tier: number;
  private miss: boolean;

  constructor(private info: WinInfo, private screenW: number, private screenH: number, from: { x: number; y: number; s: number }) {
    this.result = new Promise((r) => (this.resolve = r));
    const p = info.prize;
    this.miss = p.kind === "empty";
    this.tier = this.miss ? 0 : p.rarity;
    const G = grade[this.tier];
    const tone = toneOf(p);
    // dark room
    this.dark.rect(-2000, -2000, 4000, 4000).fill({ color: palette.ink6, alpha: 0.88 });
    this.dark.alpha = 0;
    this.dark.eventMode = "static";
    this.dark.on("pointertap", () => this.tl.progress() < 1 && this.tl.timeScale(4));
    // rays
    for (const [s, art, a] of [[this.raysA, raysArt[tone], 0.72], [this.raysB, "winrays", 0.42]] as const) {
      s.texture = roundRays(art);
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(CX, HY);
      s.alpha = 0;
      s.label = String(a);
    }
    for (let k = 0; k < G.rings; k++) {
      const s = new Sprite(ringTex());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(CX, HY);
      s.visible = false;
      this.rings.push({ s, p: 0 });
    }
    this.core.texture = glow();
    this.core.anchor.set(0.5);
    this.core.blendMode = "add";
    this.core.position.set(CX, HY);
    this.core.alpha = 0;
    this.flashS.texture = glow();
    this.flashS.anchor.set(0.5);
    this.flashS.blendMode = "add";
    this.flashS.position.set(CX, HY);
    this.flashS.width = this.flashS.height = 1500;
    this.flashS.alpha = 0;
    this.front.additive = false;
    // ribbon
    const title = this.miss ? tr("win.missTitle") : p.kind === "discount" ? tr("win.discountTitle") : p.kind === "stars" ? tr(p.rarity === 3 ? "win.jackpot" : "win.starsTitle") : tr(`rarity.${p.rarity}` as "rarity.0");
    this.ribbon = new Ribbon(title, tone);
    this.ribbon.position.set(14, 6);
    this.ribbon.alpha = 0;
    // body: value, name, lines, buttons
    this.buildBody();
    this.root.addChild(this.raysA, this.raysB, ...this.rings.map((r) => r.s), this.core, this.back, this.heroN, this.heroG, this.ribbon, this.body, this.front, this.flashS);
    // hero starts where the prize was on the wheel
    this.H.x = from.x;
    this.H.y = from.y;
    this.H.s = from.s;
    this.entrance();
  }

  private buildBody(): void {
    const p = this.info.prize;
    let y = 330;
    const add = <T extends Container>(c: T, h: number): T => {
      c.y = y + h / 2;
      c.x = CX;
      this.body.addChild(c);
      y += h + 4;
      return c;
    };
    // value
    if (!this.miss) {
      const text = this.valueText(p.kind === "discount" ? p.n : 0);
      const vo = { style: "gold", fit: 320, letters: true, hot: true } as const;
      this.value = add(new Sticker({ text, ...vo }), 78);
      this.value.alpha = 0;
      // the count-up's numbers are drawn ahead, one per frame, while the window charges
      if (p.kind !== "discount") {
        const ks = [...new Set(countSteps(p.n))];
        this.stops.push(warmStickers(vo, ks.map((k) => this.valueText(k)), onFrame));
      }
    }
    const lines: Container[] = [];
    if (p.kind === "video") {
      lines.push(add(new Sticker({ text: p.name ?? tr(`set.${p.rarity}` as "set.0"), style: "name", fit: 330, letters: true, hot: true }), 54));
      if (p.priceCents) {
        const row = new Container();
        const a = label(tr("win.shopPrice"), "small", "violet2", { upper: true, track: 1 });
        const b = new Sticker({ text: `$${(p.priceCents / 100).toFixed(2)}`, style: "price" });
        const total = a.width + 10 + b.textWidth;
        a.x = -total / 2;
        b.x = a.x + a.width + 10 + b.textWidth / 2;
        row.addChild(a, b);
        lines.push(add(row, 30));
      }
      lines.push(add(this.pill(tr("win.videosWait")), 36));
    } else if (p.kind === "ticket") {
      lines.push(add(label(tr("win.triesTotal", { n: num(this.info.total ?? p.n) }), "body", "violet1", { align: "center" }), 28));
      lines.push(add(this.pill(tr("win.triesThere")), 36));
    } else if (p.kind === "stars") {
      lines.push(add(label(tr("win.starsTotal", { n: num(this.info.total ?? p.n) }), "body", "violet1", { align: "center" }), 28));
      lines.push(add(this.pill(tr("win.starsThere")), 36));
    } else if (p.kind === "discount") {
      lines.push(add(label(tr("win.discountSent"), "body", "violet1", { align: "center" }), 28));
    } else {
      lines.push(add(label(tr("win.missLine"), "sheetTitle", "gold4", { align: "center", wrap: 330 }), 64));
    }
    lines.forEach((l) => (l.alpha = 0));
    y += 12;
    // buttons
    const main = p.kind === "video" ? tr("win.open") : p.kind === "discount" ? tr("win.buy") : this.info.againPrice ? tr("win.againFor", { price: num(this.info.againPrice) }) : tr("win.again");
    const act: WinAction = p.kind === "video" ? "open" : p.kind === "discount" ? "buy" : "again";
    const b = new LampButton(main, 198, { onTap: () => this.close(act), fit: 142 });
    b.position.set(CX, y + b.h / 2);
    b.alpha = 0;
    this.buttons.push(b);
    this.body.addChild(b);
    // a paid spin says what it costs and what is left, right under its button
    const c = this.info.againCost;
    if (act === "again" && c) {
      const text = "keys" in c ? tr("win.costKey", { n: num(c.keys) }) : tr("win.costStars", { price: num(c.stars), balance: num(c.balance) });
      const cost = label(text, "caption", "gold3", { align: "center", shadow: "ink6" });
      cost.position.set(CX, y + b.h + 12);
      cost.label = "cost";
      cost.alpha = 0;
      this.body.addChild(cost);
    }
    // close cross (top right of the stage)
    if (p.kind !== "video") {
      const x = new Container({ label: "close" });
      const base = pic("cx_base", 48);
      const cross = pic("cx_x", 22);
      x.addChild(base, cross);
      x.position.set(390 - 10 - 24, 12 + 24);
      x.alpha = 0;
      pressable(x, () => this.close("close"), { hit: { x: -24, y: -24, w: 48, h: 48 } });
      this.body.addChild(x);
      this.loops.push(gsap.to(cross.scale, { x: -cross.scale.x, duration: 0.25, repeat: -1, yoyo: true, repeatDelay: 4.75, ease: ease.inOut }));
    }
    (this.body as Container & { lines?: Container[] }).lines = lines;
  }

  private pill(text: string): Container {
    const c = new Container({ label: "pill" });
    const l = label(text, "caption", "green2");
    const ck = pic("ui_check", 24);
    const w = l.width + 24 + 30;
    const g = new Graphics().roundRect(-w / 2, -16, w, 32, 16).fill({ color: palette.green10, alpha: 0.45 }).stroke({ color: palette.green3, alpha: 0.35, width: 1.5 });
    ck.x = -w / 2 + 20;
    l.x = ck.x + 18;
    c.addChild(g, ck, l);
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
    tl.to(this.dark, { alpha: 1, duration: 0.35, ease: ease.out }, 0);
    if (this.miss) {
      H.x = CX;
      H.y = -120;
      H.s = 1.25;
      tl.to(H, { y: HY, duration: 0.8, ease: "bounce.out" }, 0.15);
      tl.fromTo(H, { rot: 0.5 }, { rot: 0, duration: 1.2, ease: ease.spring }, 0.15);
      tl.fromTo(H, { sx: 1.2, sy: 0.82 }, { sx: 1, sy: 1, duration: 0.6, ease: "elastic.out(1.3,0.35)" }, 0.42);
      tl.call(() => {
        puff(this.front, CX, HY + 70);
        haptic("error");
      }, [], 0.42);
      tl.to(H, { float: 0.6, duration: 0.8 }, 1.2);
      tl.to(A, { rays: G.rays, raysS: G.raysS, duration: 0.65, ease: ease.pop }, 0.3);
    } else {
      if (d0 > 0) {
        tl.to(H, { s: H.s * (1.14 + 0.09 * (tier === 3 ? 4 : 1)), duration: d0, ease: ease.in }, 0);
        tl.to(A, { charge: 1, duration: d0, ease: ease.in }, 0);
        tl.to(H, { rot: 0.11, duration: 0.05, yoyo: true, repeat: 2 * Math.round(d0 / 0.09) - 1, ease: ease.wave }, 0);
      }
      const L = d0 + 0.56;
      tl.to(H, { s: H.s * 0.84, duration: 0.12, ease: ease.in }, d0);
      tl.to(H, { x: CX, duration: 0.5, ease: ease.inOut }, d0 + 0.13);
      tl.to(H, { y: HY, duration: 0.5, ease: ease.pop }, d0 + 0.13);
      tl.to(H, { s: 1.16 + 0.07 * tier, duration: 0.4, ease: ease.out }, d0 + 0.13);
      tl.fromTo(H, { rot: -0.4 }, { rot: 0, duration: 1, ease: ease.spring }, d0 + 0.13);
      tl.to(H, { s: 1, duration: 0.8, ease: ease.spring }, d0 + 0.52);
      tl.fromTo(H, { sx: 1.16, sy: 0.86 }, { sx: 1, sy: 1, duration: 0.7, ease: "elastic.out(1.3,0.35)" }, L);
      tl.to(A, { rays: G.rays, raysS: tier === 3 ? 1.75 : G.raysS, duration: tier === 3 ? 0.4 : 0.65, ease: tier === 3 ? "power3.out" : ease.pop }, d0 + 0.46);
      tl.to(A, { charge: tier === 3 ? 0.42 : 0, duration: 0.35 }, L);
      tl.fromTo(A, { flash: G.flash }, { flash: 0, duration: 0.45 + tier * 0.1, ease: ease.out }, L);
      tl.call(() => {
        haptic("win");
        this.callT = this.t0;
        this.rings.forEach((r, k) => {
          r.s.visible = true;
          gsap.fromTo(r, { p: 0 }, { p: 1, duration: 0.7 + k * 0.14, delay: k * 0.14, ease: ease.out, onComplete: () => void (r.s.visible = false) });
        });
        fountain(this.back, CX, HY + 20, G.coins, tier ? 1 : 0.75);
      }, [], L);
      if (G.confetti) tl.call(() => confetti(this.front, 390, 330, G.confetti), [], L + 0.14);
      for (let k = 0; k < G.salvo; k++)
        tl.call(() => {
          fountain(this.back, CX, HY + 20, 22);
          confetti(this.front, 390, 330, 18);
          firework(this.front, 70 + Math.random() * 250, 70 + Math.random() * 110);
          A.flash = 0.11;
          gsap.to(A, { flash: 0, duration: 0.4 });
        }, [], L + 0.8 + k * (tier === 3 ? 0.6 : 0.78));
      tl.to(H, { float: 1, duration: 0.8 }, 1.3 + d0);
      if (G.shake) tl.fromTo(this.root, { x: -G.shake }, { x: 0, duration: 0.45, ease: "elastic.out(1.3,0.35)" }, L);
    }
    // words
    const t0 = (this.miss ? 0.35 : 0.62) + d0;
    const R = this.ribbon;
    tl.fromTo(R, { alpha: 0 }, { alpha: 1, duration: 0.45, ease: "power3.out" }, t0);
    tl.fromTo(R.scale, { x: 0.3, y: 0.7 }, { x: 1, y: 1, duration: 0.45, ease: "power3.out" }, t0);
    tl.fromTo(R, { y: 6 - 90 }, { y: 6, duration: 0.6, ease: ease.pop }, t0);
    tl.fromTo(R, { tailK: 0 }, { tailK: 1, duration: 0.55, ease: ease.popStrong }, t0 + 0.22);
    tl.fromTo(R, { starK: 0 }, { starK: 1, duration: 0.45, ease: "back.out(3)" }, t0 + 0.5);
    tl.add(stamp(R.title), t0 + 0.3);
    tl.call(() => void this.loops.push(shine(R.title, { delay: 1.3, rest: 1.5, each: 0.05, lift: 3.5 })), [], t0 + 0.3);
    let tD = t0;
    if (this.value) {
      const v = this.value;
      tl.to(v, { alpha: 1, duration: 0.2 }, t0 + 0.3);
      if (p.kind === "discount") tl.add(slam(v), t0 + 0.3);
      else {
        tl.fromTo(v.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.4, ease: ease.pop }, t0 + 0.3);
        const c = { n: 0 };
        let last = -1;
        const n = p.n;
        tl.to(c, {
          n, duration: n > 1 ? G.count : 0.22, ease: ease.out,
          onUpdate: () => {
            const k = stepOf(p.n, c.n);
            if (k !== last) {
              last = k;
              v.text = this.valueText(k);
              gsap.fromTo(v.scale, { x: 1.2, y: 1.2 }, { x: 1, y: 1, duration: 0.16 });
            }
          },
          onComplete: () => {
            v.text = this.valueText(n);
            slam(v);
            haptic("press");
            A.flash = Math.max(A.flash, 0.1);
            gsap.to(A, { flash: 0, duration: 0.4 });
          },
        }, t0 + 0.36);
        tD = t0 + Math.max(0, 0.36 + (n > 1 ? G.count : 0.22) + 0.12 - 0.5);
      }
      tl.call(() => void this.loops.push(shine(v, { delay: 0.9, rest: 1.3, each: 0.06, lift: 6 })), [], tD + 0.6);
    } else tD = t0 + G.hold;
    const lines = (this.body as Container & { lines?: Container[] }).lines ?? [];
    lines.forEach((l, i) => {
      tl.fromTo(l, { alpha: 0 }, { alpha: 1, duration: 0.4, ease: "power3.out" }, tD + 0.62 + i * 0.09);
      tl.fromTo(l, { y: l.y + 14 }, { y: l.y, duration: 0.4, ease: "power3.out" }, tD + 0.62 + i * 0.09);
    });
    this.buttons.forEach((b, i) => {
      tl.fromTo(b, { alpha: 0 }, { alpha: 1, duration: 0.3 }, tD + 0.78 + i * 0.09);
      tl.fromTo(b.scale, { x: 0.6, y: 0.6 }, { x: 1, y: 1, duration: 0.5, ease: ease.pop }, tD + 0.78 + i * 0.09);
    });
    const cost = this.body.children.find((c) => c.label === "cost");
    if (cost) tl.fromTo(cost, { alpha: 0 }, { alpha: 1, duration: 0.3 }, tD + 0.95);
    const x = this.body.children.find((c) => c.label === "close");
    if (x) {
      tl.fromTo(x, { alpha: 0, rotation: -1.57 }, { alpha: 1, rotation: 0, duration: 0.45, ease: ease.popStrong }, tD + 1);
      tl.fromTo(x.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.45, ease: ease.popStrong }, tD + 1);
    }
    if (tier === 3)
{
      const fire = () => {
        if (this.done) return;
        firework(this.front, 50 + Math.random() * 290, 70 + Math.random() * 120);
        this.loops.push(gsap.delayedCall(1.2 + Math.random() * 1.1, fire));
      };
      this.loops.push(gsap.delayedCall(L3(d0), fire));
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
    const size = 540 * A.raysS * (1 + 0.03 * Math.sin(tt * 2.2));
    this.raysA.rotation = 0.13 * tt;
    this.raysB.rotation = -0.09 * tt;
    this.raysA.width = this.raysA.height = size;
    this.raysB.width = this.raysB.height = size * 1.2;
    this.raysA.alpha = 0.72 * A.rays;
    this.raysB.alpha = 0.42 * A.rays;
    for (const r of this.rings) {
      const sz = 120 + r.p * 620;
      r.s.width = r.s.height = sz;
      r.s.alpha = (1 - r.p) * 0.9;
    }
    this.core.visible = A.charge > 0.01;
    this.core.width = this.core.height = 130 + 210 * A.charge;
    this.core.alpha = A.charge * (0.85 + 0.15 * Math.sin(tt * 34));
    this.flashS.alpha = Math.min(1, A.flash * 1.7);
    this.flashS.visible = this.flashS.alpha > 0.01;
    // the prize, alive: called again every 3.4 s
    const P = this.hero;
    P.begin();
    P.alpha = H.a;
    P.save();
    P.translate(H.x, H.y + H.float * Math.sin(tt * 1.7) * 6);
    P.rotate(H.rot + H.float * Math.sin(tt * 1.7) * 0.025);
    const rig = rigOf(this.info.prize);
    const hk = rig === "chest" ? 1.26 : rig === "stack" ? 1.04 : 1.16;
    const yo = rig === "chest" ? 20 : rig === "stack" ? 22 : rig === "clapper" ? 14 : 6;
    P.scale(H.s * H.sx * hk, H.s * H.sy * hk);
    P.translate(0, yo * 0.4);
    const period = this.miss ? 4.2 : 3.4;
    const tau = this.callT ? (tt - this.callT) % period : this.miss ? (tt % period) : 99;
    drawRig(P, rig, tau, 1, tt);
    P.restore();
    P.end();
    this.back.step(dt);
    this.front.step(dt);
    this.ribbon.update(tt);
    for (const b of this.buttons) b.update(tt);
  }

  close(a: WinAction): void {
    if (this.done) return;
    this.done = true;
    this.tl.kill();
    this.loops.forEach((l) => l.kill());
    const out = gsap.timeline({ onComplete: () => this.resolve(a) });
    out.to(this.body, { alpha: 0, y: 24, duration: 0.25, ease: ease.in }, 0);
    out.to(this.ribbon, { y: -110, alpha: 0, duration: 0.35, ease: ease.windup }, 0.04);
    out.to(this.H, { s: this.H.s * 0.25, a: 0, duration: 0.35, ease: ease.windup }, 0.06);
    out.to(this.A, { rays: 0, raysS: 0.4, duration: 0.35, ease: ease.in }, 0.06);
    out.to(this.root, { alpha: 0, duration: 0.2 }, 0.3);
    out.to(this.dark, { alpha: 0, duration: 0.3, ease: ease.inOut }, 0.26);
  }

  dispose(): void {
    for (const s of this.stops) s();
    this.tl.kill();
    this.loops.forEach((l) => l.kill());
    this.root.destroy({ children: true });
    this.dark.destroy();
  }
  get size(): { w: number; h: number } {
    return { w: this.screenW, h: this.screenH };
  }
}
const L3 = (d0: number) => d0 + 2.4;

/** The numbers a count-up to n shows: every one up to 12, then 12 even steps (so a big prize counts as fast). */
const countSteps = (n: number): number[] => (n <= 12 ? Array.from({ length: n + 1 }, (_, i) => i) : Array.from({ length: 13 }, (_, i) => Math.round((n * i) / 12)));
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
  const S = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  blit(c, name, 0, 0, S, S);
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba("black", 1));
  g.addColorStop(0.55, rgba("black", 1));
  g.addColorStop(0.97, rgba("black", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  t = new Texture({ source: new CanvasSource({ resource: cv }) });
  rayCache.set(name, t);
  return t;
}
