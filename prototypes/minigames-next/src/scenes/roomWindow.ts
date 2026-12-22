// «ОКНО ОТКРЫТО»: the secret room's moment when the player's window of the withdrawal starts (once a window, the server
// says when). The room darkens with the wheel behind; the ribbon falls in from above, the big «21» is stamped together with
// «ДЕНЬ» under it in its light and slow rays; the ring of the window's days lights star by star, the first one green
// (today), and the phone says «success»; two lines rise in (when the stars can be taken out); then it all shrinks into the
// stars chip of the room's header, which flashes once. A tap after `skip` ends it at once. The same on every phone (owner
// 2026-12-22; the quality level only thins the sparks). Every value is withdrawLook.open; nothing of it is kept after it ends.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import type { Step } from "../core/ahead";
import { warm } from "../core/assets";
import { haptic } from "../core/telegram";
import { sheetsLook } from "../design/parts/sheets";
import { lettersLook } from "../design/parts/letters";
import { withdrawLook } from "../design/parts/withdraw";
import { palette } from "../design/tokens";
import { D2R } from "../fx/curves";
import { sparks, type Emitter } from "../fx/particles";
import { glow, haloNight } from "../fx/textures";
import { roundRays, smallButton, tickSmall, type SmallButton } from "../screens/sheets/parts";
import { DAY } from "../services/game";
import { dayMonth, t } from "../services/i18n";
import { label, pic, pressable } from "../ui/pixi/kit";
import { stamp, glint } from "../ui/pixi/letters";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";

const O = withdrawLook.open, RB = sheetsLook.layout.ribbon;
const wave = (t: number, period: number): number => 0.5 - 0.5 * Math.cos((t / period) * Math.PI * 2);

const titled = (): Ribbon => new Ribbon(t("wd.opened"), "legend");
const dayWord = (n: number): Sticker => new Sticker({ text: t("wd.day", { n }), role: "head" });
const afterLine = (n: number): ReturnType<typeof label> => label(t("wd.after", { n }), "text", { align: "center", wrap: O.box.w });
const fromLine = (n: number): Sticker => new Sticker({ text: t("wd.from", { date: dayMonth(new Date(Date.now() + n * DAY * 1000)) }), role: "head", fit: O.box.w });
const moreButton = (): SmallButton => smallButton(t("wd.more"), { kind: "gold", fit: O.box.w });

/** The costly pieces of the moment, each drawn once and kept (as games/wheel/win.ts winAhead): the room makes them one by one while the
 *  portal still carries the player in. Needs the win bundle. */
export function windowAhead(days: number): Step[] {
  const gone = (c: Container): void => c.destroy({ children: true, context: true });
  return [
    () => warm([roundRays("winrays").source]), () => gone(titled()), () => gone(dayWord(days)),
    () => gone(afterLine(days)), () => gone(fromLine(days)), () => gone(moreButton()),
  ];
}

export interface WindowOpenedOpts {
  /** the window's days (the owner's setting) */
  days: number;
  /** the screen */
  w: number;
  h: number;
  /** the stars chip's star on the screen, where it all flies */
  target: () => { x: number; y: number };
  /** the chip's flash at the end */
  flash: () => void;
  /** sparks (the room's own emitter, over the scene) */
  fx: Emitter;
  /** «ПОДРОБНЕЕ» was tapped: called once it has all flown into the chip */
  more: () => void;
}

export class WindowOpened extends Container {
  readonly done: Promise<void>;
  private finish!: () => void;
  private dim = new Graphics();
  /** the box round the screen's middle: everything but the ribbon, which flies up on its own */
  private core = new Container({ label: "core" });
  private ribbon: Ribbon;
  private halo = new Sprite(haloNight());
  private rays = new Sprite(roundRays("winrays"));
  private stars: Sprite[] = [];
  private tl = gsap.timeline({ paused: true });
  private k: number;
  private haloK = 1;
  private ended = false;
  private moreBtn: SmallButton;
  /** «ПОДРОБНЕЕ» was tapped; the wait is over (a tap or its time) */
  private wantMore = false;
  private passed = false;
  private holdCall: gsap.core.Tween | null = null;

  constructor(private o: WindowOpenedOpts) {
    super({ label: "windowOpened" });
    this.done = new Promise<void>((r) => (this.finish = r));
    const { w, h } = o, cx = w / 2, cy = h / 2;
    this.k = Math.min(1, w / O.box.w, h / O.box.h);
    this.dim.rect(0, 0, w, h).fill(palette[O.dim.color]);
    this.dim.alpha = 0;
    this.core.position.set(cx, cy);
    this.core.scale.set(this.k);

    // the light and the rays behind the number
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.width = this.halo.height = O.halo.size;
    this.halo.y = O.num.y;
    this.haloK = this.halo.scale.x;
    this.halo.alpha = 0;
    const r = this.rays;
    r.anchor.set(0.5);
    r.blendMode = "add";
    r.width = r.height = O.rays.size;
    r.y = O.num.y;
    r.alpha = 0;
    this.core.addChild(r, this.halo);

    // the ring of the window's days, round the number: the first (today) green in its own light
    for (let i = 0; i < o.days; i++) {
      const a = -Math.PI / 2 + (i / o.days) * Math.PI * 2;
      const s = pic("fx_star", O.ring.star);
      s.position.set(Math.cos(a) * O.ring.r, O.num.y + Math.sin(a) * O.ring.r);
      s.scale.set(0);
      if (i === 0) {
        const g = new Sprite(glow());
        g.anchor.set(0.5);
        g.blendMode = "add";
        g.tint = palette[O.ring.glow.tint];
        g.width = g.height = O.ring.glow.size;
        g.position.copyFrom(s.position);
        g.alpha = 0;
        this.core.addChild(g);
        this.tl.to(g, { alpha: O.ring.glow.alpha, duration: O.ring.duration }, O.ring.at);
        s.tint = palette[O.ring.first];
      }
      this.core.addChild(s);
      this.stars.push(s);
      const k = O.ring.star / s.texture.width;
      const at = O.ring.at + (i / o.days) * O.ring.span;
      this.tl.fromTo(s.scale, { x: k * O.ring.pop, y: k * O.ring.pop }, { x: k, y: k, duration: O.ring.duration, ease: O.ring.ease, immediateRender: false }, at);
      this.tl.fromTo(s, { alpha: 0 }, { alpha: 1, duration: O.ring.duration }, at);
    }

    // the number, «ДЕНЬ» under it
    const num = new Sticker({ text: String(o.days), role: "win", zoom: O.num.zoom, letters: true, hot: true, own: true });
    num.y = O.num.y;
    const day = dayWord(o.days);
    day.y = O.day.y;
    this.core.addChild(num, day);
    // the two lines
    const after = afterLine(o.days);
    const from = fromLine(o.days);
    after.y = O.lines.y;
    from.y = O.lines.y + O.lines.gap;
    // «ПОДРОБНЕЕ»: the sheet of the withdrawal with its terms, once all of this has flown into the chip
    const more = (this.moreBtn = moreButton());
    more.pivot.set(more.w / 2, more.h / 2);
    more.y = O.more.y;
    more.alpha = 0;
    pressable(more, () => {
      this.wantMore = true;
      this.go();
    });
    this.core.addChild(after, from, more);

    // the ribbon over it all
    this.ribbon = titled();
    this.ribbon.pivot.set(RB.pivotX, RB.pivotY);
    this.ribbon.scale.set(O.ribbon.scale * this.k);
    const ry = cy + O.ribbon.y * this.k;
    this.ribbon.position.set(cx, ry);
    this.addChild(this.dim, this.core, this.ribbon);

    // ---- the timeline ----
    const T = this.tl;
    T.to(this.dim, { alpha: O.dim.alpha, duration: O.dim.duration }, 0);
    T.fromTo(this.ribbon, { y: cy + O.ribbon.from * this.k, rotation: O.ribbon.turn * D2R }, { y: ry, rotation: 0, duration: O.ribbon.duration, ease: O.ribbon.ease }, O.ribbon.at);
    T.to(this.halo, { alpha: 1, duration: O.halo.duration }, O.halo.at);
    T.to(this.rays, { alpha: O.rays.alpha, duration: O.halo.duration }, O.halo.at);
    num.alpha = 0;
    T.set(num, { alpha: 1 }, O.num.at);
    T.add(stamp(num, { each: O.num.each, from: O.num.from }), O.num.at);
    T.fromTo(day, { alpha: 0 }, { alpha: 1, duration: O.day.duration, immediateRender: true }, O.day.at);
    T.fromTo(day.scale, { x: O.day.from, y: O.day.from }, { ...lettersLook.rest, duration: O.day.duration, ease: O.ribbon.ease, immediateRender: true }, O.day.at);
    // the ring is whole: the phone says «success», the number shines, sparks round it
    const whole = O.ring.at + O.ring.span;
    T.call(() => {
      haptic("win");
      T.add(glint(num), T.time());
      const c = this.core.toGlobal({ x: 0, y: O.num.y });
      sparks(o.fx, c.x, c.y, O.sparks.n, O.sparks.power * this.k);
    }, undefined, whole);
    for (const [i, l] of [after, from].entries()) T.fromTo(l, { alpha: 0, y: l.y + O.lines.rise }, { alpha: 1, y: l.y, duration: O.lines.duration, ease: O.ribbon.ease, immediateRender: true }, O.lines.at + i * O.day.duration / 2);

    // «ПОДРОБНЕЕ» pops in and the moment waits for a tap (its time at most)
    const M = O.more;
    T.to(more, { alpha: 1, duration: M.duration }, M.at);
    T.fromTo(more.scale, { x: M.from, y: M.from }, { ...lettersLook.rest, duration: M.duration, ease: O.ribbon.ease, immediateRender: false }, M.at);
    T.addPause(M.at + M.duration, () => {
      if (this.passed) return void T.play();
      this.holdCall = gsap.delayedCall(M.hold, () => this.go());
    });
    // everything into the stars chip
    const F = O.fly;
    T.addLabel("fly", F.at);
    T.call(() => {
      const p = o.target();
      gsap.to(this.core, { x: p.x, y: p.y, duration: F.duration, ease: F.ease });
      gsap.to(this.core.scale, { x: this.k * F.to, y: this.k * F.to, duration: F.duration, ease: F.ease });
    }, undefined, "fly");
    T.to(this.core, { alpha: 0, duration: F.duration / 2 }, F.at + F.duration / 2);
    T.to(this.ribbon, { y: ry + F.ribbonUp * this.k, alpha: 0, duration: F.duration, ease: F.ease }, "fly");
    T.to(this.dim, { alpha: 0, duration: F.duration, ease: F.ease }, "fly");
    T.call(() => this.end(), undefined, F.at + F.duration);

    // a tap after a moment ends it at once
    this.dim.eventMode = "static";
    this.eventMode = "static";
    this.on("pointertap", () => {
      if (this.wantMore) return;
      if (this.tl.time() >= M.at) this.go();
      else if (this.tl.time() >= O.skip) this.end();
    });
  }

  play(): Promise<void> {
    this.tl.play(0);
    return this.done;
  }

  /** the wait is over: it flies into the chip */
  private go(): void {
    if (this.passed) return;
    this.passed = true;
    this.holdCall?.kill();
    if (this.tl.paused()) this.tl.play();
  }

  /** the ribbon's sway, the light's breath, the rays' turn (the room's frame) */
  update(time: number): void {
    if (this.ended) return;
    // once it has fallen in, the ribbon sways as a sheet's does
    if (this.tl.time() > O.ribbon.at + O.ribbon.duration) this.ribbon.rotation = Math.sin((time / O.ribbon.sway.period) * Math.PI * 2) * O.ribbon.sway.deg * D2R;
    this.ribbon.update(time);
    this.halo.scale.set(this.haloK * (O.halo.lo + (O.halo.hi - O.halo.lo) * wave(time, O.halo.period)));
    this.rays.rotation = (time / O.rays.period) * Math.PI * 2;
    tickSmall(this.moreBtn, time);
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.o.flash();
    this.dispose();
    this.finish();
    if (this.wantMore) this.o.more();
  }

  dispose(): void {
    this.ended = true;
    this.tl.kill();
    this.holdCall?.kill();
    const all: Container[] = [];
    const walk = (c: Container): void => {
      all.push(c);
      c.children.forEach((k) => walk(k as Container));
    };
    walk(this);
    for (const c of all) {
      gsap.killTweensOf(c);
      gsap.killTweensOf(c.scale);
      gsap.killTweensOf(c.pivot);
    }
    if (!this.destroyed) this.destroy({ children: true, context: true });
  }
}
