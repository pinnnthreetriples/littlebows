// The gold console: the emerald that starts the reels, the three numbers on their drums, the six buttons, the lamps that count a row of
// spins. Its lights (they are added to the picture) stand in a layer of their own, so the whole console is one draw call and they another.
import { Container, Rectangle, type Sprite, type Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { bell, mixTint, smooth } from "../../fx/curves";
import type { Acts } from "./acts";
import { Digits, digitAt, long, Roll } from "./digits";
import { bake, middle, round, spr } from "./parts";

const D = reelsLook.console, B = D.button, NINE = 10, STILL = 0.05; // not-look: ten digits; a width that is as good as reached
export type ButtonName = keyof typeof D.buttons;
type NumName = keyof typeof D.drums;
const NUMS = Object.keys(D.drums) as NumName[], BUTTONS = Object.keys(D.buttons) as ButtonName[];
const even = (u: number): number => smooth(0, 1, u);

const lamp = (lit: boolean): Texture => {
  const P = D.lamps, r = P.size / 2;
  return bake(`rl:lamp:${lit}`, P.size, P.size, (c) => {
    round(c, r, r, r, P.rim);
    if (!lit) return round(c, r, r, r * 0.85, P.off); // not-look: the ring round the glass
    const g = c.createRadialGradient(r * 0.8, r * 0.7, 0, r, r, r * 0.85); // not-look: the light's middle in the glass
    P.on.forEach((color, i) => g.addColorStop(i / 2, color));
    round(c, r, r, r * 0.85, g); // not-look: as above
  });
};

export class Desk extends Container {
  /** the console's lights, in its own units: the scene lays them over everything */
  readonly lights = new Container({ label: "deskLights" });
  readonly bulbs: Sprite[] = [];
  private readonly digits = new Digits("rl_dl", 2 * NUMS.reduce((n, k) => n + D.drums[k].n, 0));
  private readonly rolls = { stars: new Roll(), bet: new Roll(), tickets: new Roll() } satisfies Record<NumName, Roll>;
  /** how wide the place of each digit is now, from the right */
  private readonly wide = { stars: new Float32Array(D.drums.stars.n), bet: new Float32Array(D.drums.bet.n), tickets: new Float32Array(D.drums.tickets.n) } satisfies Record<NumName, Float32Array>;
  private readonly at = { d: 0, f: 0, whole: 0 };
  readonly gem = new Container({ label: "gem" });
  readonly arrow: Sprite;
  readonly ring: Sprite;
  readonly flash: Sprite;
  private readonly lamps: { box: Container; on: Container; lit: boolean }[] = [];
  private readonly buttons = {} as Record<ButtonName, { box: Container; face: Sprite; sign: Sprite; lamp: Sprite }>;
  readonly icons: Record<"star" | "bet" | "ticket", Sprite>;
  private dirty = true;
  constructor(private readonly acts: Acts, on: { touch: () => void; press: () => void; button: (b: ButtonName) => void }) {
    super({ label: "desk" });
    this.scale.set(D.k);
    this.lights.scale.set(D.k);
    this.lights.eventMode = "none";
    const base = spr("rl_base");
    base.anchor.set(0);
    base.y = D.baseY;
    this.icons = { star: spr("rl_star", ...D.icons.star), bet: spr("rl_ticket", ...D.icons.bet), ticket: spr("rl_ticket", ...D.icons.ticket) };
    this.gem.position.set(D.gem.x, D.gem.y);
    this.gem.addChild(spr("rl_gem"));
    this.ring = spr("rl_ring", D.gem.x, D.gem.y);
    this.arrow = spr("rl_arrow", D.arrow.x, D.arrow.y, D.arrow.k);
    this.arrow.anchor.set(D.arrow.ax, D.arrow.ay);
    this.flash = spr("rl_glow", D.flash.x, D.flash.y, D.flash.k);
    this.flash.tint = D.flash.tint;
    this.flash.alpha = 0;
    const plate = new Container({ label: "plate" });
    plate.position.set(D.plate.x, D.plate.y);
    plate.addChild(spr("rl_plate"));
    this.addChild(base, this.digits, this.icons.star, this.icons.bet, this.icons.ticket, this.gem, this.ring, this.arrow, plate);
    this.lights.addChild(this.flash);
    for (const side of [1, -1]) {
      const row = side > 0 ? D.bulbs : [...D.bulbs].reverse();
      for (const [x, y] of row) this.bulbs.push(spr("rl_glow", D.gem.x + side * (x * D.bulbK - D.gem.x), y * D.bulbK + D.baseY, D.bulb));
    }
    this.lights.addChild(...this.bulbs);
    this.buildLamps(plate);
    for (const name of BUTTONS) this.button(name, () => on.button(name));
    const hit = new Container({ label: "spin" });
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = { contains: (x, y) => Math.hypot(x - D.gem.x, y - D.gem.hitY) < D.gem.r };
    this.pressing(hit, (down) => {
      if (down) on.touch();
      for (const [o, k] of [[this.gem, 1], [this.arrow, D.arrow.k]] as const) {
        const to = k * (down ? D.gem.down : 1);
        acts.to(o.scale, { x: to, y: to, duration: down ? D.gem.downS : D.gem.upS, ease: down ? ease.out : ease.popStrong, overwrite: true });
      }
    }, on.press);
    this.addChild(hit);
    for (const l of this.lights.children) l.blendMode = "add";
  }
  private buildLamps(plate: Container): void {
    for (let i = 0; i < D.lamps.n; i++) {
      const box = new Container(), on = new Container(), glow = spr("rl_glow", 0, 0, D.lamps.glow);
      on.addChild(glow, middle(lamp(true)));
      box.addChild(middle(lamp(false)), on);
      plate.addChild(box);
      this.lamps.push({ box, on, lit: false });
    }
  }
  /** a press answers at the touch, the act comes with the lift */
  private pressing(c: Container, look: (down: boolean) => void, act: () => void): void {
    c.on("pointerdown", () => {
      haptic("press");
      look(true);
    });
    c.on("pointerup", () => look(false));
    c.on("pointerupoutside", () => look(false));
    c.on("pointertap", act);
  }
  private button(name: ButtonName, act: () => void): void {
    const L = D.buttons[name], box = new Container({ label: name }), face = spr(L.art), sign = spr(L.sign, L.dx);
    box.position.set(L.x, L.y);
    box.addChild(face, sign);
    const glow = spr("rl_glow", L.x, L.y);
    glow.width = face.texture.width * B.lampW;
    glow.height = face.texture.height * B.lampH;
    glow.alpha = 0;
    this.lights.addChild(glow);
    const hit = new Container({ label: `hit:${name}` }), [x0, y0, x1, y1] = L.zone;
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    this.pressing(hit, (down) => {
      const to = down ? B.down : 1;
      this.acts.to(box.scale, { x: to, y: to, duration: down ? B.downS : B.upS, ease: down ? ease.out : B.up, overwrite: true });
      face.tint = down ? B.tint : 0xffffff; // not-look: no tint
    }, act);
    this.addChild(box, hit);
    this.buttons[name] = { box, face, sign, lamp: glow };
  }

  // ---- the numbers ----
  show(name: NumName, v: number, still = false): void {
    const r = this.rolls[name];
    if (still) {
      r.set(v);
      this.wide[name].fill(0);
    }
    else if (r.goal !== v) void r.go(v, D.rollS[name], even);
    this.dirty = true;
  }
  get bet(): number {
    return this.rolls.bet.goal;
  }
  /** the wallet's number it shows, or runs to */
  get stars(): number {
    return this.rolls.stars.goal;
  }
  step(dt: number): void {
    for (const k of NUMS) {
      const r = this.rolls[k];
      if (!r.moving) continue;
      r.step(dt);
      this.dirty = true;
    }
    this.dark();
    if (this.leapT < winLook.wallet.leapS) {
      this.leapT += dt;
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.digits.begin();
    for (const k of NUMS) this.drum(k, dt);
    this.digits.end();
  }
  /** a light that is out is not drawn: the emerald's own is as wide as the console */
  private dark(): void {
    this.flash.visible = this.flash.alpha > 0;
    for (const k of BUTTONS) {
      const { lamp } = this.buttons[k];
      lamp.visible = lamp.alpha > 0;
    }
  }
  /** Each digit takes the room of its own width: a «1» is half a «0», and in equal places they would stand pressed together or torn apart. */
  private drum(name: NumName, dt: number): void {
    const N = D.drums[name], v = this.rolls[name].v, len = Math.min(N.n, long(v)), W = this.wide[name], T = reelsLook.digit.drum, o = this.at, near = 1 - Math.exp(-dt / D.follow);
    let sum = D.gap * (len - 1);
    for (let i = 0; i < N.n; i++) {
      if (i >= len) {
        W[i] = 0;
        continue;
      }
      digitAt(v, i, o);
      const to = T[o.d] + (T[(o.d + 1) % NINE] - T[o.d]) * o.f;
      // a drum that runs changes its width many times a second: the number follows it softly and does not shake
      W[i] = W[i] > 0 ? W[i] + (to - W[i]) * near : to;
      if (Math.abs(to - W[i]) > STILL) this.dirty = true;
      else W[i] = to;
      sum += W[i];
    }
    const k = Math.min(N.digit, N.room / sum), roll = (D.roll * k) / N.digit, big = name === "stars" ? 1 + winLook.wallet.leap * bell(this.leapT / winLook.wallet.leapS) : 1, size = k * big;
    let x = N.x + (sum / 2) * size;
    for (let i = 0; i < len; i++) {
      digitAt(v, i, o);
      const at = x - (W[i] / 2) * size;
      x -= (W[i] + D.gap) * size;
      this.digits.put(o.d, at, N.y - o.f * roll, size, size, N.from, N.to);
      if (o.f > 0) this.digits.put((o.d + 1) % NINE, at, N.y + (1 - o.f) * roll, size, size, N.from, N.to);
    }
  }

  /** the wallet's number leaps: a won star has come */
  leap(): void {
    this.leapT = 0;
    this.dirty = true;
  }
  private leapT: number = winLook.wallet.leapS;

  // ---- its answers ----
  hop(o: Container, base = 1): void {
    const H = D.hop;
    this.acts.fromTo(o.scale, { x: base * H.k, y: base * H.k }, { x: base, y: base, duration: H.s, ease: H.ease, overwrite: true });
  }
  /** «look here»: the button hops and its light fades */
  call(name: ButtonName): void {
    const b = this.buttons[name];
    this.hop(b.box);
    this.acts.fromTo(b.lamp, { alpha: B.call }, { alpha: 0, duration: B.callS, overwrite: true });
  }
  toggle(name: "fast" | "auto", on: boolean): void {
    const b = this.buttons[name], A = this.acts;
    if (name === "fast") this.hop(b.sign);
    else if (on) A.to(b.sign, { rotation: b.sign.rotation + Math.PI * 2, duration: B.autoTurnS, ease: ease.linear, repeat: -1, overwrite: true });
    else A.to(b.sign, { rotation: Math.ceil(b.sign.rotation / Math.PI) * Math.PI, duration: D.gem.upS, ease: ease.out, overwrite: true, onComplete: () => void (b.sign.rotation = 0) });
    if (on) A.fromTo(b.lamp, { alpha: B.lit }, { alpha: B.rest, duration: B.breath, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
    else A.to(b.lamp, { alpha: 0, duration: B.offS, overwrite: true });
  }
  /** the emerald flashes, its arrow goes round once: the reels start */
  go(): void {
    const F = D.flash;
    this.acts.fromTo(this.flash, { alpha: F.press }, { alpha: 0, duration: F.pressS, overwrite: true });
    this.acts.fromTo(this.arrow, { rotation: 0 }, { rotation: Math.PI * 2, duration: D.arrow.s, ease: ease.inOut, overwrite: "auto" });
  }
  /** the emerald breathes once: it waits for the next press */
  breathe(after: number): void {
    const S = spinLook.sigh;
    this.acts.fromTo(this.flash, { alpha: 0 }, { alpha: S.gem, duration: S.gemS, delay: after, ease: ease.wave, yoyo: true, repeat: 1, overwrite: true });
  }
  /** the lamps under the emerald: one a spin of the row, they go out one by one */
  row(total: number, lit: number): void {
    const P = D.lamps, rows = total > P.row ? 2 : 1, line = Math.ceil(total / rows);
    this.lamps.forEach((l, i) => {
      l.box.visible = i < total;
      if (i >= total) return;
      const r = Math.floor(i / line), inRow = Math.min(line, total - r * line), k = total === 1 ? P.one : 1, on = i < lit;
      l.box.position.set(((i % line) - (inRow - 1) / 2) * P.dx, (r - (rows - 1) / 2) * P.dy);
      l.box.scale.set(k);
      if (!on && l.lit) {
        this.acts.to(l.on, { alpha: 0, duration: P.offS, overwrite: true });
        this.acts.fromTo(l.box.scale, { x: k * P.one, y: k * P.one }, { x: k, y: k, duration: P.popS, overwrite: true });
      } else this.acts.to(l.on, { alpha: on ? 1 : 0, duration: 0, overwrite: true });
      l.lit = on;
    });
  }
  /** a stage or a video stands over the reels: the console waits in the half-dark */
  sleep(on: boolean): void {
    this.interactiveChildren = !on;
    this.acts.to(this, { dusk: on ? 1 : 0, duration: D.asleepS, overwrite: "auto" });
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
