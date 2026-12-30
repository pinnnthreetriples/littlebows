// The console: the ruby that starts the reels (stone.ts), the ring of lamps and the petals round it with all else that moves by itself (deskRig.ts), the three numbers on the drums of the app's own plates,
// the buttons (knobs.ts), the lamps along its edge, and all that moves round them with what the reels do: clockwork, petals, rope, tassels (deskRig.ts). Its lights (they are added to the picture) stand in a layer of their own, so the whole console is one draw call and they another.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { deskLook } from "../../design/parts/reelsDesk";
import { type Moment, movesLook } from "../../design/parts/reelsDeskMoves";
import { spinLook } from "../../design/parts/reelsSpin";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { approach, bell, clamp01, mixTint, smooth as soft, TAU } from "../../fx/curves";
import { smooth } from "../../ui/pixi/smooth";
import type { Acts } from "./acts";
import { DeskRig } from "./deskRig";
import { Digits, digitAt, long, Roll } from "./digits";
import { type ButtonName, Knobs, type PressGuard, type PressHandle, pressing } from "./knobs";
import { DrumStop } from "./nay";
import { bake, middle, part, round, spr, swapArt } from "./parts";
import { type Mode, Ruby } from "./stone";

const D = reelsLook.console, V = winLook.wallet, L = deskLook, M = movesLook, REELS = reelsLook.cols.length, NINE = 10, THREE = 3, STILL = 0.05, NEAR = 0.004, TIMES = 10; // not-look: ten digits; by thousands; a width that is as good as reached; a share that is; «×» stands after the 9
export type { ButtonName };
type NumName = keyof typeof D.drums;
const NUMS = Object.keys(D.drums) as NumName[];
const even = (u: number): number => soft(0, 1, u);

/** a dark bed with a rim, under the ruby */
const bed = (r: number, rim: number, line: string, color: string): Texture => bake(`rl:bed:${r}`, 2 * r, 2 * r, (c) => {
  round(c, r, r, r, line);
  round(c, r, r, r - rim, color);
});
/** the star at the size it stands here: from its big picture at once its edge is all steps */
let small: Texture | null = null;
let smallDemo: Texture | null = null;
export const star = (): Texture => {
  if (small) return small;
  const w = reelsLook.size.rl_star![0], px = (w * D.icons.star.k * D.k) / reelsLook.stage.bake, t = smooth("rl_star", px, px);
  return (small = new Texture({ source: t.source, frame: t.frame, orig: new Rectangle(0, 0, w, w) }));
};
const starDemo = (): Texture => {
  if (smallDemo) return smallDemo;
  const w = reelsLook.size.rl_star![0], px = (w * D.icons.star.k * D.k) / reelsLook.stage.bake, t = smooth("rl_star_d", px, px);
  return (smallDemo = new Texture({ source: t.source, frame: t.frame, orig: new Rectangle(0, 0, w, w) }));
};
/** the shade over the edge of a drum, dark at its top, soft at its ends: a digit goes into it, it is not cut */
const lid = (): Texture => {
  const { w, h, end, color } = L.drum.lid;
  return bake("rl:lid", w, h, (c) => {
    const g = c.createLinearGradient(0, 0, 0, h), e = c.createLinearGradient(0, 0, w, 0);
    for (const [at, a] of [[0, 1], [0.4, 0.92], [0.72, 0.42], [1, 0]]) g.addColorStop(at, `rgba(${color},${a})`); // not-look: how a shade ends
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (const [at, a] of [[0, 0], [end / w, 1], [1 - end / w, 1], [1, 0]]) e.addColorStop(at, `rgba(0,0,0,${a})`); // not-look: what is left of it
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = e;
    c.fillRect(0, 0, w, h);
  });
};

/** the light of each lamp on the arch, from left to right */
export const garland = (): Sprite[] => [1, -1].flatMap((side) => (side > 0 ? D.bulbs : [...D.bulbs].reverse()).map(([x, y]) => {
  const b = spr("rl_glow", D.gem.x + side * (x - D.gem.x), y + D.baseY, D.bulb);
  b.tint = D.bulbTint;
  return b;
}));

export class Desk extends Container {
  /** the console's lights, in its own units: the scene lays them over everything */
  readonly lights = new Container({ label: "deskLights" });
  /** the plate of each number: what stands on it is in the console's units */
  private readonly plates = { stars: this.plate("stars"), bet: this.plate("bet"), tickets: this.plate("tickets") } satisfies Record<NumName, Container>;
  private readonly digits = { stars: this.drums("stars"), bet: this.drums("bet"), tickets: this.drums("tickets") } satisfies Record<NumName, Digits>;
  private readonly rolls = { stars: new Roll(), bet: new Roll(), tickets: new Roll() } satisfies Record<NumName, Roll>;
  /** how wide the place of each digit is now, from the right */
  private readonly wide = { stars: new Float32Array(D.drums.stars.n), bet: new Float32Array(D.drums.bet.n), tickets: new Float32Array(D.drums.tickets.n) } satisfies Record<NumName, Float32Array>;
  private readonly at = { d: 0, f: 0, whole: 0 };
  /** since when each has grown; the light behind it */
  private readonly grown = { stars: 1, bet: 1, tickets: 1 } satisfies Record<NumName, number>;
  private readonly shines: Record<NumName, Sprite>;
  /** the shade over the edges of each drum while it turns */
  private readonly shades = { stars: this.lids("stars"), bet: this.lids("bet"), tickets: this.lids("tickets") } satisfies Record<NumName, Sprite[]>;
  readonly ruby = new Ruby();
  /** what all that moves on the console answers to */
  readonly moves = this.rig.moves;
  readonly gem: Container = this.ruby.gem;
  readonly arrow: Sprite = this.ruby.arrow;
  readonly ring: Container = this.rig.ring;
  readonly flash: Sprite;
  private readonly knobs: Knobs;
  private readonly spinHandle: PressHandle;
  readonly icons: Record<"star" | "ticket", Sprite>;
  /** curved «БЕЗ ПРИЗОВ» plaque over the central arch hump in 0-attempts demo mode */
  readonly demoArch = new Container({ label: "demoBadge" });
  private readonly baseSprite: Sprite;
  private demo = false;
  private readonly stop = new DrumStop();
  private readonly dirty: Record<NumName, boolean> = { stars: true, bet: true, tickets: true };
  constructor(private readonly acts: Acts, on: { /** true: it wound the reels and was felt so */ touch: () => boolean; press: () => void; button: (b: ButtonName) => void; guard?: (who: "gem" | ButtonName) => PressGuard | undefined }, /** made before it, in a frame of their own */ readonly bulbs: readonly Sprite[], private readonly rig: DeskRig) {
    super({ label: "desk" });
    this.scale.set(D.k);
    this.lights.scale.set(D.k);
    this.lights.eventMode = "none";
    const base = (this.baseSprite = spr("rl_base")), { ruby, plates } = this, { star: S, ticket: T } = D.icons;
    base.anchor.set(0);
    base.y = D.baseY;
    const plaque = spr("rl_dk_demo_arch");
    plaque.anchor.set(0.5, 0);
    this.demoArch.addChild(plaque);
    this.demoArch.position.set(L.demoArch.x, L.demoArch.y);
    this.demoArch.visible = false;
    this.demoArch.eventMode = "none";
    this.icons = { star: middle(star(), S.x, S.y, S.k), ticket: spr("rl_ticket", T.x, T.y, T.k) };
    for (const k of NUMS) plates[k].addChild(this.digits[k], ...this.shades[k]);
    plates.stars.addChild(this.icons.star);
    plates.tickets.addChild(this.icons.ticket);
    this.knobs = new Knobs(acts, plates, (b) => {
      if (b === "plusS") this.hopIcon("star");
      else if (b === "plusT") this.hopIcon("ticket");
      on.button(b);
    }, on.guard);
    this.flash = spr("rl_glow", D.flash.x, D.flash.y, D.flash.k);
    this.flash.tint = D.flash.tint;
    this.flash.alpha = 0;
    const P = L.punch;
    this.shines = { stars: spr("rl_glow"), bet: spr("rl_glow"), tickets: spr("rl_glow") };
    for (const k of NUMS) {
      const s = this.shines[k];
      s.position.set(D.plates[k].x, D.drums[k].y);
      s.scale.set(P.wide, P.high);
      s.tint = P.tint;
      s.visible = false;
    }
    this.addChild(
      base, rig.works, rig.arch, ...NUMS.map((k) => plates[k]), rig.crown, middle(bed(D.bed.r, D.bed.rim, D.bed.line, D.bed.color), D.gem.x, D.gem.y), ruby.gem, rig.ring, ruby.arrow,
    );
    this.lights.addChild(this.flash, rig.lights, ruby.fire, ...NUMS.map((k) => this.shines[k]), this.knobs.lights);
    this.lights.addChild(...this.bulbs);
    const hit = new Container({ label: "spin" });
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = { contains: (x, y) => Math.hypot(x - D.gem.x, y - D.gem.hitY) < D.gem.r };
    this.spinHandle = pressing(hit, () => true, (down) => {
      ruby.held = down;
      this.moves.press(down);
      const wound = down && on.touch();
      for (const [o, k] of [[this.gem, 1], [this.arrow, D.arrow.k]] as const) {
        const to = k * (down ? D.gem.down : 1);
        acts.to(o.scale, { x: to, y: to, duration: down ? D.gem.downS : D.gem.upS, ease: down ? ease.out : ease.popStrong, overwrite: true });
      }
      return wound;
    }, on.press, undefined, on.guard?.("gem"));
    this.addChild(this.knobs.all, hit, this.demoArch);
    for (const l of [this.flash, ...NUMS.map((k) => this.shines[k]), ...this.bulbs]) l.blendMode = "add";
  }
  /** it is pressed, leans and hops about its middle */
  private plate(name: NumName): Container {
    const { art, x, y } = D.plates[name], c = new Container({ label: `plate:${name}` });
    c.pivot.set(x, y);
    c.position.set(x, y);
    c.addChild(spr(art, x, y));
    return c;
  }
  private drums(name: NumName): Digits {
    const N = D.drums[name], d = new Digits("rl_dl", 2 * N.n + 1, L.digit.box), x = (N.left + N.right) / 2;
    d.pivot.set(x, N.y);
    d.position.set(x, N.y);
    return d;
  }
  private lids(name: NumName): Sprite[] {
    const N = D.drums[name], Q = L.drum.lid;
    return [1, -1].map((side) => {
      const s = middle(lid(), (N.left + N.right) / 2, side > 0 ? N.from + Q.from + Q.h / 2 : N.to - Q.from - Q.h / 2);
      s.width = N.right - N.left + Q.end;
      s.scale.y = side;
      s.alpha = 0;
      s.visible = false;
      return s;
    });
  }

  // ---- the numbers ----
  /** `s`: how long it runs, if not as long as ever */
  show(name: NumName, v: number, still = false, s: number = D.rollS[name]): void {
    const r = this.rolls[name];
    // more than its drums can show: the most they can (its first digits are never lost)
    v = Math.min(v, 10 ** D.drums[name].n - 1);
    if (still) {
      r.set(v);
      this.wide[name].fill(0);
    } else if (r.goal !== v) {
      if (v > r.goal) this.grown[name] = 0;
      if (name === "bet") {
        this.moves.nudge(0, 1, Math.sign(v - r.goal) * M.train.button);
        this.moves.ripple(v - r.goal);
      }
      void r.go(v, s, even);
    }
    this.dirty[name] = true;
  }
  get bet(): number {
    return this.rolls.bet.goal;
  }
  /** the wallet's number it shows, or runs to */
  get stars(): number {
    return this.rolls.stars.goal;
  }
  get tickets(): number {
    return this.rolls.tickets.goal;
  }
  /** what the theatre does now; `pace`: how fast the reels run, 0..1, `hits`: how many of them stand, `gone`: how much of the wait for the last one is over */
  feel(now: Moment, pace: number, hits: number, gone: number): void {
    this.moves.now = now;
    this.pace = pace;
    this.hits = hits;
    this.gone = gone;
  }
  private pace = 0;
  private hits = 0;
  private gone = 0;
  step(dt: number): void {
    this.rig.step(dt, this.pace, this.hits, this.gone, this.dim);
    for (const k of NUMS) {
      const r = this.rolls[k];
      if (r.moving) {
        r.step(dt);
        this.dirty[k] = true;
      }
      if (this.grown[k] < 1) this.swell(k, dt);
      this.shaded(k, r.moving || (k === "bet" && this.stop.on), dt);
    }
    if (this.stop.on) {
      this.stop.step(dt);
      this.dirty.bet = true;
    }
    // a light that is out is not drawn: the ruby's own is as wide as the console
    this.flash.visible = this.flash.alpha > 0;
    this.knobs.step(dt);
    this.ruby.step(dt, this.dim);
    if (this.leapT < V.s) {
      this.leapT += dt;
      this.dirty.stars = true;
      this.lit();
    }
    for (const k of NUMS) if (this.dirty[k]) this.drum(k, dt);
  }
  /** a drum at rest lies in the light of its well */
  private shaded(name: NumName, turning: boolean, dt: number): void {
    const both = this.shades[name], was = both[0].alpha, Q = L.drum.lid, to = turning ? 1 : 0;
    if (was === to) return;
    const v = approach(was, to, turning ? Q.on : Q.off, dt), a = Math.abs(to - v) < NEAR ? to : v;
    for (let i = 0; i < both.length; i++) {
      both[i].alpha = a;
      both[i].visible = a > 0;
    }
  }
  private swell(name: NumName, dt: number): void {
    const s = this.shines[name], P = L.punch;
    this.grown[name] = Math.min(1, this.grown[name] + dt / P.s);
    s.alpha = P.glow * bell(this.grown[name]);
    s.visible = this.grown[name] < 1;
    this.dirty[name] = true;
  }
  /** the light in the wallet's window as a volley strikes it */
  private lit(): void {
    const s = this.shines.stars, on = this.leapT < V.s, a = this.blow.lit * (1 - clamp01(this.leapT / this.blow.litS)) ** 2;
    s.alpha = Math.max(a, L.punch.glow * bell(this.grown.stars));
    s.visible = on || this.grown.stars < 1;
    s.scale.set(on ? V.window[0] : L.punch.wide, on ? V.window[1] : L.punch.high);
  }
  /** how much higher than ever the wallet's number stands now: it shoots up from its foot, stands a moment, sinks back */
  private get tall(): number {
    const [up, stay, down] = V.tallS, t = this.leapT;
    return t >= down ? 1 : 1 + this.blow.tall * (t < up ? clamp01(t / up) : 1 - soft(stay, down, t));
  }
  /** Each digit takes the room of its own width: a «1» is half a «0», and in equal places they would stand pressed together or torn apart. */
  private drum(name: NumName, dt: number): void {
    const N = D.drums[name], G = D.group, Q = L.digit, v = this.rolls[name].v + (name === "bet" ? this.stop.off : 0), len = Math.min(N.n, long(Math.ceil(v - L.drum.least))), W = this.wide[name], T = Q.wide, o = this.at, out = this.digits[name], near = W[0] ? 1 - Math.exp(-dt / D.follow) : 1;
    // the bet is so many times: «×» before it
    const wide = name === "stars" && len >= G.from ? G.thousand : 0, bet = name === "bet", times = bet ? T[TIMES] * Q.times + D.gap + G.times.after : 0, most = bet && len > 1 ? N.digit * G.times.two : N.digit;
    let sum = times + D.gap * (len - 1) + wide * Math.floor((len - 1) / THREE);
    this.dirty[name] = false;
    for (let i = 0; i < N.n; i++) {
      if (i >= len) {
        W[i] = 0;
        continue;
      }
      digitAt(v, i, o);
      // a place that is only coming (9 turns to 10) opens as its «1» does
      const from = o.whole ? T[o.d] : i ? 0 : T[0], to = from + (T[(o.d + 1) % NINE] - from) * o.f;
      // a drum that runs changes its width many times a second: the number follows it softly and does not shake
      W[i] = W[i] > 0 ? W[i] + (to - W[i]) * near : to;
      if (Math.abs(to - W[i]) > STILL) this.dirty[name] = true;
      else W[i] = to;
      sum += W[i];
    }
    const room = N.right - N.left, k = Math.min(most, (room - 2 * G.pad) / sum);
    // a star that comes throws up the icon; the number swells only as far as its neighbours let it
    const throwing = name === "stars" && this.leapT < V.s ? this.blow.leap * (1 - this.leapT / V.s) ** 2 : 0, more = V.k * throwing + L.punch.k * bell(this.grown[name]);
    const size = more ? Math.min(k * (1 + more), Math.max(k, room / sum)) : k;
    if (throwing || this.thrown) {
      this.icons.star.scale.set(D.icons.star.k * (1 + G.leap * throwing));
      this.plates.stars.scale.set(1 + L.plate.blow * throwing); // not-look: from its own size
      this.thrown = throwing > 0;
    }
    // its window is as wide as four digits: what it cannot give to the sides it gives upwards, as far as the glass goes
    const H = reelsLook.digit.h, high = name === "stars" ? Math.max(size, Math.min(k * this.tall, (N.y + (H * size) / 2 - N.from) / (H - Q.head))) : size, y = N.y - ((high - size) * H) / 2;
    let x = (N.left + N.right + sum * size) / 2;
    out.begin();
    for (let i = 0; i < len; i++) {
      digitAt(v, i, o);
      const at = x - (W[i] / 2) * size;
      x -= (W[i] + D.gap + (i % THREE === THREE - 1 ? wide : 0)) * size;
      // it stays in the middle at both ends of its way, so the number is read while it runs
      const f = soft(L.drum.stay, 1 - L.drum.stay, o.f);
      if (o.whole || !i) this.turn(out, o.d, at, y, size, high, k / N.digit, -f, N.from, N.to);
      if (f > 0) this.turn(out, (o.d + 1) % NINE, at, y, size, high, k / N.digit, 1 - f, N.from, N.to);
    }
    if (times) out.put(TIMES, x - ((T[TIMES] * Q.times) / 2 + G.times.after) * size, N.y, size * Q.times, size * Q.times, N.from, N.to);
    out.end();
  }
  /** a digit on its drum, `u` steps from the front: farther round it is lower and narrower up and down */
  private turn(out: Digits, d: number, x: number, y: number, size: number, high: number, k: number, u: number, from: number, to: number): void {
    const a = u * L.drum.turn;
    out.put(d, x, y + L.drum.r * k * Math.sin(a), size, high * Math.cos(a), from, to);
  }

  /** the star and its plate are bigger than they stand */
  private thrown = false;
  /** the wallet's number leaps: a volley of won stars has come, `last`: the last one */
  leap(last: boolean): void {
    this.leapT = 0;
    this.blow = last ? V.last : V.hit;
    this.dirty.stars = true;
  }
  /** s since; which it was */
  private leapT: number = V.s;
  private blow: typeof V.hit | typeof V.last = V.hit;

  // ---- its answers ----
  hop(o: Container, base = 1): void {
    const H = D.hop;
    this.acts.fromTo(o.scale, { x: base * H.k, y: base * H.k }, { x: base, y: base, duration: H.s, ease: H.ease, overwrite: true });
  }
  /** the icon beside a number that has changed; the bet has none: it hops itself */
  hopIcon(name: keyof typeof D.icons | "bet"): void {
    if (name === "bet") this.hop(this.digits.bet);
    else this.hop(this.icons[name], D.icons[name].k);
  }
  /** a won attempt has struck its capsule: the ticket hops, the plate gives, the plus flashes */
  take(): void {
    this.hopIcon("ticket");
    this.knobs.call("plusT");
  }
  /** «look here»: the button hops and its light fades */
  call(name: ButtonName): void {
    this.knobs.call(name);
  }
  /** Cancels any active held gesture on the ruby and console buttons so a fresh tap is required. */
  cancelPresses(): void {
    this.spinHandle.cancel();
    this.knobs.cancelPresses();
  }
  /** a button that can do nothing now is dull and does not move under the finger */
  able(name: ButtonName, on: boolean): void {
    this.knobs.able(name, on);
  }
  /** The row cannot be changed: its number strikes the stop of its drum (`end`: 1 the upper one, -1 the lower); 0: the reels run: the ruby, which has them, flares. */
  jam(end: 1 | -1 | 0): void {
    if (end) this.stop.hit(end);
    else this.ruby.go(L.nay.ruby);
  }
  toggle(name: "fast" | "auto", on: boolean): void {
    this.moves.nudge(REELS - 2, REELS - 1, on ? M.train.button : -M.train.button);
    this.knobs.toggle(name, on);
  }

  // ---- what the ruby does now ----
  /** it may call «press me» */
  get calls(): boolean {
    return this.ruby.now !== "none";
  }
  /** Switches the console into 0-attempts cold-silver demo mode with curved «БЕЗ ПРИЗОВ» plaque while keeping the tickets capsule warm gold + vivid emerald. */
  setDemo(on: boolean): void {
    if (this.demo === on) return;
    this.demo = on;
    this.demoArch.visible = on;
    this.demoArch.eventMode = on ? "static" : "none";
    this.rig.setDemo(on);
    this.ruby.setDemo(on);
    this.knobs.setDemo(on);
    swapArt(this.baseSprite, "rl_base", on);
    swapArt(this.plates.stars.children[0] as Sprite, "rl_cap_l", on);
    swapArt(this.plates.bet.children[0] as Sprite, "rl_cap_b", on);
    this.icons.star.texture = on ? starDemo() : star();
    swapArt(this.digits.stars, "rl_dl", on);
    swapArt(this.digits.bet, "rl_dl", on);
    for (let i = 0; i < this.bulbs.length; i++) this.bulbs[i].visible = !on;
    // keep part("rl_dk_demo_arch") referenced for cache consistency
    void part("rl_dk_demo_arch");
  }
  /** no tickets: the plus beside them softly breathes */
  invite(on: boolean): void {
    this.knobs.invite(on);
  }
  /** `n`: how many spins are still to come */
  mode(m: Mode, n = 0): void {
    if (this.ruby.mode(m, n)) this.hop(this.ruby.number);
  }
  /** «no»: the ruby shakes its head */
  refuse(): void {
    this.acts.fromTo(this, { nay: 1 }, { nay: 0, duration: D.nay.s, ease: ease.linear, overwrite: "auto" });
  }
  private no = 0;
  get nay(): number {
    return this.no;
  }
  set nay(v: number) {
    this.no = v;
    const dx = D.nay.x * v * v * Math.sin((1 - v) * TAU * D.nay.waves);
    this.gem.x = D.gem.x + dx * D.nay.stone;
    this.arrow.x = D.arrow.x + dx;
  }
  get whirl(): number {
    return this.ruby.whirl;
  }
  set whirl(v: number) {
    this.ruby.whirl = v;
  }
  /** the ruby flashes, its arrow goes round once: the reels start */
  go(): void {
    const F = D.flash;
    this.ruby.go();
    this.moves.go();
    this.acts.fromTo(this.flash, { alpha: F.press }, { alpha: 0, duration: F.pressS, overwrite: true });
    this.acts.fromTo(this, { whirl: -TAU }, { whirl: 0, duration: D.arrow.s, ease: ease.inOut, overwrite: "auto" });
  }
  /** the ruby breathes once: it waits for the next press */
  breathe(after: number): void {
    const S = spinLook.sigh;
    this.acts.fromTo(this.flash, { alpha: 0 }, { alpha: S.gem, duration: S.gemS, delay: after, ease: ease.wave, yoyo: true, repeat: 1, overwrite: true });
  }
  /** the lamps round the ruby: they go out one by one as the spins of a row do */
  row(total: number, lit: number): void {
    this.moves.row(total, lit);
  }
  /** a stage or a video stands over the reels: the console waits in the half-dark */
  sleep(on: boolean): void {
    this.interactiveChildren = !on;
    if (on) this.doze(1);
    else this.wake();
  }
  /** a big win stands over the reels: the console is less bright than its sum, a press still hurries it */
  doze(k: number = D.doze): void {
    this.acts.to(this, { dusk: k, duration: D.asleepS, overwrite: "auto" });
  }
  /** its light comes back; the buttons still wait */
  wake(): void {
    this.acts.to(this, { dusk: 0, duration: D.asleepS, overwrite: "auto" });
  }
  private dim = 0;
  get dusk(): number {
    return this.dim;
  }
  set dusk(v: number) {
    this.dim = v;
    this.tint = mixTint(0xffffff, D.asleep, v); // not-look: from no tint
  }
}
