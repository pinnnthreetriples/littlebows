// THE HOME'S SECOND SLIDE: the secret room's night wheel under its own sky, a swipe away from the day wheel (owner 2026-12-19).
// Both wheels ride a turntable driven by ONE progress value `p` (0 day … 1 night) that a finger and the snap both set: they roll
// as they move, the sky dissolves in with depth (scenes/homeSky.ts), clouds rise at the foot, the ticket hops out and the plaque pops in.
// An EDGE TAB (a capsule half behind the screen's edge at the wheel's middle, a chevron pointing out) is the way to the other
// slide. With a key the night wheel is alive and a tap on it (or the plaque) pops the DOOR out of its heart
// and takes the way in (fx/portal.ts); without one it is as bright, with a golden lock on its hub, and a tap shakes the lock.
// Every look value: design/parts/slide.ts.
import gsap from "gsap";
import { Color, Container, Rectangle, Sprite } from "pixi.js";
import { isLoaded, tex } from "../core/assets";
import { haptic } from "../core/telegram";
import { ease, palette, touch } from "../design/tokens";
import { slideLook } from "../design/parts/slide";
import { homeLook as H } from "../design/parts/home";
import { roomLook } from "../design/parts/room";
import { pedestalLook } from "../design/parts/pedestal";
import { wheelLook } from "../design/parts/wheel";
import { clamp01, D2R, lerp, outBack, smooth, TAU } from "../fx/curves";
import { sparks, type Emitter } from "../fx/particles";
import { glow as glowTex, haloNight, rays as raysTex, ring as ringTex } from "../fx/textures";
import type { DoorSpot } from "../fx/portal";
import { WheelView } from "../games/wheel/view";
import { RO } from "../games/wheel/geometry";
import { pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { blit } from "../ui/pixi/painter";
import { HomeDoor } from "./homeDoor";
import { EdgeTab, NightCta } from "./homeNightCta";
import { Sky } from "./homeSky";
import { getRoom, getWallet, keysShown } from "../services/game";
import { tickFast } from "../games/wheel/round";

const S = slideLook;
const grey = (k: number): number => new Color([k, k, k]).toNumber();
const mixTint = (a: number, b: number, u: number): number => {
  const x = new Color(a).toArray(), y = new Color(b).toArray();
  return new Color([lerp(x[0], y[0], u), lerp(x[1], y[1], u), lerp(x[2], y[2], u)]).toNumber();
};

/** What the home tells the slide about its hero (page coordinates; the sky and the sweep are on the screen). */
export interface SlideFrame {
  W: number; H: number;
  /** the hero's middle, the day wheel's heart, its scale, the hero's width and its top / foot */
  cx: number; wy: number; s: number; hw: number; top: number; bot: number;
  /** the hero box's top and scale (the home's own composition) */
  compTop: number; k: number;
  land: boolean; rtl: boolean;
  /** where the ticket stands (the plaque takes its place), and its scale */
  cta: { x: number; y: number; s: number };
}

/** What the slide uses of the home. */
export interface SlideHost {
  /** the day wheel and what changes with it */
  day: { wheel: WheelView; ticket: Container; lamps: Sprite[] };
  fx: Emitter;
  /** the page's scroll, and whether it is being dragged by a finger (a vertical gesture is the page's) */
  pageY(): number;
  scrolled(): boolean;
  /** the home is idle: no game, no sheet, no tutorial, no scene change */
  can(): boolean;
  /** the tutorial's lit window is open (the tab's glow tones down) */
  lit(): boolean;
  /** a swipe is under way: the page's taps are off */
  hold(on: boolean): void;
  /** a tap on the night wheel or the plaque */
  enter(): void;
  noKey(): void;
}

export class NightSlide {
  /** the sky and its sweep: the screen's, under the page */
  readonly sky = new Sky();
  /** the night wheel with its light, clouds and the door: in the page, under the ticket */
  readonly below = new Container({ label: "nightBelow" });
  /** the plaque, the tap zones and the edge tabs: in the page, over the ticket */
  readonly above = new Container({ label: "nightAbove" });
  /** 0 day … 1 night (a spring may take it a hair past the ends) */
  p = 0;
  /** the slide that is shown (or is being gone to) */
  rest: 0 | 1 = 0;
  /** a finger or a snap has it */
  moving = false;
  /** how much of the day is left to show: the hero's halo follows it */
  dayShare = 1;
  /** whether the day backdrop is still seen (the sweep has not covered it) */
  dayBackdrop = true;
  /** a swipe started on the hero and is horizontal: the page's scroll leaves the touch alone */
  claimed = false;

  private wheel: WheelView;
  private holder = new Container({ label: "nightWheel" });
  private back = new Container({ label: "nightLight" });
  private halo = new Sprite(haloNight());
  private rays: Sprite[] = [];
  private lockGlow = new Sprite(glowTex());
  private lockShadow = new Sprite(glowTex());
  private lock = new Container({ label: "padlock" });
  private lockRing: Sprite;
  private lockStar: Sprite;
  private clouds: Sprite[] = [];
  private cloudFront = new Container({ label: "nightClouds" });
  private cta = new NightCta();
  /** the tabs: to the night (on the day slide) and to the day (on the night slide); at the screen's right and left edges, mirrored for right-to-left */
  private tabs: { night: EdgeTab; day: EdgeTab } | null = null;
  private zones = { night: new Container({ label: "nightTap" }), plaque: new Container({ label: "plaqueTap" }) };
  private door: HomeDoor | null = null;
  private ring = new Sprite(ringTex());
  private flare = new Sprite(haloNight());
  private f: SlideFrame | null = null;
  private t = 0;
  /** layout results */
  private rim = 0;
  private sN = 1;
  private D = 0;
  private tabOn = false;
  /** the wheels' last rolls (the rim turns by the change) */
  private rollD = 0;
  /** the touch on the hero, before it is told horizontal or vertical */
  private down: { id: number; x: number; y: number; p0: number; samples: { x: number; t: number }[]; decided: boolean } | null = null;
  private warming = false;
  private warmCall: gsap.core.Tween | null = null;
  /** frozen (the game's camera is in) and the camera's place */
  private q = 0;
  /** the snap's spring: where to, its speed (p/s), who waits for it */
  private spring: { to: 0 | 1; v: number; done: (() => void)[] } | null = null;
  private settledAt = 0;
  /** the lock's scale and alpha; the entry's step back */
  private lk = { s: 1, a: 1 };
  private step = { v: 0 };
  private awake = false;
  private inited = false;
  private entering = false;

  constructor(private host: SlideHost) {
    this.wheel = new WheelView(getRoom(), { night: true, pedestal: 1, onTick: (sp) => tickFast(sp) && haptic("tick") });
    // the night wheel: its light, the wheel, the veil of sleep, the padlock
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.back.addChild(this.halo);
    for (const [k, a] of [["n1", H.life2.ray1Alpha], ["n2", H.life2.ray2Alpha]] as const) {
      const r = new Sprite(raysTex(k, S.light.ray, 0.5));
      r.anchor.set(0.5);
      r.blendMode = "add";
      r.alpha = a;
      this.rays.push(r);
      this.back.addChild(r);
    }
    // the lock: the door's lock pictures baked once at a size that is crisp, on a soft dark shadow, a warm light behind it
    const L = S.sleep.lock;
    this.lockShadow.anchor.set(0.5);
    this.lockShadow.tint = palette[L.shadow.color];
    this.lockShadow.width = this.lockShadow.height = L.ring * L.shadow.w;
    this.lockShadow.alpha = L.shadow.alpha;
    this.lockShadow.y = L.shadow.dy;
    this.lockGlow.anchor.set(0.5);
    this.lockGlow.blendMode = "add";
    this.lockGlow.tint = palette[L.glow.tint];
    this.lockGlow.width = this.lockGlow.height = L.ring * L.glow.w;
    this.lockRing = new Sprite(bakeLock("dr2_lock_ring"));
    this.lockStar = new Sprite(bakeLock("dr2_lock_star"));
    this.lockRing.anchor.set(0.5);
    this.lockStar.anchor.set(0.5);
    this.lockRing.width = this.lockRing.height = L.ring;
    this.lockStar.width = this.lockStar.height = L.star;
    this.lock.addChild(this.lockShadow, this.lockGlow, this.lockRing, this.lockStar);
    this.holder.addChild(this.wheel.root, this.lock);
    // clouds: the room's picture, three of them (the first behind the wheel)
    for (const w of S.clouds.widths) {
      const c = pic("nb_cloud", w, 0.5, S.clouds.anchorY);
      c.alpha = 0;
      this.clouds.push(c);
    }
    this.cloudFront.addChild(this.clouds[1], this.clouds[2]);
    this.ring.anchor.set(0.5);
    this.ring.blendMode = "add";
    this.ring.alpha = 0;
    this.flare.anchor.set(0.5);
    this.flare.blendMode = "add";
    this.flare.alpha = 0;
    this.below.addChild(this.back, this.clouds[0], this.holder, this.cloudFront, this.ring, this.flare);
    this.tabs = { night: new EdgeTab(1, 1, () => void this.goTo(1)), day: new EdgeTab(0, -1, () => void this.goTo(0)) };
    // the tap zones (page coordinates; their areas are set by the layout)
    pressable(this.zones.night, () => this.tapNight(), { scale: 1 });
    pressable(this.zones.plaque, () => this.tapNight(), { scale: 1 });
    for (const z of Object.values(this.zones)) z.eventMode = "none";
    this.above.addChild(this.zones.night, this.zones.plaque, this.cta, this.tabs.night, this.tabs.day);
    this.syncKeys();
  }

  // ---------------------------------------------------------------- layout
  layout(f: SlideFrame): void {
    this.f = f;
    this.rim = RO * f.s;
    this.sN = (f.s * RO) / this.wheel.ro;
    const sr = S.turn.rest;
    // the tabs stand at the screen's edges: only where the hero has the whole width
    this.tabOn = !f.land && Math.abs(f.W - f.hw) <= S.tab.maxGap;
    // from the middle to where the neighbour waits, out of the screen (in a wide window: just out of the hero)
    this.D = (f.land ? f.hw / 2 : Math.max(f.hw / 2, f.W - f.cx)) + this.rim * sr;
    this.sky.layout({ W: f.W, H: f.H, wy: f.wy, wheelK: this.sN, rtl: f.rtl });
    // the stand: the room's, as much of it as the hero's foot leaves room for
    const foot = f.wy + this.footUnits() * this.sN;
    this.wheel.stand!.ped.v = clamp01(1 - Math.max(0, foot - f.bot) / S.stand.over);
    // the light behind the wheel
    this.halo.width = this.halo.height = S.light.halo * f.hw;
    for (const r of this.rays) r.width = r.height = S.light.rays * f.hw;
    // clouds at the hero's foot
    this.clouds.forEach((c, i) => c.scale.set((S.clouds.widths[i] / c.texture.width) * f.k));
    // the tabs: their edges
    if (this.tabs) {
      const right = f.rtl ? this.tabs.day : this.tabs.night, left = f.rtl ? this.tabs.night : this.tabs.day;
      right.edge = f.W;
      left.edge = 0;
      right.y = left.y = f.wy;
    }
    this.zones.night.hitArea = { contains: (x: number, y: number) => Math.hypot(x - f.cx, y - f.wy) <= this.rim };
    // the plaque stands where the ticket does, its widest face inside the screen
    const half = (S.plaque.need.w / 2) * f.cta.s, ctaX = Math.max(half + S.plaque.edge, Math.min(f.W - half - S.plaque.edge, f.cta.x));
    const pw = Math.max(touch.min, half * 2), ph = Math.max(touch.min, (S.plaque.h + S.plaque.tag.y) * f.cta.s);
    this.zones.plaque.hitArea = new Rectangle(ctaX - pw / 2, f.cta.y - ph / 2, pw, ph);
    this.cta.position.set(ctaX, f.cta.y);
    this.door?.position.set(f.cx, f.wy);
    this.update(0, this.t, this.q);
  }

  /** how far under its heart the night wheel's stand goes, in the wheel's units */
  private footUnits(): number {
    return pedestalLook.layout.night.foot * wheelLook.night.unit;
  }

  // ---------------------------------------------------------------- the frame
  /** every frame: `dt` ms, `t` s, `q` the game camera's place (0 home) */
  update(dt: number, t: number, q: number): void {
    const f = this.f;
    if (!f) return;
    this.t = t;
    this.q = q;
    this.stepSpring(dt / 1000);
    const eps = S.snap.eps, p = this.p, pc = clamp01(p), dir = f.rtl ? -1 : 1;
    const ui = 1 - smooth(0, S.game.fade, q);
    // ---- the turntable: the wheels' places, sizes, brightness, and the roll of their rims
    const dayK = lerp(1, S.turn.rest, p), nightK = lerp(S.turn.rest, 1, p);
    const dayX = f.cx - dir * p * this.D, nightX = f.cx + dir * (1 - p) * this.D;
    const e = smooth(S.turn.dimEase[0], S.turn.dimEase[1], pc);
    // the rims roll by the way travelled over their radius; the roll is 0 where a wheel rests (the day's at p = 0, the night's
    // at p = 1), so each lands on its own rest angle: the night's stands as in the room (theta 0), the day's as it always did
    const dayRoll = (dayX - f.cx) / (this.rim * dayK), nightRoll = (nightX - f.cx) / (this.rim * nightK);
    const W = this.wheel;
    this.dayState = { x: dayX, k: dayK, grey: lerp(1, S.turn.dim, e), roll: dayRoll - this.rollD, on: pc < 1 - eps };
    this.rollD = dayRoll;
    W.S.theta = nightRoll;
    const nightOn = pc > eps || this.warming;
    this.holder.visible = this.back.visible = nightOn;
    this.holder.alpha = pc > eps ? Math.max(S.swipe.warm, smooth(0, S.turn.fade, pc)) : S.swipe.warm;
    this.holder.position.set(nightX, f.wy);
    const stepBack = lerp(1, S.entry.back.scale, this.step.v);
    this.holder.scale.set(this.sN * nightK * stepBack);
    // coming in it is a touch dim, at the door a touch more
    W.root.tint = grey(lerp(S.turn.dim, 1, e) * lerp(1, S.entry.back.dim, this.step.v));
    if (nightOn) W.update(dt, t);
    // ---- the light behind the wheel, the lock on the hub
    this.back.position.set(nightX, f.wy);
    this.halo.alpha = S.light.haloAlpha * pc;
    this.rays[0].rotation = (t / H.life2.rays1S) * TAU;
    this.rays[1].rotation = H.life.ray2Phase - (t / H.life2.rays2S) * TAU;
    this.rays.forEach((r, i) => (r.alpha = (i ? H.life2.ray2Alpha : H.life2.ray1Alpha) * pc));
    this.lock.visible = this.lk.a > eps;
    this.lock.alpha = this.lk.a;
    const L = S.sleep.lock;
    this.lock.scale.set(this.lk.s);
    this.lock.rotation = L.sway * D2R * Math.sin((t / L.period) * TAU);
    this.lockStar.rotation = -this.lock.rotation * 2;
    this.lockGlow.alpha = L.glow.alpha * (1 - L.glow.amp * (0.5 + 0.5 * Math.cos((t / L.glow.period) * TAU)));
    // ---- the sky and its sweep, the day backdrop that goes under it
    this.sky.set(p, this.host.fx, this.warming ? S.swipe.warm : 0);
    this.dayBackdrop = pc < 1 - eps;
    this.dayShare = 1 - smooth(S.sky.fade[0], S.sky.fade[1], pc);
    // ---- clouds rise at the foot, sink away
    this.clouds.forEach((c, i) => {
      const u = smooth(S.clouds.from + i * S.clouds.stagger, S.clouds.from + i * S.clouds.stagger + 0.5, pc);
      const [fx, up] = S.clouds.at[i];
      c.visible = u > eps;
      c.alpha = S.clouds.alpha * u;
      c.position.set(f.cx + fx * f.hw, f.bot - up * f.k + (1 - u) * S.clouds.rise * f.k);
      c.pivot.x = S.clouds.swing * Math.sin((t / (S.clouds.period - i)) * Math.PI);
    });
    // ---- the ticker's lamps, the main button's swap
    const lampTint = mixTint(palette.white, palette[S.lamps.tint], pc);
    for (const l of this.host.day.lamps) l.tint = lampTint;
    const out = 1 - smooth(0, S.swap.at, pc), into = smooth(S.swap.at, 1, pc);
    this.host.day.ticket.visible = out > eps;
    this.host.day.ticket.scale.set(out);
    this.host.day.ticket.rotation = (1 - out) * S.swap.spin * D2R * dir;
    this.host.day.ticket.alpha = out;
    this.cta.visible = into > eps && ui > eps;
    this.cta.scale.set(f.cta.s * outBack(into));
    this.cta.rotation = (1 - into) * -S.swap.spin * D2R * dir;
    this.cta.alpha = clamp01(into * 2);
    this.cta.live(t);
    // ---- the edge tabs: the way to the other slide slides out as the slide comes to rest and in as the other leaves
    const tabs = this.tabs!;
    const outK = this.tabOn ? 1 - smooth(0, S.tab.outAt, pc) : 0, inK = this.tabOn ? smooth(S.tab.inAt, 1, pc) : 0;
    const lit = this.host.lit();
    tabs.night.live(outK * ui, t, lit);
    tabs.day.live(inK * ui, t, lit);
    // ---- the tap zones
    this.above.alpha = ui;
    this.above.visible = ui > eps;
    const still = !this.moving && !this.entering && q <= 0 && this.host.can();
    this.zones.night.eventMode = still && this.rest === 1 ? "static" : "none";
    this.zones.plaque.eventMode = this.zones.night.eventMode;
    tabs.night.eventMode = still && this.tabOn && this.rest === 0 ? "static" : "none";
    tabs.day.eventMode = still && this.tabOn && this.rest === 1 ? "static" : "none";
    // ---- the door
    if (this.door?.visible) this.door.update(t);
  }

  /** what the home's frame reads for the day wheel (it applies them after it has placed it) */
  dayState = { x: 0, k: 1, grey: 1, roll: 0, on: true };

  /** Puts the day wheel where the turntable has it (the home calls this after its own placing of the wheel). */
  dayApply(wheel: WheelView): void {
    const d = this.dayState, r = wheel.root;
    r.x += d.x - (this.f?.cx ?? d.x);
    r.scale.set(r.scale.x * d.k);
    r.tint = grey(d.grey);
    r.visible = d.on;
    wheel.S.theta += d.roll;
  }

  // ---------------------------------------------------------------- gestures and the snap
  /** a place in the hero (page coordinates) */
  private inHero(x: number, y: number): boolean {
    const f = this.f;
    return !!f && x >= f.cx - f.hw / 2 && x <= f.cx + f.hw / 2 && y >= f.top && y <= f.bot;
  }

  private can(): boolean {
    return !!this.f && this.q <= 0 && !this.entering && this.host.can();
  }

  /** Listens on the canvas for the swipe: it follows the finger, and lets go with a spring. Returns the remover. */
  listen(cv: HTMLCanvasElement): () => void {
    const W = S.swipe;
    const onDown = (e: PointerEvent) => {
      if (!this.can()) return;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top - this.host.pageY();
      if (!this.inHero(x, y)) return;
      this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, p0: this.p, samples: [{ x: e.clientX, t: performance.now() }], decided: false };
      this.warm();
    };
    const onMove = (e: PointerEvent) => {
      const d = this.down;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.decided) {
        if (Math.hypot(dx, dy) < W.decide) return;
        d.decided = true;
        // the page already scrolls under this finger, or the move is more up and down than across: not a swipe
        if (this.host.scrolled() || Math.abs(dx) < Math.abs(dy) * W.ratio || !this.can()) {
          this.down = null;
          return;
        }
        this.claimed = true;
        this.moving = true;
        this.stopSpring();
        this.host.hold(true);
        // the slide follows from where it was when the finger came down
        d.x = e.clientX;
        d.p0 = this.p;
      }
      if (!this.claimed) return;
      const dir = this.f?.rtl ? -1 : 1, raw = d.p0 - ((e.clientX - d.x) * dir) / Math.max(1, this.D);
      this.p = raw < 0 ? raw * W.rubber : raw > 1 ? 1 + (raw - 1) * W.rubber : raw;
      const now = performance.now();
      d.samples.push({ x: e.clientX, t: now });
      while (d.samples.length > 1 && now - d.samples[0].t > W.window * 1000) d.samples.shift();
    };
    const onUp = (e: PointerEvent) => {
      const d = this.down;
      if (!d || e.pointerId !== d.id) return;
      this.down = null;
      this.unwarm();
      if (!this.claimed) return;
      this.claimed = false;
      const a = d.samples[0], b = d.samples[d.samples.length - 1], dir = this.f?.rtl ? -1 : 1;
      const v = b.t > a.t ? (-(b.x - a.x) * dir) / Math.max(1, this.D) / ((b.t - a.t) / 1000) : 0;
      const to: 0 | 1 = Math.abs(v) > W.flick ? (v > 0 ? 1 : 0) : this.p > 0.5 ? 1 : 0;
      void this.goTo(to, v);
      setTimeout(() => this.host.hold(false), 0);
    };
    cv.addEventListener("pointerdown", onDown);
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onUp);
    return () => {
      cv.removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
    };
  }

  /** A touch that may become a swipe: the night's pictures go to the GPU now, drawn at a whisper. */
  private warm(): void {
    this.warmCall?.kill();
    this.warming = true;
  }
  private unwarm(): void {
    this.warmCall?.kill();
    this.warmCall = gsap.delayedCall(S.swipe.warmHold, () => (this.warming = false));
  }

  /** The snap to a slide on a spring that starts at speed `v` (p/s: the finger's); resolves when it is there. */
  goTo(slide: 0 | 1, v = 0): Promise<void> {
    if (!this.f || this.entering) return Promise.resolve();
    if (!this.moving && Math.abs(this.p - slide) <= S.snap.eps) {
      this.rest = slide;
      return Promise.resolve();
    }
    const waiting = this.spring?.done ?? [];
    this.moving = true;
    this.rest = slide;
    this.warming = true;
    return new Promise((done) => {
      this.spring = { to: slide, v: Math.max(-S.snap.vMax, Math.min(S.snap.vMax, v)), done: [...waiting, done] };
    });
  }

  /** the spring's frame: `dt` s, cut in steps so a long frame does not throw it */
  private stepSpring(dt: number): void {
    const sp = this.spring;
    if (!sp) return;
    const K = S.snap;
    for (let left = Math.min(dt, K.longest); left > 0; left -= K.step) {
      const h = Math.min(K.step, left);
      sp.v += (-K.stiffness * (this.p - sp.to) - K.damping * sp.v) * h;
      this.p += sp.v * h;
    }
    if (Math.abs(this.p - sp.to) > K.eps || Math.abs(sp.v) > K.still) return;
    this.spring = null;
    this.p = sp.to;
    this.moving = false;
    this.warmCall?.kill();
    this.warming = false;
    this.arrived(sp.to);
    for (const d of sp.done) d();
  }

  private stopSpring(): void {
    const sp = this.spring;
    this.spring = null;
    if (sp) for (const d of sp.done) d();
  }

  /** At once, with no show (the demo's `slide=night`, a layout that must not animate). */
  jump(slide: 0 | 1): void {
    this.stopSpring();
    this.p = this.rest = slide;
    this.moving = false;
    this.settledAt = slide;
  }

  /** the freeze of the game's camera and the checks */
  get atDay(): boolean {
    return this.rest === 0 && !this.moving && this.p <= S.snap.eps;
  }
  state(): { p: number; slide: number; locked: boolean } {
    return { p: +this.p.toFixed(3), slide: this.rest, locked: !this.awake };
  }
  /** the checks hold p at a value (a mid-way frame): null lets it go to the nearest slide */
  hold(p: number | null): void {
    this.stopSpring();
    if (p === null) {
      void this.goTo(this.p > 0.5 ? 1 : 0);
      return;
    }
    this.moving = true;
    this.warming = true;
    this.p = p;
  }

  /** the slide has come: its wheel's stars, a tick, the jewel's spring */
  private arrived(slide: 0 | 1): void {
    if (slide === this.settledAt) return;
    this.settledAt = slide;
    const f = this.f;
    if (!f) return;
    haptic("tick");
    const y = f.wy + this.host.pageY();
    sparks(this.host.fx, f.cx, y, S.arrive.sparks, S.arrive.power);
  }

  // ---------------------------------------------------------------- keys
  /** The wallet's keys changed (or the owner's practice): the wheel wakes or falls asleep, the plaque swaps. */
  syncKeys(): void {
    const n = keysShown(getWallet().keys);
    this.cta.setKeys(n);
    const awake = n > 0;
    if (this.inited && awake === this.awake) return;
    const seen = this.inited && this.rest === 1 && this.p >= 1 - S.snap.eps && this.q <= 0;
    this.inited = true;
    this.awake = awake;
    this.cta.show(awake, !seen);
    gsap.killTweensOf(this.lk);
    if (!seen) {
      this.lk.s = 1;
      this.lk.a = awake ? 0 : 1;
      return;
    }
    const f = this.f;
    if (awake) {
      // a key: the lock bursts open, the lamps run a wave
      const K = S.wake;
      gsap.to(this.lk, { s: K.lock.to, a: 0, duration: K.lock.duration, ease: K.lock.ease });
      if (f) sparks(this.host.fx, f.cx, f.wy + this.host.pageY(), K.sparks, K.power);
      this.ringBurst(K.ring.to, K.ring.duration);
      this.wave();
      haptic("tick");
    } else {
      const K = S.sleepAgain;
      gsap.fromTo(this.lk, { s: K.from, a: 0 }, { s: 1, a: 1, duration: K.duration, ease: K.ease });
    }
  }

  /** the lamps light in a running wave */
  private wave(): void {
    const s = this.wheel.S;
    s.lamps = "win";
    s.winT = this.t;
    s.flashAll = 1;
    gsap.delayedCall(S.wake.wave, () => (s.lamps = "idle"));
  }

  private ringBurst(to: number, duration: number): void {
    const f = this.f;
    if (!f) return;
    const r = this.ring;
    r.position.set(f.cx, f.wy);
    r.width = r.height = 0;
    gsap.killTweensOf(r);
    r.alpha = S.entry.ring.alpha;
    const size = this.rim * 2 * to;
    gsap.to(r, { width: size, height: size, duration, ease: ease.out });
    gsap.to(r, { alpha: 0, duration, ease: ease.in });
  }

  // ---------------------------------------------------------------- the way in
  /** A tap on the night wheel or the plaque. */
  private tapNight(): void {
    if (this.entering || !this.can()) return;
    if (this.awake) this.host.enter();
    else {
      this.shake();
      haptic("error");
      this.host.noKey();
    }
  }

  /** no key: the padlock shakes (the door's old knock) */
  shake(): void {
    gsap.fromTo(this.lock, { x: S.knock.x * this.wheel.ro }, { x: 0, duration: S.knock.duration, ease: S.knock.ease });
  }

  /**
   * The door pops out of the wheel's heart: the wheel steps back and dims, the door grows on a back-out spring with a flare
   * and a ring of sparks. Resolves with the spot the way in (fx/portal.ts) flies from, once the door stands.
   */
  async popDoor(): Promise<DoorSpot> {
    const f = this.f!, E = S.entry;
    this.entering = true;
    const door = (this.door ??= this.buildDoor());
    const k = (E.size * this.rim * 2) / (roomLook.door.layout.frame.h * roomLook.door.layout.restScale);
    door.visible = true;
    door.position.set(f.cx, f.wy);
    door.baseY = f.wy;
    door.scale.set(0);
    const place = (): void => void door.position.set(this.holder.x, f.wy);
    place();
    const tl = gsap.timeline();
    tl.to(this.step, { v: 1, duration: E.back.duration, ease: E.back.ease }, 0);
    tl.to(door.scale, { x: k, y: k, duration: E.pop.duration, ease: E.pop.ease }, E.pop.at);
    tl.call(() => {
      haptic("big");
      sparks(this.host.fx, f.cx, f.wy + this.host.pageY(), E.sparks.count, E.sparks.power);
      this.ringBurst(E.ring.to, E.ring.duration);
      this.flareUp();
    }, [], E.pop.at);
    tl.set({}, {}, E.pop.at + E.pop.duration + E.hold);
    await tl;
    const me = this;
    const away = { value: false };
    return {
      frameAt: () => door.frameAt(),
      keyAt: () => me.cta.keyAt(),
      dimKey: (a: number) => me.cta.dimKey(a),
      get away() {
        return away.value;
      },
      set away(v: boolean) {
        away.value = v;
        // the trip is away with the door; if it is called back (the room did not build) the door goes into the wheel again
        if (v) door.visible = false;
        else me.popBack();
      },
    };
  }

  /** a flare out of the hub as the door pops */
  private flareUp(): void {
    const f = this.f, r = this.flare;
    if (!f) return;
    r.position.set(f.cx, f.wy);
    r.width = r.height = this.rim * 2 * S.entry.flare.size;
    gsap.killTweensOf(r);
    gsap.fromTo(r, { alpha: S.entry.flare.alpha }, { alpha: 0, duration: S.entry.flare.duration, ease: S.entry.flare.ease });
  }

  private buildDoor(): HomeDoor {
    // the big pictures when the way in's are already decoded (they are put on the GPU only for as long as they show)
    const d = new HomeDoor(() => undefined, isLoaded("portal"));
    d.bare();
    d.visible = false;
    this.below.addChild(d);
    return d;
  }

  /** the entry did not happen: the door goes back into the wheel, the wheel steps forward */
  undoEntry(): void {
    this.popBack();
  }

  private popBack(): void {
    const door = this.door, E = S.entry;
    if (!door) {
      this.entering = false;
      return;
    }
    door.visible = true;
    this.cta.dimKey(1);
    const tl = gsap.timeline({ onComplete: () => {
      door.visible = false;
      this.entering = false;
    } });
    tl.to(door.scale, { x: 0, y: 0, duration: E.undo.duration, ease: E.undo.ease }, 0);
    tl.to(this.step, { v: 0, duration: E.back.duration, ease: E.back.ease }, 0);
  }

  /** back from the room: the wheel stands as before, the door is in the wheel; the lamps and the plaque greet the player */
  afterRoom(): void {
    this.entering = false;
    gsap.killTweensOf([this.step, this.door?.scale].filter(Boolean) as object[]);
    this.step.v = 0;
    if (this.door) this.door.visible = false;
    this.cta.dimKey(1);
    const f = this.f;
    if (!f || this.rest !== 1) return;
    sparks(this.host.fx, f.cx, f.wy + this.host.pageY(), S.entry.greet.sparks, S.entry.greet.power);
    this.wave();
    this.ringBurst(S.wake.ring.to, S.wake.ring.duration);
  }

  /** the way to the night (the edge tab) on the screen: the tutorial's last step lights it */
  spots(): { x: number; y: number; w: number; h: number }[] {
    const t = this.tabs?.night;
    const f = this.f;
    if (!t || !f) return [];
    // no edge next to the hero (a wide window): the hero's own side edge at the wheel's middle stands for the way
    if (!this.tabOn) {
      const zw = Math.max(touch.min, S.tab.visible), tall = this.rim * S.tab.zoneRims, y = this.host.pageY();
      return [{ x: f.rtl ? f.cx - f.hw / 2 : f.cx + f.hw / 2 - zw, y: f.wy - tall / 2 + y, w: zw, h: tall }];
    }
    const b = t.body(), edge = t.edge;
    // only the part of the capsule in sight
    const x = Math.max(0, Math.min(b.x, edge)), r = Math.min(f.W, Math.max(b.right, edge));
    return [{ x, y: b.y, w: Math.max(0, r - x), h: b.height }];
  }

  /** the checks: the plaque and the edge tabs on the screen (null while a tab is out of sight) */
  rects(): { cta: Rectangle; tab: Rectangle | null; heart: { x: number; y: number } } {
    const t = this.rest === 1 ? this.tabs?.day : this.tabs?.night;
    const f = this.f!;
    return { cta: this.cta.bodies(), tab: t?.visible ? t.body() : null, heart: { x: f.cx, y: f.wy + this.host.pageY() } };
  }

  dispose(): void {
    this.stopSpring();
    this.warmCall?.kill();
    gsap.killTweensOf([this.lk, this.step, this.ring, this.flare, this.lock]);
    this.wheel.dispose();
  }
}

/** A lock picture of the way in's pictures (their bundle is decoded, not on the GPU) drawn once at a crisp size into the atlas */
function bakeLock(name: "dr2_lock_ring" | "dr2_lock_star"): ReturnType<typeof atlasPiece> {
  const w = S.sleep.lock.bake, t = tex(name), h = (w * t.height) / t.width;
  return atlasPiece(w, h, (c) => blit(c, name, 0, 0, w, h));
}
