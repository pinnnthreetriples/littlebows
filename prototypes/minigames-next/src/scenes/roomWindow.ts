// «ОКНО ОТКРЫТО»: the secret room's moment when the player's window of the withdrawal starts (once a window, the server
// says when). One thing on the screen, a jewelled medallion that counts the window's days: a gold star falls into the dark, the
// medallion comes out of its flash spinning as a coin, a silver sun opens behind it, and the lamps of its rim light one by one,
// a lamp a day, while the number counts with them. Then the date and «ПОДРОБНЕЕ»; on the way out the coin spins into the stars chip.
// Every value is withdrawLook.open. All of it is made in small steps ahead (`steps`, the room runs them while the portal lets the
// player in): nothing is made or drawn for the first time while it plays. Nothing of it is kept after it ends.
import gsap from "gsap";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import { drawAhead, type Step } from "../core/ahead";
import { current } from "../core/quality";
import { haptic } from "../core/telegram";
import { sheetsLook } from "../design/parts/sheets";
import { lettersLook } from "../design/parts/letters";
import { withdrawLook } from "../design/parts/withdraw";
import { palette } from "../design/tokens";
import { D2R } from "../fx/curves";
import { sparks, type Emitter } from "../fx/particles";
import { glow, haloNight, ring } from "../fx/textures";
import { glintMark, roundRays, type Live } from "../screens/sheets/parts";
import { DAY } from "../services/game";
import { dayMonth, t } from "../services/i18n";
import { pic } from "../ui/pixi/kit";
import { LampButton } from "../ui/pixi/lampButton";
import { glint } from "../ui/pixi/letters";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";

const O = withdrawLook.open, RB = sheetsLook.layout.ribbon, TAU = Math.PI * 2;
const wave = (time: number, period: number): number => 0.5 - 0.5 * Math.cos((time / period) * TAU);

export interface WindowOpenedOpts {
  /** the window's days (the owner's setting) */
  days: number;
  /** the stars chip's star on the screen, where it all flies */
  target: () => { x: number; y: number };
  /** the chip's flash at the end */
  flash: () => void;
  /** sparks (the room's own emitter, over the scene) */
  fx: Emitter;
  /** «ПОДРОБНЕЕ» was tapped: called once it has all flown into the chip */
  more: () => void;
}

/** a picture `size` wide, its middle at the origin */
function mid(texture: Texture, size: number, add = false): Sprite {
  const s = new Sprite(texture);
  s.anchor.set(0.5);
  s.width = s.height = size;
  if (add) s.blendMode = "add";
  return s;
}

export class WindowOpened extends Container {
  readonly done: Promise<void>;
  private finish!: () => void;
  private dim = new Graphics();
  /** round the screen's middle, `box` units: what flies into the chip, and the words that go before it */
  private core = new Container({ label: "core" });
  private words = new Container({ label: "words" });
  /** all of the medallion (it floats); the coin in it (it turns round its upright axis) */
  private medal = new Container({ label: "medal" });
  private coin = new Container({ label: "coin" });
  private ribbon!: Ribbon;
  private halo!: Sprite;
  private rays: Sprite | null = null;
  /** the sun opens in its holder and turns in itself */
  private sunHold = new Container({ label: "sun" });
  private sun!: Sprite;
  private dial!: Sprite;
  private star = new Container({ label: "star" });
  private flash!: Sprite;
  private wave!: Sprite;
  private lamps: Sprite[] = [];
  /** how lit each lamp is, before the light that runs round them */
  private lit: { v: number }[] = [];
  private lampGlow!: Sprite;
  private shine!: Sprite;
  private glints: Live[] = [];
  /** the counting number: a sprite a figure, showing the figures of `figures` */
  private figures: Sticker[] = [];
  private count: Sprite[] = [];
  private num!: Sticker;
  private day!: Sticker;
  private date!: Sticker;
  private moreBtn!: LampButton;
  private lite = (O.lite as readonly string[]).includes(current());
  private tl = gsap.timeline({ paused: true });
  private k = 1;
  private w = 0;
  private h = 0;
  private cx = 0;
  private cy = 0;
  /** the coin's turn, radians: its width on the screen is the cosine */
  private turn = { a: 0 };
  private ended = false;
  /** the lamps are all lit: the light runs round them */
  private whole = false;
  private wantMore = false;
  private passed = false;
  /** all of it is shown: it waits for a tap */
  private waits = false;
  private holdCall: gsap.core.Tween | null = null;
  private shineCall: gsap.core.Tween | null = null;

  constructor(private o: WindowOpenedOpts) {
    super({ label: "windowOpened" });
    this.done = new Promise<void>((r) => (this.finish = r));
  }

  // ---- the making, ahead ----

  /** everything it is made of, a small piece a step; the last ones draw it once where nobody sees it */
  steps(): Step[] {
    const stand = new Container({ label: "windowStand" });
    const all: Step[] = [
      () => this.makeLight(),
      () => this.makeCoin(),
      ...Array.from({ length: this.o.days }, (_, i) => () => this.makeLamp(i)),
      () => (this.num = new Sticker({ text: String(this.o.days), role: "win", zoom: O.num.zoom, fit: O.num.fit, letters: true, hot: true, own: true })),
      () => this.makeWords(),
      () => this.makeMore(),
      () => (this.ribbon = new Ribbon(t("wd.opened"), "legend")),
      // each picture goes to the graphics card in a step of its own (all at once took 65 ms at a processor 4 times slower)
      () => drawAhead(this.star, stand),
      () => drawAhead(this.halo, stand),
      () => void (this.rays && drawAhead(this.rays, stand)),
      () => drawAhead(this.sunHold, stand),
      () => drawAhead(this.dial, stand),
      () => drawAhead(this.wave, stand),
      // the browser draws a letter when it is sent: two figures a step
      ...["01", "23", "45", "67", "89"].map((text) => () => {
        const s = new Sticker({ text, role: "win", zoom: O.num.zoom, letters: true, own: true });
        this.figures.push(s);
        drawAhead(s, stand);
      }),
      () => drawAhead(this.num, stand),
      () => this.compose(),
      () => drawAhead(this.core, stand),
      () => drawAhead(this.words, stand),
      () => drawAhead(this.ribbon, stand),
      () => {
        stand.destroy();
        this.addChild(this.dim, this.core, this.words, this.ribbon);
        this.place(this.w, this.h);
      },
      () => this.direct(),
    ];
    // it was thrown away (the player left the room) while its steps still waited
    return all.map((step) => () => void (this.ended || step()));
  }

  private makeLight(): void {
    this.halo = mid(haloNight(), O.halo.size, true);
    if (!this.lite) this.rays = mid(roundRays("winrays"), O.rays.size, true);
    this.flash = mid(glow(), O.burst.glow.size, true);
    this.flash.tint = palette[O.burst.glow.tint];
    this.wave = mid(ring(), O.burst.wave.to, true);
    this.wave.tint = palette[O.burst.wave.tint];
    const T = O.star.tail, tail = mid(glow(), T.w, true);
    tail.anchor.set(0.5, 1);
    tail.height = T.h;
    tail.tint = palette[T.tint];
    tail.alpha = T.alpha;
    this.star.addChild(tail, pic("nw_star_big", O.star.size));
  }

  private makeCoin(): void {
    this.sun = pic("nw_hub_sun", O.sun.size);
    this.sunHold.addChild(this.sun);
    // the sun lies in the coin's shade
    const shade = mid(glow(), O.dial.shade.size);
    shade.tint = palette.ink6;
    shade.alpha = O.dial.shade.alpha;
    this.sunHold.addChild(shade);
    this.dial = pic("wd_dial", O.dial.size);
    this.lampGlow = mid(glow(), O.lamps.glow.size, true);
    this.shine = mid(glow(), O.whole.glow.size, true);
    this.shine.tint = palette[O.whole.glow.tint];
    for (const g of O.glints) {
      const m = glintMark(g.size, g.lag);
      m.position.set(g.x, g.y);
      this.glints.push(m);
    }
  }

  /** lamp `i` of the rim: the first at the top, then clockwise; the lit one lies over the unlit one */
  private makeLamp(i: number): void {
    const L = O.lamps, size = Math.min(L.size, ((TAU * L.r) / this.o.days) * L.share), a = -Math.PI / 2 + (i / this.o.days) * TAU;
    for (const name of ["nw_bulb_off", "nw_bulb_on"] as const) {
      const s = pic(name, size);
      s.position.set(Math.cos(a) * L.r, Math.sin(a) * L.r);
      this.coin.addChild(s);
      if (name === "nw_bulb_on") this.lamps.push(s);
    }
    this.lit.push({ v: 0 });
  }

  private makeWords(): void {
    this.day = new Sticker({ text: t("wd.day", { n: this.o.days }), role: "head", zoom: O.day.zoom, fit: O.day.fit });
    this.date = new Sticker({ text: t("wd.from", { date: dayMonth(new Date(Date.now() + this.o.days * DAY * 1000)) }), role: "head", zoom: O.date.zoom, fit: O.box.w });
    this.day.y = O.day.y;
  }

  private makeMore(): void {
    this.moreBtn = new LampButton(t("wd.more"), O.more.w, {
      onTap: () => {
        this.wantMore = true;
        this.go();
      },
    });
    this.moreBtn.y = O.more.y;
  }

  private compose(): void {
    const figures = String(this.o.days).length;
    for (let i = 0; i < figures; i++) {
      const s = new Sprite(this.figure(0).texture);
      s.anchor.set(0.5);
      s.y = O.num.y + this.figure(0).y;
      this.count.push(s);
    }
    this.num.y = O.num.y;
    this.coin.addChildAt(this.dial, 0);
    this.coin.addChild(this.lampGlow, ...this.count, this.num, this.day);
    this.medal.y = O.y;
    // the lights together, so the draws stay few: behind the medallion, then over it
    this.medal.addChild(this.halo, ...(this.rays ? [this.rays] : []), this.sunHold, this.coin, this.shine, ...this.glints);
    this.core.addChild(this.medal, this.star, this.wave, this.flash);
    this.words.addChild(this.date, this.moreBtn);
    this.ribbon.pivot.set(RB.pivotX, RB.pivotY);
  }

  // ---- the play ----

  /** on a screen `w` × `h` (again when it changes) */
  place(w: number, h: number): void {
    this.w = w;
    this.h = h;
    // not made yet: its last step places it
    if (!this.ribbon?.parent) return;
    this.k = Math.min(1, w / O.box.w, h / O.box.h);
    this.cx = w / 2;
    this.cy = h / 2;
    this.dim.clear().rect(0, 0, w, h).fill(palette[O.dim.color]);
    for (const c of [this.core, this.words]) {
      c.position.set(this.cx, this.cy);
      c.scale.set(this.k);
    }
    this.ribbon.x = this.cx;
    this.ribbon.scale.set(O.ribbon.scale * this.k);
    if (this.tl.time() > 0) this.ribbon.y = this.cy + O.ribbon.y * this.k;
  }

  play(): Promise<void> {
    // a tap: into the chip once it waits, or the end at once
    this.eventMode = this.dim.eventMode = "static";
    this.on("pointertap", () => {
      if (this.wantMore) return;
      if (this.waits) this.go();
      else if (this.tl.time() >= O.skip) this.end();
    });
    this.tl.play(0);
    return this.done;
  }

  /** a flash of `s` from `alpha` to nothing, growing from `from` of its size */
  private flare(s: Sprite, alpha: number, duration: number, at: number, from = 0.5): void {
    const k = s.scale.x;
    s.alpha = 0;
    this.tl.fromTo(s, { alpha }, { alpha: 0, duration, ease: "power2.out", immediateRender: false }, at); // not-look: a light goes out
    this.tl.fromTo(s.scale, { x: k * from, y: k * from }, { x: k, y: k, duration, ease: "power2.out", immediateRender: false }, at); // not-look: the same
  }

  private direct(): void {
    const T = this.tl, B = O.burst, D = O.dial, L = O.lamps, n = this.o.days;
    T.fromTo(this.dim, { alpha: 0 }, { alpha: O.dim.alpha, duration: O.dim.duration }, 0);
    // the star falls and bursts
    T.fromTo(this.star, { y: O.star.from, visible: true }, { y: O.y, duration: O.star.duration, ease: O.star.ease }, 0);
    T.fromTo(this.star.children[1], { rotation: O.star.turn * D2R }, { rotation: 0, duration: O.star.duration, ease: O.star.ease }, 0);
    T.set(this.star, { visible: false }, B.at);
    this.flash.y = this.wave.y = O.y;
    this.flare(this.flash, 1, B.glow.duration, B.at);
    const wk = this.wave.scale.x, w0 = wk * (B.wave.from / B.wave.to);
    this.wave.alpha = 0;
    T.fromTo(this.wave, { alpha: B.wave.alpha }, { alpha: 0, duration: B.wave.duration, ease: B.wave.ease, immediateRender: false }, B.at);
    T.fromTo(this.wave.scale, { x: w0, y: w0 }, { x: wk, y: wk, duration: B.wave.duration, ease: B.wave.ease, immediateRender: false }, B.at);
    T.call(() => {
      haptic("big");
      this.sparks(B.sparks, B.power, 1, 0);
    }, undefined, B.at);
    // the coin
    this.turn.a = -D.turns * TAU;
    this.medal.visible = false;
    T.set(this.medal, { visible: true }, D.at);
    T.to(this.turn, { a: 0, duration: D.duration, ease: D.ease }, D.at);
    T.fromTo(this.medal.scale, { x: D.from, y: D.from }, { ...lettersLook.rest, duration: D.duration, ease: D.pop }, D.at);
    // the light, the sun behind it, the ribbon
    const H = O.halo, S = O.sun, R = O.ribbon;
    T.fromTo(this.halo, { alpha: 0 }, { alpha: H.alpha, duration: H.duration }, H.at);
    if (this.rays) T.fromTo(this.rays, { alpha: 0 }, { alpha: O.rays.alpha, duration: H.duration }, S.at);
    T.fromTo(this.sunHold, { alpha: 0, rotation: S.turn * D2R }, { alpha: 1, rotation: 0, duration: S.duration, ease: D.ease }, S.at);
    T.fromTo(this.sunHold.scale, { x: S.from, y: S.from }, { ...lettersLook.rest, duration: S.duration, ease: S.ease }, S.at);
    T.fromTo(this.ribbon, { y: () => this.cy + R.from * this.k, rotation: R.turn * D2R }, { y: () => this.cy + R.y * this.k, rotation: 0, duration: R.duration, ease: R.ease }, R.at);

    // the lamps light one by one and the number counts with them
    this.num.alpha = this.day.alpha = this.shine.alpha = this.lampGlow.alpha = 0;
    for (const c of this.count) c.visible = false;
    for (const l of this.lamps) l.alpha = 0;
    T.to(this.day, { alpha: 1, duration: O.day.duration }, L.at);
    const step = (i: number): number => L.at + L.span * Math.pow(n > 1 ? i / (n - 1) : 1, L.slow);
    const gk = this.lampGlow.scale.x;
    this.lamps.forEach((lamp, i) => {
      const at = step(i), k = lamp.scale.x;
      T.call(() => {
        this.show(i + 1);
        this.lampGlow.position.copyFrom(lamp.position);
        if (i % L.tick === 0) haptic("tick");
      }, undefined, at);
      T.to(this.lit[i], { v: 1, duration: L.duration }, at);
      T.fromTo(lamp.scale, { x: k * L.pop, y: k * L.pop }, { x: k, y: k, duration: L.duration, immediateRender: false }, at);
    });
    T.fromTo(this.lampGlow, { alpha: 0 }, { alpha: L.glow.alpha, duration: O.num.in }, L.at);
    T.to(this.lampGlow.scale, { x: gk * L.pop, y: gk * L.pop, duration: L.span }, L.at);
    T.to(this.lampGlow, { alpha: 0, duration: L.duration }, step(n - 1));

    // the last lamp: the number lands, everything flashes
    const W = O.whole, N = O.num, land = step(n - 1) + L.duration / 2;
    T.call(() => {
      for (const c of this.count) c.visible = false;
      this.num.alpha = 1;
      this.whole = true;
      haptic("win");
      this.sparks(W.sparks, W.power, W.from, L.r);
      this.shineAgain();
    }, undefined, land);
    T.fromTo(this.num.scale, { x: N.land, y: N.land }, { ...lettersLook.rest, duration: N.duration, ease: N.ease, immediateRender: false }, land);
    T.fromTo(this.coin.scale, { y: W.bump }, { y: 1, duration: N.duration, ease: N.ease, immediateRender: false }, land); // not-look: 1 is its own size
    this.flare(this.shine, W.glow.alpha, W.duration, land);

    // the date and «ПОДРОБНЕЕ»; then it waits for a tap (its time at most)
    const A = O.date, M = O.more;
    T.fromTo(this.date, { alpha: 0, y: A.y + A.rise }, { alpha: 1, y: A.y, duration: A.duration, ease: D.ease }, land + A.after);
    T.fromTo(this.moreBtn, { alpha: 0 }, { alpha: 1, duration: M.duration }, land + M.after);
    T.fromTo(this.moreBtn.scale, { x: M.from, y: M.from }, { ...lettersLook.rest, duration: M.duration, ease: D.pop }, land + M.after);
    const ready = land + M.after + M.duration;
    T.addPause(ready, () => {
      this.waits = true;
      if (this.passed) return void T.play();
      this.holdCall = gsap.delayedCall(M.hold, () => this.go());
    });

    // the words go, the coin spins into the stars chip
    const F = O.fly, out = ready + 0.001; // not-look: just past the pause
    // (where the chip is, is read as the flight starts)
    T.to(this.core, { x: () => this.o.target().x, duration: F.duration, ease: F.easeX }, out);
    T.to(this.core, { y: () => this.o.target().y - O.y * this.k * F.to, duration: F.duration, ease: F.easeY }, out);
    T.to(this.words, { alpha: 0, duration: F.words }, out);
    T.to(this.ribbon, { y: `+=${F.ribbonUp}`, alpha: 0, duration: F.words, ease: F.easeX }, out);
    T.to(this.turn, { a: F.turns * TAU, duration: F.duration, ease: F.easeX }, out);
    T.to(this.core.scale, { x: () => this.k * F.to, y: () => this.k * F.to, duration: F.duration, ease: F.shrink }, out);
    T.to(this.core, { alpha: 0, duration: F.fade }, out + F.duration - F.fade);
    T.to(this.dim, { alpha: 0, duration: F.duration, ease: F.easeX }, out);
    T.call(() => this.end(), undefined, out + F.duration);
  }

  /** the letter of a figure 0–9 */
  private figure(v: number): Sprite {
    return this.figures[v >> 1].parts[v % 2];
  }

  /** the counting number says `v`: its figures side by side round the middle */
  private show(v: number): void {
    const s = String(v), adv = this.num.textWidth / this.count.length;
    this.count.forEach((c, i) => {
      c.visible = i < s.length;
      if (!c.visible) return;
      c.texture = this.figure(Number(s[i])).texture;
      c.x = (i - (s.length - 1) / 2) * adv;
    });
  }

  /** `n` sparks from each of `points` places on the circle `r` round the medallion's middle */
  private sparks(n: number, power: number, points: number, r: number): void {
    if (this.lite) return;
    const p = this.medal.toGlobal({ x: 0, y: 0 });
    for (let i = 0; i < points; i++) {
      const a = (i / points) * TAU;
      sparks(this.o.fx, p.x + Math.cos(a) * r * this.k, p.y + Math.sin(a) * r * this.k, n, power * this.k);
    }
  }

  /** a glint runs through the number now and then */
  private shineAgain(): void {
    if (this.ended) return;
    glint(this.num);
    this.shineCall = gsap.delayedCall(O.whole.shine, () => this.shineAgain());
  }

  /** the wait is over: it flies into the chip */
  private go(): void {
    if (this.passed) return;
    this.passed = true;
    this.holdCall?.kill();
    if (this.tl.paused()) this.tl.play();
  }

  /** the room's frame: the coin's turn, the lamps' running light, the sun, the ribbon's sway */
  update(time: number): void {
    if (this.ended) return;
    const c = Math.abs(Math.cos(this.turn.a));
    this.coin.scale.x = c < O.dial.edge ? O.dial.edge : c;
    this.medal.y = O.y + O.float.px * Math.sin((time / O.float.period) * TAU);
    this.sun.rotation = (time / O.sun.period) * TAU;
    this.halo.width = this.halo.height = O.halo.size * (O.halo.lo + (O.halo.hi - O.halo.lo) * wave(time, O.halo.period));
    if (this.rays) this.rays.rotation = (time / O.rays.period) * TAU;
    const L = O.lamps, n = this.lamps.length;
    for (let i = 0; i < n; i++) {
      const run = this.whole ? L.lo + (1 - L.lo) * wave(time / L.period - (i / n) * L.waves, 1) : 1;
      this.lamps[i].alpha = this.lit[i].v * run;
    }
    for (let i = 0; i < this.glints.length; i++) {
      this.glints[i].visible = this.whole;
      this.glints[i].tick(time);
    }
    const R = O.ribbon;
    if (this.tl.time() > R.at + R.duration) this.ribbon.rotation = Math.sin((time / R.sway.period) * TAU) * R.sway.deg * D2R;
    this.ribbon.update(time);
    this.moreBtn.update(time);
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
    this.shineCall?.kill();
    gsap.killTweensOf([this.turn, ...this.lit]);
    const all: Container[] = [];
    const walk = (c: Container): void => {
      all.push(c);
      c.children.forEach((k) => walk(k as Container));
    };
    // its parts are its own once the last step has put them in; before that they stand alone
    const parts: (Container | undefined)[] = [this, this.dim, this.core, this.words, this.medal, this.halo, this.rays ?? undefined, this.sunHold, this.coin, this.dial, this.star, this.wave, this.flash, this.shine, this.lampGlow, ...this.glints, this.ribbon, ...this.figures, this.num, this.day, this.date, this.moreBtn];
    for (const p of parts) if (p && !p.destroyed && (p === this || !p.parent)) walk(p);
    for (const c of all) gsap.killTweensOf([c, c.scale, c.pivot]);
    for (const p of parts) if (p && !p.destroyed && (p === this || !p.parent)) p.destroy({ children: true, context: true });
  }
}
