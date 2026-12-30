// The console's six buttons, the app's own: round ones of violet and green glass on the plates of the numbers, two capsules for «fast» and «auto»; the stars' plate is a button
// itself. Under the finger a button goes down and its plate with it (the plate of the row leans to the side that is pressed); let go, it clicks: a flash runs over it and it
// springs up. On, the glass of «fast» and «auto» burns; the bolt flares and throws sparks, the arrows are drawn back, let go and run. What moves after the tap is a function
// of time; what is added to the picture stands in `lights`.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { deskLook } from "../../design/parts/reelsDesk";
import { ease } from "../../design/tokens";
import { approach, mixTint } from "../../fx/curves";
import type { Acts } from "./acts";
import { shake } from "./nay";
import { spr, swapArt } from "./parts";

const D = reelsLook.console, B = D.button, L = deskLook, P = L.plate, Z = L.bolt, A = L.auto, N = L.nay, NEAR = 0.004; // not-look: a share that is as good as reached
const ONE = { x: 1, y: 1 } as const; // not-look: its own size
export type ButtonName = keyof typeof D.buttons;
type Plates = Record<keyof typeof D.plates, Container>;
const NAMES = Object.keys(D.buttons) as ButtonName[];
interface Look { art?: ArtName; lit?: ArtName; sign?: ArtName; plate?: keyof Plates; lean?: number; x: number; y: number; zone: readonly [number, number, number, number] }
interface Knob { /** what goes down */ key: Container; face: Sprite; /** the same burning */ lit: Sprite | null; sign: Sprite | null; glow: Sprite; /** the flash of the click */ click: Sprite; able: boolean; held: boolean; /** how dull it is; what is left of its «no» */ dull: number; no: number }

export interface PressHandle {
  cancel: () => void;
}
/** Called at pointerdown; returns a validator checked at pointertap, or null to refuse the press. */
export type PressGuard = () => (() => boolean) | null;

/** a press answers at the touch, the act comes with the lift; `look` says true if the hand has felt it already; `no`: it can do nothing now.
 *  Tracks a single pointerId, captures intent at pointerdown, cancels on pointercancel / hide / blur / external invalidation, and ignores
 *  pointertap if the button was disabled at pointerdown or spend conditions changed before lift. */
export function pressing(
  c: Container,
  able: () => boolean,
  look: (down: boolean) => boolean | void,
  act: () => void,
  no?: () => void,
  guard?: PressGuard,
): PressHandle {
  let armed: { id: number; valid: (() => boolean) | null } | null = null;
  let pending: { id: number; valid: (() => boolean) | null } | null = null;
  let stopCancel: (() => void) | null = null;
  const onHide = (): void => {
    if (document.hidden) cancel();
  };
  const dropListeners = (): void => {
    stopCancel?.();
    stopCancel = null;
    document.removeEventListener("visibilitychange", onHide);
    removeEventListener("blur", cancel);
  };
  const cancel = (): void => {
    const was = armed !== null;
    armed = null;
    pending = null;
    dropListeners();
    if (was && !c.destroyed) look(false);
  };
  c.on("pointerdown", (e: FederatedPointerEvent) => {
    pending = null;
    if (armed !== null) return;
    if (!able()) {
      no?.();
      return haptic("tick");
    }
    const valid = guard ? guard() : null;
    if (guard && valid === null) {
      no?.();
      return haptic("tick");
    }
    armed = { id: e.pointerId, valid };
    if (!look(true)) haptic("press");
    stopCancel = onCancel(e.pointerId, cancel);
    document.addEventListener("visibilitychange", onHide);
    addEventListener("blur", cancel);
  });
  c.on("pointerup", (e: FederatedPointerEvent) => {
    if (!armed || e.pointerId !== armed.id) return;
    const g = armed;
    armed = null;
    dropListeners();
    if (!c.destroyed) look(false);
    pending = g;
    queueMicrotask(() => {
      if (pending === g) pending = null;
    });
  });
  c.on("pointerupoutside", (e: FederatedPointerEvent) => {
    if (!armed || e.pointerId !== armed.id) return;
    armed = null;
    pending = null;
    dropListeners();
    if (!c.destroyed) look(false);
  });
  c.on("pointertap", (e: FederatedPointerEvent) => {
    const g = pending;
    pending = null;
    if (!g || g.id !== e.pointerId) return;
    if (!able()) return;
    if (g.valid && !g.valid()) return;
    act();
  });
  c.once("destroyed", cancel);
  return { cancel };
}

export class Knobs {
  readonly all = new Container({ label: "knobs" });
  readonly lights = new Container({ label: "knobLights" });
  private readonly of = {} as Record<ButtonName, Knob>;
  /** no tickets: the plus beside them breathes */
  private inviting = false;
  private readonly flare: Sprite;
  private readonly sparks: Sprite[];
  private fast = false;
  private auto = false;
  /** since the bolt was lit, since it flickered; since the arrows were let go */
  private boltT: number = Z.sparks.s;
  private idle = 0;
  private autoT = 0;
  /** how fast the arrows turn, how bright the two faces are */
  private spin = 0;
  private readonly bright = { fast: 0, auto: 0 };
  private readonly play = spr("rl_i_play");
  private readonly halt = spr("rl_stop_in", 0, 0, A.stop);
  private readonly handles: PressHandle[] = [];

  constructor(private readonly acts: Acts, private readonly plates: Plates, press: (b: ButtonName) => void, private readonly guard?: (b: ButtonName) => PressGuard | undefined) {
    for (const name of NAMES) this.button(name, () => press(name));
    const F = D.buttons.fast;
    this.flare = spr("rl_i_fast", F.x, F.y, Z.k);
    this.sparks = Array.from({ length: Z.sparks.n }, () => {
      const s = spr("rl_glow", F.x, F.y);
      s.tint = Z.sparks.tint;
      return s;
    });
    this.lights.addChild(this.flare, ...this.sparks);
    for (const s of this.lights.children) s.blendMode = "add";
    this.halt.visible = false;
    this.of.auto.key.addChild(this.play, this.halt);
    this.shade("fast");
    this.shade("auto");
    this.throw();
  }
  private button(name: ButtonName, act: () => void): void {
    const K: Look = D.buttons[name], on = K.plate ? this.plates[K.plate] : null, art = K.art ?? (K.plate && D.plates[K.plate].art), plus = K.sign === "rl_i_plus";
    // without a picture of its own the whole plate is the key
    const own = K.art ? new Container({ label: name }) : null, key = own ?? on;
    if (!art || !key) throw new Error(`no picture of ${name}`);
    const face = own ? spr(art) : (key.children[0] as Sprite), sign = K.sign ? spr(K.sign) : null, lit = K.lit ? spr(K.lit) : null;
    if (own) {
      own.position.set(K.x, K.y);
      own.addChild(face);
      if (lit) own.addChild(lit);
      if (sign) own.addChild(sign);
      (on ?? this.all).addChild(own);
    }
    const glow = spr("rl_glow", K.x, K.y), click = spr(art, K.x, K.y);
    glow.width = face.texture.width * B.lampW;
    glow.height = face.texture.height * B.lampH;
    if (lit) glow.tint = B.warm;
    glow.alpha = click.alpha = 0;
    this.lights.addChild(glow, click);
    const hit = new Container({ label: `hit:${name}` }), [x0, y0, x1, y1] = K.zone, plate = on && on !== key ? on : null, low = own ? B.down : P.down, deep = own ? B.fall : P.fall;
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    this.handles.push(pressing(hit, () => this.of[name].able, (down) => {
      const b = this.of[name], to = down ? low : 1, duration = down ? B.downS : B.upS, how = down ? ease.out : B.up;
      this.acts.to(key.scale, { x: to, y: to, duration, ease: how, overwrite: true });
      this.acts.to(key, { y: K.y + (down ? deep : 0), duration, ease: how, overwrite: true });
      if (plate && K.lean) this.acts.to(plate, { rotation: down ? K.lean * P.lean : 0, duration, ease: how, overwrite: true });
      else if (plate) {
        this.acts.to(plate.scale, { x: down ? P.down : 1, y: down ? P.down : 1, duration, ease: how, overwrite: true });
        this.acts.to(plate, { y: K.y + (down ? P.fall : 0), duration, ease: how, overwrite: true });
      }
      b.held = down;
      this.paint(name);
    }, () => {
      // (a finger that has slid off has pressed nothing: no flash)
      if (this.of[name].able) {
        this.clicked(name);
        this.answer(name, plus);
      }
      act();
    }, () => void (this.of[name].no = 1), this.guard?.(name)));
    this.all.addChild(hit);
    this.of[name] = { key, face, lit, sign, glow, click, able: true, held: false, dull: 0, no: 0 };
  }
  /** Cancels any in-flight button presses (e.g. when spend mode transitions from demo to real). */
  cancelPresses(): void {
    for (const h of this.handles) h.cancel();
  }
  private demo = false;
  /** Switches non-CTA console buttons (minus, plusB, fast, auto) to brushed demo silver, leaving emerald `plusT` vivid. */
  setDemo(on: boolean): void {
    if (this.demo === on) return;
    this.demo = on;
    for (const name of NAMES) {
      if (name === "plusT" || name === "plusS") continue;
      const K: Look = D.buttons[name], b = this.of[name];
      if (K.art) swapArt(b.face, K.art, on);
      if (K.sign && b.sign) swapArt(b.sign, K.sign, on);
    }
    swapArt(this.play, "rl_i_play", on);
  }
  /** it is let go: the light flashes over it and runs out from under its rim */
  private clicked(name: ButtonName): void {
    const { click } = this.of[name], C = B.click;
    this.acts.fromTo(click, { alpha: name === "plusS" ? P.click : C.a }, { alpha: 0, duration: C.s, ease: ease.out, overwrite: true });
    this.acts.fromTo(click.scale, { ...ONE }, { x: C.k, y: C.k, duration: C.s, ease: ease.out, overwrite: true });
  }
  /** the colour of its face and its sign: in the shade while it is held, dull while it can do nothing */
  private paint(name: ButtonName): void {
    const { face, sign, dull, held } = this.of[name];
    if (name === "fast" || name === "auto") return this.shade(name);
    face.tint = held ? B.tint : mixTint(0xffffff, B.dull, dull); // not-look: from no tint
    if (sign) sign.tint = mixTint(0xffffff, B.dullSign, dull); // not-look: from no tint
  }
  /** it has heard: the plus turns over, the minus is drawn wide and springs back */
  private answer(name: ButtonName, plus: boolean): void {
    const { sign } = this.of[name], T = L.plus;
    if (!sign) return;
    if (name === "minus") return void this.acts.fromTo(sign.scale, { ...L.minus }, { ...ONE, duration: T.s, ease: T.ease, overwrite: true });
    if (!plus) return;
    this.acts.fromTo(sign, { rotation: T.turn }, { rotation: 0, duration: T.s, ease: T.ease, overwrite: true });
    this.acts.fromTo(sign.scale, { x: T.k, y: T.k }, { ...ONE, duration: T.s, ease: ease.out, overwrite: true });
  }
  /** «look here»: the button hops, its plate with it, and its light fades */
  call(name: ButtonName): void {
    const { key, glow } = this.of[name], H = D.hop, K: Look = D.buttons[name], plate = K.plate && this.plates[K.plate];
    if (plate && plate !== key) this.acts.fromTo(plate.scale, { x: P.call, y: P.call }, { ...ONE, duration: H.s, ease: H.ease, overwrite: true });
    this.acts.fromTo(key.scale, { x: H.k, y: H.k }, { ...ONE, duration: H.s, ease: H.ease, overwrite: true });
    this.acts.fromTo(glow, { alpha: B.call }, { alpha: 0, duration: B.callS, overwrite: true, onComplete: () => void (this.inviting && this.beckon()) });
  }
  /** a button that can do nothing now goes dull and only shakes its head under the finger; alive again, its sign hops */
  able(name: ButtonName, on: boolean): void {
    const b = this.of[name], K = N.back;
    if (b.able === on) return;
    b.able = on;
    if (!b.sign) return;
    this.acts.to(b.sign, { alpha: on ? 1 : B.off, duration: B.offS, overwrite: "auto" });
    if (on) this.acts.line({ delay: name === "plusB" ? K.lag : 0 }).to(b.sign.scale, { x: K.k, y: K.k, duration: K.upS, ease: ease.out, overwrite: true }).to(b.sign.scale, { ...ONE, duration: K.s, ease: ease.spring });
  }
  /** no tickets: the plus beside them breathes until there are some */
  invite(on: boolean): void {
    if (on === this.inviting) return;
    this.inviting = on;
    if (on) this.beckon();
    else this.acts.to(this.of.plusT.glow, { alpha: 0, duration: B.offS, overwrite: true });
  }
  private beckon(): void {
    this.acts.fromTo(this.of.plusT.glow, { alpha: 0 }, { alpha: B.invite, duration: B.inviteS, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
  }
  toggle(name: "fast" | "auto", on: boolean): void {
    const { glow } = this.of[name];
    this[name] = on;
    if (name === "auto") {
      this.play.visible = !on;
      this.halt.visible = on;
      this.autoT = 0;
      if (on) this.spin = A.back;
    } else if (on) this.boltT = this.idle = 0;
    if (on) this.acts.fromTo(glow, { alpha: B.lit }, { alpha: B.rest, duration: B.breath, yoyo: true, repeat: -1, ease: ease.wave, overwrite: true });
    else this.acts.to(glow, { alpha: 0, duration: B.offS, overwrite: true });
  }

  // ---- every frame ----
  step(dt: number): void {
    for (const k of NAMES) {
      // a light that is out is not drawn
      const { glow, click } = this.of[k];
      glow.visible = glow.alpha > 0;
      click.visible = click.alpha > 0;
      this.feel(k, dt);
    }
    this.light("fast", this.fast, dt);
    this.light("auto", this.auto, dt);
    this.run(dt);
    this.crackle(dt);
  }
  /** it goes dull or comes alive; it shakes its head, the sign more than the glass it lies in */
  private feel(name: ButtonName, dt: number): void {
    const b = this.of[name], to = b.able ? 0 : 1;
    if (b.dull !== to) {
      const v = approach(b.dull, to, N.rate, dt);
      b.dull = Math.abs(to - v) < NEAR ? to : v;
      this.paint(name);
    }
    if (!b.no) return;
    b.no = Math.max(0, b.no - dt / N.s);
    const dx = N.x * shake(b.no);
    b.key.x = D.buttons[name].x + dx * N.glass;
    if (b.sign) b.sign.x = dx * (1 - N.glass);
  }
  private light(name: "fast" | "auto", on: boolean, dt: number): void {
    const was = this.bright[name], to = on ? 1 : 0;
    if (was === to) return;
    const v = approach(was, to, L.face.rate, dt);
    this.bright[name] = Math.abs(to - v) < NEAR ? to : v;
    this.shade(name);
  }
  private shade(name: "fast" | "auto"): void {
    const { face, lit, sign, held, dull } = this.of[name], u = this.bright[name], S = mixTint(mixTint(L.face.sign.off, L.face.sign.on, u), B.dullSign, dull);
    face.tint = held ? B.tint : mixTint(0xffffff, B.dull, dull); // not-look: from no tint
    if (lit) {
      lit.alpha = u;
      lit.visible = u > 0;
      lit.tint = held ? B.tint : 0xffffff; // not-look: no tint
    }
    if (sign) sign.tint = S;
    if (name === "auto") this.play.tint = this.halt.tint = S;
  }
  private run(dt: number): void {
    const { sign } = this.of.auto;
    if (!sign) return;
    if (this.auto) {
      this.autoT += dt;
      this.spin = approach(this.spin, this.autoT < A.kickS ? A.kick : A.rate, A.follow, dt);
      sign.rotation = (sign.rotation + this.spin * dt) % (2 * Math.PI);
    } else if (sign.rotation) {
      // two arrows alike: half a round brings them home
      const r = ((sign.rotation % Math.PI) + Math.PI) % Math.PI, left = Math.PI - r, by = (left + A.least) * A.home * dt;
      sign.rotation = by >= left ? 0 : r + by;
    }
  }
  private crackle(dt: number): void {
    const { flare } = this, { sign } = this.of.fast, S = Z.sparks;
    if (this.boltT < Math.max(Z.s, S.s)) {
      this.boltT += dt;
      this.throw();
    } else if (this.fast && (this.idle += dt) > Z.again.every) this.idle = 0;
    const u = this.boltT / Z.s, again = this.fast && this.idle < Z.again.s && this.boltT > Z.s, left = u < 1 ? 1 - u : again ? 1 - this.idle / Z.again.s : 0;
    flare.visible = left > 0;
    if (left <= 0) {
      if (sign?.x) sign.x = 0;
      return;
    }
    const t = u < 1 ? this.boltT : this.idle, flick = Math.sin(t * Z.hz) > 0 ? 1 : 0.25; // not-look: on, and nearly off
    flare.alpha = (u < 1 ? Z.a : Z.again.a) * left * flick;
    if (sign) sign.x = (u < 1 ? Z.jolt * left * Math.sin(t * Z.hz * 1.7) : 0); // not-look: not in step with the light
  }
  /** the sparks of the bolt: where they are so long after it was lit */
  private throw(): void {
    const S = Z.sparks, t = this.boltT, K = D.buttons.fast, on = t < S.s, way = (S.v * (1 - Math.exp(-S.drag * t))) / S.drag;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i], a = i * 2.4 + 0.5, far = way * (0.6 + 0.4 * ((i * 0.618) % 1)); // not-look: no two go the same way
      s.visible = on;
      if (!on) continue;
      s.position.set(K.x + Math.cos(a) * far, K.y + Math.sin(a) * far * 0.8 + S.g * t * t); // not-look: they start wide
      s.scale.set(S.size * (1 - t / S.s) * (0.7 + 0.3 * Math.cos(i * 5))); // not-look: they differ
      s.alpha = 1 - t / S.s;
    }
  }
}
