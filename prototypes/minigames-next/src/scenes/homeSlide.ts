// THE HOME'S SECOND SLIDE: the secret room's DOOR under the room's own sky, a swipe away from the day wheel (owner 2026-12-19).
// The wheel and the door ride a turntable driven by ONE progress value `p` (0 day … 1 night) that a finger and the snap both
// set: the wheel rolls away, the sky dissolves in with depth (scenes/homeSky.ts), the ticket hops out and the door's key tag
// pops in. An EDGE TAB on the day slide (a capsule half behind the screen's edge at the wheel's middle) is the way to the
// door; the way back is the swipe. The door is as tall as the wheel with its crown and stand. With a key it is alive and a
// tap takes the way in (fx/portal.ts); without one it stands dark and locked, a tap knocks and opens how a key is got.
// Every look value: design/parts/slide.ts.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import { isLoaded } from "../core/assets";
import { sfx } from "../core/sound";
import { haptic } from "../core/telegram";
import { ease, palette, touch } from "../design/tokens";
import { slideLook } from "../design/parts/slide";
import { homeLook as H } from "../design/parts/home";
import { roomLook } from "../design/parts/room";
import { portalLook } from "../design/parts/portal";
import { pedestalLook } from "../design/parts/pedestal";
import { wheelLook } from "../design/parts/wheel";
import { clamp01, D2R, grey, lerp, mixTint, outBack, smooth, TAU } from "../fx/curves";
import { sparks, type Emitter } from "../fx/particles";
import { haloNight, rays as raysTex, ring as ringTex } from "../fx/textures";
import type { DoorSpot } from "../fx/portal";
import type { WheelView } from "../games/wheel/view";
import { RO } from "../games/wheel/geometry";
import { pressable } from "../ui/pixi/kit";
import { HomeDoor } from "./homeDoor";
import { EdgeTab, KeyTag } from "./homeNightCta";
import { Sky } from "./homeSky";
import { getWallet, keysShown } from "../services/game";
import { skipWhenClear } from "../ui/pixi/clear";

const S = slideLook;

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
  noKey(): Promise<void>;
}

export class NightSlide {
  /** the sky and its sweep: the screen's, under the page */
  readonly sky = new Sky();
  /** the door with its light: in the page, under the ticket */
  readonly below = new Container({ label: "nightBelow" });
  /** the key tag, the tap zone and the edge tab: in the page, over the ticket */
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

  private back = new Container({ label: "nightLight" });
  private halo = new Sprite(haloNight());
  private rays: Sprite[] = [];
  private door: HomeDoor;
  private tag = new KeyTag();
  /** the way to the door, at the screen's edge on the day slide (the left edge for right-to-left) */
  private tab: EdgeTab;
  private zone = new Container({ label: "doorTap" });
  private ring = new Sprite(ringTex());
  private f: SlideFrame | null = null;
  private t = 0;
  /** layout results */
  private rim = 0;
  private sN = 1;
  private D = 0;
  /** the door's lock on the page (the ring and the sparks leave it) */
  private lockAt = { x: 0, y: 0 };
  /** the day wheel's last roll (the rim turns by the change) */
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
  private awake = false;
  private inited = false;
  private entering = false;

  constructor(private host: SlideHost, tab?: EdgeTab) {
    this.tab = tab ?? new EdgeTab(1, () => void this.goTo(1));
    // the light behind the door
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
    // the big pictures when the way in's are already decoded (they are put on the GPU only for as long as they show)
    this.door = new HomeDoor(isLoaded("portal"));
    this.door.visible = false;
    this.ring.anchor.set(0.5);
    this.ring.blendMode = "add";
    this.ring.alpha = 0;
    skipWhenClear(this.ring);
    this.below.addChild(this.back, this.door, this.ring);
    // the tap zone (page coordinates; its area is the door's, set by the layout)
    pressable(this.zone, () => this.tapDoor(), { scale: 1 });
    this.zone.eventMode = "none";
    this.above.addChild(this.zone, this.tag, this.tab);
    this.syncKeys();
  }

  // ---------------------------------------------------------------- layout
  layout(f: SlideFrame): void {
    this.f = f;
    this.rim = RO * f.s;
    this.sN = (f.s * RO) / (wheelLook.night.rim.outer * wheelLook.night.unit);
    const sr = S.turn.rest;
    // from the middle to where the neighbour waits, out of the screen (in a wide window: just out of the hero)
    this.D = (f.land ? f.hw / 2 : Math.max(f.hw / 2, f.W - f.cx)) + this.rim * sr;
    this.sky.layout({ W: f.W, H: f.H, wy: f.wy, wheelK: this.sN, rtl: f.rtl });
    // the light behind the door
    this.halo.width = this.halo.height = S.light.halo * f.hw;
    for (const r of this.rays) r.width = r.height = S.light.rays * f.hw;
    this.tab.side = f.rtl ? -1 : 1;
    this.tab.edge = f.rtl ? 0 : f.W;
    this.tab.y = f.wy;
    // a tap anywhere on the door
    const B = this.doorBox(f), L = portalLook.door.frame, w = Math.max(touch.min, (B.tall * L.w) / L.h);
    this.zone.hitArea = new Rectangle(f.cx - w / 2, f.wy - B.up, w, B.tall);
    this.update(0, this.t, this.q);
  }

  /** The door stands from over the wheel's rim down to where the room's wheel's stand would end (the hero's foot at most):
   *  as tall as the day wheel with its crown and stand. `up` and `down` from the wheel's heart, px. */
  private doorBox(f: SlideFrame): { up: number; down: number; tall: number } {
    const foot = pedestalLook.layout.night.foot * wheelLook.night.unit * this.sN;
    const up = S.door.top * this.rim, down = Math.min(f.wy + foot, f.bot) - f.wy;
    return { up, down, tall: up + down };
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
    // ---- the turntable: the wheel's and the door's places, sizes, brightness, and the roll of the wheel's rim
    const dayK = lerp(1, S.turn.rest, p), nightK = lerp(S.turn.rest, 1, p);
    const dayX = f.cx - dir * p * this.D, nightX = f.cx + dir * (1 - p) * this.D;
    const e = smooth(S.turn.dimEase[0], S.turn.dimEase[1], pc);
    // the rim rolls by the way travelled over its radius; the roll is 0 where the wheel rests (p = 0), so it lands as it stood
    const dayRoll = (dayX - f.cx) / (this.rim * dayK);
    this.dayState = { x: dayX, k: dayK, grey: lerp(1, S.turn.dim, e), roll: dayRoll - this.rollD, on: pc < 1 - eps };
    this.rollD = dayRoll;
    const nightOn = pc > eps || this.warming;
    // ---- the light behind the door
    this.back.visible = nightOn;
    this.back.position.set(nightX, f.wy);
    this.halo.alpha = S.light.haloAlpha * pc;
    this.rays[0].rotation = (t / H.life2.rays1S) * TAU;
    this.rays[1].rotation = H.life.ray2Phase - (t / H.life2.rays2S) * TAU;
    this.rays.forEach((r, i) => (r.alpha = (i ? H.life2.ray2Alpha : H.life2.ray1Alpha) * pc));
    // ---- the sky, the day backdrop that goes under it
    this.sky.set(p, this.host.fx, this.warming ? S.swipe.warm : 0);
    this.dayBackdrop = pc < 1 - eps;
    this.dayShare = 1 - smooth(S.sky.fade[0], S.sky.fade[1], pc);
    // ---- the ticker's lamps, the ticket's hop out
    const lampTint = mixTint(palette.white, palette[S.lamps.tint], pc);
    for (const l of this.host.day.lamps) l.tint = lampTint;
    const out = 1 - smooth(0, S.swap.at, pc), into = smooth(S.swap.at, 1, pc);
    this.host.day.ticket.visible = out > eps;
    this.host.day.ticket.scale.set(out);
    this.host.day.ticket.rotation = (1 - out) * S.swap.spin * D2R * dir;
    this.host.day.ticket.alpha = out;
    // ---- the door (while the way in has it, it is the way's: fx/portal.ts)
    const B = this.doorBox(f), L = portalLook.door, R = roomLook.door.layout;
    const doorY = f.wy + (B.down - B.up) / 2, px = (B.tall * nightK) / L.frame.h;
    this.lockAt = { x: nightX, y: doorY + (L.lock.y - L.frame.h / 2) * px };
    const door = this.door;
    if (!this.entering) {
      door.visible = nightOn;
      // warmed (its pictures go to the GPU) at a whisper, then in over the first of the move
      door.alpha = pc > eps ? Math.max(S.swipe.warm, smooth(0, S.turn.fade, pc)) : S.swipe.warm;
      door.setLocked(!this.awake);
      door.position.set(nightX, doorY);
      door.baseY = doorY;
      door.scale.set((B.tall / (R.frame.h * R.restScale)) * nightK);
    }
    if (door.visible) door.update(t);
    // ---- the key tag under the lock: it pops in where the ticket hopped out
    this.tag.visible = into > eps && ui > eps;
    this.tag.position.set(nightX, this.lockAt.y + (L.lock.ring / 2) * px + S.keyTag.under * f.cta.s);
    this.tag.scale.set(f.cta.s * outBack(into));
    this.tag.rotation = (1 - into) * -S.swap.spin * D2R * dir;
    this.tag.alpha = clamp01(into * 2);
    this.tag.live(t);
    // ---- the edge tab: the way to the door slides in as the day slide leaves
    this.tab.live((1 - smooth(0, S.tab.outAt, pc)) * ui, t, this.host.lit());
    // ---- the taps
    this.above.alpha = ui;
    this.above.visible = ui > eps;
    const still = !this.moving && !this.entering && q <= 0 && this.host.can();
    this.zone.eventMode = still && this.rest === 1 ? "static" : "none";
    this.tab.eventMode = still && this.rest === 0 ? "static" : "none";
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

  /** the slide has come: a ring of stars, a tick */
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
  /** The wallet's keys changed (or the owner's practice): the tag's number; a first key wakes the door. */
  syncKeys(): void {
    const n = keysShown(getWallet().keys);
    this.tag.setKeys(n);
    const awake = n > 0;
    if (this.inited && awake === this.awake) return;
    const seen = this.inited && this.rest === 1 && this.p >= 1 - S.snap.eps && this.q <= 0;
    this.inited = true;
    this.awake = awake;
    if (seen && awake) this.greet();
  }

  /** sparks and a ring leave the lock: the first key has come, or the player is back from the room (the home is seen `seenIn` s from now) */
  private greet(seenIn = 0): void {
    const K = S.wake, at = this.lockAt, r = this.ring;
    sparks(this.host.fx, at.x, at.y + this.host.pageY(), K.sparks, K.power);
    r.position.set(at.x, at.y);
    r.width = r.height = 0;
    gsap.killTweensOf(r);
    r.alpha = K.ring.alpha;
    const size = this.rim * 2 * K.ring.to;
    gsap.to(r, { width: size, height: size, duration: K.ring.duration, ease: ease.out });
    gsap.to(r, { alpha: 0, duration: K.ring.duration, ease: ease.in });
    haptic("tick");
    sfx("take", seenIn);
  }

  // ---------------------------------------------------------------- the way in
  /** the sheet of the locked door is asked for or open */
  private asking = false;
  /** A tap on the door: with a key the way in; without one it knocks, its tag shakes, then the sheet says how a key is got. */
  private tapDoor(): void {
    if (this.entering || !this.can()) return;
    if (this.awake) return this.host.enter();
    gsap.fromTo(this.tag.pivot, { x: S.knock.x }, { x: 0, duration: S.knock.duration, ease: S.knock.ease });
    this.door.knock();
    haptic("error");
    sfx("lock", 0, S.knock.sound.level, S.knock.sound.rate);
    // a second tap before the sheet stands knocks again, but asks for no second sheet
    if (this.asking) return;
    this.asking = true;
    gsap.delayedCall(roomLook.door.locked.knock.sheet, () => void this.host.noKey().finally(() => (this.asking = false)));
  }

  /** The way in starts: the spot the way (fx/portal.ts) takes the door from; from here the door is the way's. */
  openDoor(): DoorSpot {
    this.entering = true;
    const me = this, door = this.door, away = { value: false };
    return {
      frameAt: () => door.frameAt(),
      keyAt: () => me.tag.keyAt(),
      dimKey: (a: number) => me.tag.dimKey(a),
      get away() {
        return away.value;
      },
      set away(v: boolean) {
        away.value = v;
        // the trip is away with the door; if it is called back (the room did not build) the door stands again
        if (v) door.visible = false;
        else me.closeDoor();
      },
    };
  }

  /** the entry did not happen, or the player is back from the room: the door stands on its slide again */
  closeDoor(): void {
    this.entering = false;
    this.tag.dimKey(1);
  }

  /** back from the room: the door greets the player; it is heard as the tunnel opens half-way onto the home (fx/portal.ts `backHome`) */
  afterRoom(): void {
    this.closeDoor();
    const { iris, fly, open } = portalLook.back;
    if (this.f && this.rest === 1) this.greet(iris.at + iris.duration + fly.duration + open.duration / 2);
  }

  /** the way to the night (the edge tab) on the screen: the tutorial's third step lights it */
  spots(): { x: number; y: number; w: number; h: number }[] {
    const t = this.tab, f = this.f;
    if (!f) return [];
    const b = t.body(), edge = t.edge;
    // only the part of the capsule in sight
    const x = Math.max(0, Math.min(b.x, edge)), r = Math.min(f.W, Math.max(b.right, edge));
    return [{ x, y: b.y, w: Math.max(0, r - x), h: b.height }];
  }

  /** the door on the screen, where it stands on its slide: the tutorial's last step lights it */
  doorSpot(): { x: number; y: number; w: number; h: number } {
    const f = this.f;
    if (!f) return { x: 0, y: 0, w: 0, h: 0 };
    const B = this.doorBox(f), L = portalLook.door.frame, w = (B.tall * L.w) / L.h;
    return { x: f.cx - w / 2, y: f.wy - B.up + this.host.pageY(), w, h: B.tall };
  }

  /** the checks: the key tag and the edge tab on the screen (null while the tab is out of sight), the door's lock */
  rects(): { keyTag: Rectangle; tab: Rectangle | null; lock: { x: number; y: number } } {
    const t = this.tab, at = this.lockAt;
    return { keyTag: this.tag.body(), tab: t.visible ? t.body() : null, lock: { x: at.x, y: at.y + this.host.pageY() } };
  }

  dispose(): void {
    this.stopSpring();
    this.warmCall?.kill();
    gsap.killTweensOf([this.ring, this.tag.pivot]);
  }
}
