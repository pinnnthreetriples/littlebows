// The gold console: the emerald that starts the reels, the three numbers on their drums, the six buttons, the lamps that count a row of
// spins. Its lights (they are added to the picture) stand in a layer of their own, so the whole console is one draw call and they another.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite, Texture } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { bell, lerp, mixTint, smooth as soft, TAU } from "../../fx/curves";
import { smooth } from "../../ui/pixi/smooth";
import type { Acts } from "./acts";
import { Digits, digitAt, long, Roll } from "./digits";
import { Cut } from "./cut";
import { bake, middle, part, round, spr } from "./parts";

const D = reelsLook.console, B = D.button, NINE = 10, THREE = 3, STILL = 0.05, NEAR = 0.004; // not-look: ten digits; by thousands; a width that is as good as reached; a share that is
export type ButtonName = keyof typeof D.buttons;
/** what the emerald does at a press, as it is seen on it (design/parts/reels.ts `modes`) */
export type Mode = keyof typeof D.modes;
type NumName = keyof typeof D.drums;
const NUMS = Object.keys(D.drums) as NumName[], BUTTONS = Object.keys(D.buttons) as ButtonName[];
const even = (u: number): number => soft(0, 1, u);

/** `rim`: the ring round its glass */
const lamp = (lit: boolean, rim: string = D.lamps.rim): Texture => {
  const P = D.lamps, r = P.size / 2;
  return bake(`rl:lamp:${lit}:${rim}`, P.size, P.size, (c) => {
    round(c, r, r, r, rim);
    if (!lit) return round(c, r, r, r * 0.85, P.off); // not-look: the ring round the glass
    const g = c.createRadialGradient(r * 0.8, r * 0.7, 0, r, r, r * 0.85); // not-look: the light's middle in the glass
    P.on.forEach((color, i) => g.addColorStop(i / 2, color));
    round(c, r, r, r * 0.85, g); // not-look: as above
  });
};

/** a dark bed with a rim: under the emerald, under a star that stands on the frame */
const bed = (r: number, rim: number): Texture => bake(`rl:bed:${r}`, 2 * r, 2 * r, (c) => {
  round(c, r, r, r, D.lamps.rim);
  round(c, r, r, r - rim, D.lamps.off);
});
/** the star at the size it stands here: from its big picture at once its edge is all steps */
let small: Texture | null = null;
const star = (): Texture => {
  if (small) return small;
  const w = reelsLook.size.rl_star![0], px = (w * D.icons.star[1] * D.k) / reelsLook.stage.bake, t = smooth("rl_star", px, px);
  return (small = new Texture({ source: t.source, frame: t.frame, orig: new Rectangle(0, 0, w, w) }));
};
/** the well's own ground over what is left of a bigger button's socket */
const mend = (M: (typeof D.mend)[number]): Cut => {
  const t = part("rl_base"), c = new Cut(t, M.at.flatMap(([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [(a - M.from) / t.width, b / t.height] as const)), M.at.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k)), 0, 0); // not-look: two triangles a piece
  c.position.set(M.from, D.baseY);
  return c;
};

/** «stop» in the arrow's ring, in the lamps' light */
const stopSign = (): Texture => {
  const S = D.stop, all = S.side + 2 * S.rim;
  return bake("rl:stop", all, all, (c) => {
    const box = (at: number, r: number, color: string): void => {
      c.beginPath();
      c.roundRect(at, at, all - 2 * at, all - 2 * at, r);
      c.fillStyle = color;
      c.fill();
    };
    box(0, S.r + S.rim, D.lamps.rim);
    box(S.rim, S.r, D.lamps.on[0]);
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
  /** where each group begins now; how much of the star is seen */
  private readonly lead = { stars: 0, bet: 0, tickets: 0 } satisfies Record<NumName, number>;
  private star = 1;
  private readonly seal = middle(bed(D.group.seal.r, D.group.seal.rim));
  readonly gem = new Container({ label: "gem" });
  readonly arrow: Sprite;
  readonly ring: Sprite;
  readonly flash: Sprite;
  private readonly lamps: { box: Container; on: Container; lit: boolean }[] = [];
  private readonly buttons = {} as Record<ButtonName, { box: Container; face: Sprite; sign: Sprite; lamp: Sprite; mark: Container | null; able: boolean }>;
  readonly icons: Record<"star" | "bet" | "ticket", Sprite>;
  private dirty = true;
  /** the spins still to come, in the arrow's ring */
  private readonly count = new Digits("rl_dl", D.count.most);
  private readonly stop: Sprite;
  private readonly stone = spr("rl_gem");
  private readonly want = new Container({ label: "want" });
  private counted = 0;
  private now: Mode = "rest";
  private held = false;
  /** how dark the emerald is; how far its arrow has turned with the row, and what is left of its first quick turn */
  private dull = 0;
  private turned = 0;
  whirl = 0;
  private lean = 0;
  /** no tickets: the plus beside them breathes */
  private inviting = false;
  constructor(private readonly acts: Acts, on: { /** true: it wound the reels and was felt so */ touch: () => boolean; press: () => void; button: (b: ButtonName) => void }) {
    super({ label: "desk" });
    this.scale.set(D.k);
    this.lights.scale.set(D.k);
    this.lights.eventMode = "none";
    const base = spr("rl_base");
    base.anchor.set(0);
    base.y = D.baseY;
    this.icons = { star: middle(star(), 0, ...D.icons.star), bet: spr("rl_ticket", 0, ...D.icons.bet), ticket: spr("rl_ticket", 0, ...D.icons.ticket) };
    this.gem.position.set(D.gem.x, D.gem.y);
    this.stop = middle(stopSign());
    this.count.y = this.stop.y = D.arrow.y - D.gem.y;
    this.count.alpha = this.stop.alpha = 0;
    const Q = D.want, P = Q.plus, ticket = spr("rl_ticket", Q.x, Q.y, Q.k);
    ticket.rotation = Q.turn;
    this.want.y = this.stop.y;
    this.want.alpha = 0;
    this.want.addChild(ticket, spr("rl_btn_plus", P.x, P.y, P.k), spr("rl_i_plus", P.x, P.y, P.k));
    this.gem.addChild(this.stone, this.count, this.stop, this.want);
    this.seal.visible = false;
    this.ring = spr("rl_ring", D.gem.x, D.gem.y);
    this.arrow = spr("rl_arrow", D.arrow.x, D.arrow.y, D.arrow.k);
    this.arrow.anchor.set(D.arrow.ax, D.arrow.ay);
    this.flash = spr("rl_glow", D.flash.x, D.flash.y, D.flash.k);
    this.flash.tint = D.flash.tint;
    this.flash.alpha = 0;
    const plate = new Container({ label: "plate" });
    plate.position.set(D.plate.x, D.plate.y);
    plate.addChild(spr("rl_plate"));
    this.addChild(base, ...D.mend.map(mend), middle(bed(D.bed.r, D.bed.rim), D.gem.x, D.gem.y), this.digits, this.seal, this.icons.star, this.icons.bet, this.icons.ticket, this.gem, this.ring, this.arrow, plate);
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
    this.pressing(hit, () => true, (down) => {
      this.held = down;
      const wound = down && on.touch();
      for (const [o, k] of [[this.gem, 1], [this.arrow, D.arrow.k]] as const) {
        const to = k * (down ? D.gem.down : 1);
        acts.to(o.scale, { x: to, y: to, duration: down ? D.gem.downS : D.gem.upS, ease: down ? ease.out : ease.popStrong, overwrite: true });
      }
      return wound;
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
  /** a press answers at the touch, the act comes with the lift; `look` says true if the hand has felt it already */
  private pressing(c: Container, able: () => boolean, look: (down: boolean) => boolean | void, act: () => void): void {
    c.on("pointerdown", (e: FederatedPointerEvent) => {
      if (!able()) return haptic("tick");
      if (!look(true)) haptic("press");
      onCancel(e.pointerId, () => void (c.destroyed || look(false)));
    });
    c.on("pointerup", () => look(false));
    c.on("pointerupoutside", () => look(false));
    c.on("pointertap", act);
  }
  private button(name: ButtonName, act: () => void): void {
    const L = D.buttons[name], box = new Container({ label: name }), face = spr(L.art), sign = spr(L.sign, L.dx);
    box.position.set(L.x, L.y);
    box.addChild(face, sign);
    const glow = spr("rl_glow", L.x, L.y), k = "k" in L ? L.k : 1;
    face.scale.set(k);
    sign.scale.set(k);
    glow.width = face.texture.width * k * B.lampW;
    glow.height = face.texture.height * k * B.lampH;
    glow.alpha = 0;
    this.lights.addChild(glow);
    const hit = new Container({ label: `hit:${name}` }), [x0, y0, x1, y1] = L.zone;
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    this.pressing(hit, () => this.buttons[name].able, (down) => {
      const to = down ? B.down : 1;
      this.acts.to(box.scale, { x: to, y: to, duration: down ? B.downS : B.upS, ease: down ? ease.out : B.up, overwrite: true });
      face.tint = down ? B.tint : 0xffffff; // not-look: no tint
    }, act);
    this.addChild(box, hit);
    let mark: Container | null = null;
    if ("lamp" in L) {
      const [x, y] = L.lamp, gold = D.lamps.on[2], off = middle(lamp(false, gold), x, y, B.mark); // not-look: the deepest of its gold
      mark = new Container();
      mark.alpha = 0;
      mark.position.set(x, y);
      mark.addChild(spr("rl_glow", 0, 0, D.lamps.glow), middle(lamp(true, gold), 0, 0, B.mark));
      box.addChild(off, mark);
    }
    this.buttons[name] = { box, face, sign, lamp: glow, mark, able: true };
  }

  // ---- the numbers ----
  /** `s`: how long it runs, if not as long as ever */
  show(name: NumName, v: number, still = false, s: number = D.rollS[name]): void {
    const r = this.rolls[name];
    if (still) {
      r.set(v);
      this.wide[name].fill(0);
    }
    else if (r.goal !== v) void r.go(v, s, even);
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
    this.answer(dt);
    if (this.leapT < winLook.wallet.leapS) {
      this.leapT += dt;
      this.dirty = true;
      if (this.leapT >= winLook.wallet.leapS) this.icons.star.scale.set(this.starK);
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
    const N = D.drums[name], G = D.group, v = this.rolls[name].v, len = Math.min(N.n, long(v)), W = this.wide[name], T = reelsLook.digit.drum, o = this.at, fresh = !W[0], near = fresh ? 1 : 1 - Math.exp(-dt / D.follow);
    const wide = name === "stars" && len >= G.from ? G.thousand : 0;
    let sum = D.gap * (len - 1) + wide * Math.floor((len - 1) / THREE), u = 1;
    if (name === "stars") {
      const to = len < G.bare ? 1 : 0;
      this.star = u = Math.abs(to - this.star) < NEAR ? to : this.star + (to - this.star) * near;
      if (u !== to) this.dirty = true;
      this.seal.alpha = 1 - u;
      this.seal.visible = u < 1;
    }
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
    const icon = this.icons[N.icon], pic = icon.texture.width * D.icons[N.icon][1], head = (pic + G.gap) * u, k = Math.min(N.digit, (N.right - N.left - 2 * G.pad - head) / sum);
    // a star that comes throws up the icon; the number swells only as far as its neighbours let it
    const throwing = name === "stars" && this.leapT < winLook.wallet.leapS ? bell(this.leapT / winLook.wallet.leapS) : 0, roll = (D.roll * k) / N.digit;
    const size = throwing ? Math.min(k * (1 + winLook.wallet.leap * throwing), (N.right - N.left - G.pad - head) / sum) : k;
    if (throwing || (name === "stars" && u !== this.sealed)) icon.scale.set((name === "stars" ? this.starK : D.icons[N.icon][1]) * (1 + G.leap * throwing));
    const to = (N.left + N.right - head - sum * k) / 2, was = this.lead[name], lead = (this.lead[name] = fresh || Math.abs(to - was) < STILL ? to : was + (to - was) * near);
    if (lead !== to) this.dirty = true;
    icon.x = lead + pic / 2;
    if (name === "stars") {
      this.sealed = u;
      icon.position.set(lerp(G.seal.x, icon.x, u), lerp(G.seal.y, D.icons.star[0], u));
      this.seal.position.copyFrom(icon.position);
    }
    let x = lead + head + (sum / 2) * (k + size);
    for (let i = 0; i < len; i++) {
      digitAt(v, i, o);
      const at = x - (W[i] / 2) * size;
      x -= (W[i] + D.gap + (i % THREE === THREE - 1 ? wide : 0)) * size;
      this.digits.put(o.d, at, N.y - o.f * roll, size, size, N.from, N.to);
      if (o.f > 0) this.digits.put((o.d + 1) % NINE, at, N.y + (1 - o.f) * roll, size, size, N.from, N.to);
    }
  }

  /** how much of the star stood beside the number a frame ago; how big it is there, or as a seal */
  private sealed = 1;
  private get starK(): number {
    return D.icons.star[1] * lerp(D.group.seal.k, 1, this.star);
  }
  /** how bright the light of a star that comes may be */
  get shine(): number {
    return lerp(D.group.sealGlow, 1, this.star);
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
  /** the icon beside a number that has changed */
  hopIcon(name: keyof typeof D.icons): void {
    this.hop(this.icons[name], name === "star" ? this.starK : D.icons[name][1]);
  }
  /** «look here»: the button hops and its light fades */
  call(name: ButtonName): void {
    const b = this.buttons[name];
    this.hop(b.box);
    this.acts.fromTo(b.lamp, { alpha: B.call }, { alpha: 0, duration: B.callS, overwrite: true, onComplete: () => void (this.inviting && this.beckon()) });
  }
  /** a button that can do nothing now is dull and does not move under the finger */
  able(name: ButtonName, on: boolean): void {
    const b = this.buttons[name];
    if (b.able === on) return;
    b.able = on;
    b.box.tint = on ? 0xffffff : D.asleep; // not-look: no tint
    this.acts.to(b.sign, { alpha: on ? 1 : B.off, duration: B.offS, overwrite: true });
  }
  /** the plus beside the tickets breathes until there are some */
  private beckon(): void {
    this.acts.fromTo(this.buttons.plusT.lamp, { alpha: 0 }, { alpha: B.invite, duration: B.inviteS, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
  }

  // ---- what the emerald does now ----
  /** it may call «press me» */
  get calls(): boolean {
    return this.now !== "none";
  }
  /** `n`: how many spins are still to come */
  mode(m: Mode, n = 0): void {
    this.now = m;
    if ((m === "none") !== this.inviting) {
      this.inviting = m === "none";
      if (this.inviting) this.beckon();
      else this.acts.to(this.buttons.plusT.lamp, { alpha: 0, duration: B.offS, overwrite: true });
    }
    if (!D.modes[m].count || n === this.counted) return;
    this.counted = n;
    this.write(n);
    this.hop(this.count);
  }
  private write(n: number): void {
    const C = D.count, T = reelsLook.digit.drum, H = reelsLook.digit.h, len = Math.min(C.most, long(n));
    let sum = D.gap * (len - 1);
    for (let i = 0, v = n; i < len; i++, v = Math.floor(v / NINE)) sum += T[v % NINE];
    const k = Math.min(C.digit, C.room / sum);
    let x = (sum / 2) * k;
    this.count.begin();
    for (let i = 0, v = n; i < len; i++, v = Math.floor(v / NINE)) {
      const w = T[v % NINE] * k;
      this.count.put(v % NINE, x - w / 2, 0, k, k, -H, H);
      x -= w + D.gap * k;
    }
    this.count.end();
  }
  /** its light, its arrow and its number go over to what it does now */
  private answer(dt: number): void {
    const M = D.modes[this.now], A = D.arrow, near = 1 - Math.exp(-dt * D.modeRate), { arrow, count } = this, dull = Math.max(M.dull, this.held ? D.gem.held : 0);
    if (dull !== this.dull) {
      this.dull = Math.abs(dull - this.dull) < NEAR ? dull : this.dull + (dull - this.dull) * near;
      this.stone.tint = mixTint(0xffffff, D.asleep, this.dull); // not-look: from no tint
    }
    if (arrow.alpha !== M.arrow) arrow.alpha = Math.abs(M.arrow - arrow.alpha) < NEAR ? M.arrow : arrow.alpha + (M.arrow - arrow.alpha) * near;
    this.see(count, M.count ? 1 : 0, near);
    this.see(this.stop, "stop" in M ? M.stop : 0, near);
    // the ticket comes once the arrow has gone: two signs are never half seen together
    this.see(this.want, "want" in M && arrow.alpha < D.want.after ? 1 : 0, near);
    if (M.turn) this.turned = (this.turned + A.rate * ("quick" in M ? M.quick : 1) * dt) % TAU;
    else if (this.turned) {
      // on round to where it stands upright
      this.turned += (TAU - this.turned + A.homeLeast) * A.home * dt;
      if (this.turned >= TAU) this.turned = 0;
    }
    const lean = this.turned + this.whirl;
    if (lean || lean !== this.lean) arrow.rotation = this.lean = lean;
  }
  private see(o: Container, to: number, near: number): void {
    if (o.alpha !== to) o.alpha = Math.abs(to - o.alpha) < NEAR ? to : o.alpha + (to - o.alpha) * near;
    o.visible = o.alpha > 0;
  }
  /** «no»: the emerald shakes its head */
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
  toggle(name: "fast" | "auto", on: boolean): void {
    const b = this.buttons[name], A = this.acts;
    A.to(b.mark, { alpha: on ? 1 : 0, duration: on ? D.gem.downS : B.offS, overwrite: true });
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
    this.acts.fromTo(this, { whirl: -TAU }, { whirl: 0, duration: D.arrow.s, ease: ease.inOut, overwrite: "auto" });
  }
  /** the emerald breathes once: it waits for the next press */
  breathe(after: number): void {
    const S = spinLook.sigh;
    this.acts.fromTo(this.flash, { alpha: 0 }, { alpha: S.gem, duration: S.gemS, delay: after, ease: ease.wave, yoyo: true, repeat: 1, overwrite: true });
  }
  /** the lamps under the emerald: one a spin of the row, they go out one by one */
  row(total: number, lit: number): void {
    // under way the count stands in the stone: the lamps are only a chain that goes out
    const P = D.lamps, rows = total > P.row ? 2 : 1, line = Math.ceil(total / rows), light = lit < total ? P.going : 1;
    this.lamps.forEach((l, i) => {
      l.box.visible = i < total;
      if (i >= total) return;
      const r = Math.floor(i / line), inRow = Math.min(line, total - r * line), k = total === 1 ? P.one : 1, on = i < lit;
      l.box.position.set(((i % line) - (inRow - 1) / 2) * P.dx, (r - (rows - 1) / 2) * P.dy);
      l.box.scale.set(k);
      if (!on && l.lit) {
        this.acts.to(l.on, { alpha: 0, duration: P.offS, overwrite: true });
        this.acts.fromTo(l.box.scale, { x: k * P.one, y: k * P.one }, { x: k, y: k, duration: P.popS, overwrite: true });
      } else this.acts.to(l.on, { alpha: on ? light : 0, duration: on && l.lit ? P.offS : 0, overwrite: true });
      l.lit = on;
    });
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
