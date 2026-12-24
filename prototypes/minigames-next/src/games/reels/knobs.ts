// The console's six buttons: keys cut out of a stone, each in a socket with a gold rim. The rim stands still, the key goes down in it under the finger and its upper edge throws a
// shade on it; let go, it clicks: a flash runs over it and it springs up. The pluses turn over at a tap, the bolt of «fast» flares and
// throws sparks, the arrows of «auto» are drawn back, let go and run. What moves after the tap is a function of time; what is added to the picture stands in `lights`.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { deskLook } from "../../design/parts/reelsDesk";
import { ease } from "../../design/tokens";
import { approach, mixTint } from "../../fx/curves";
import type { Acts } from "./acts";
import { spr } from "./parts";

const D = reelsLook.console, B = D.button, L = deskLook, Z = L.bolt, A = L.auto, NEAR = 0.004; // not-look: a share that is as good as reached
const ONE = { x: 1, y: 1 } as const; // not-look: its own size
export type ButtonName = keyof typeof D.buttons;
const NAMES = Object.keys(D.buttons) as ButtonName[];
interface Knob { key: Container; face: Sprite; sign: Sprite; glow: Sprite; /** the flash of the click */ click: Sprite; mark: Sprite | null; able: boolean; held: boolean }

/** a press answers at the touch, the act comes with the lift; `look` says true if the hand has felt it already */
export function pressing(c: Container, able: () => boolean, look: (down: boolean) => boolean | void, act: () => void): void {
  c.on("pointerdown", (e: FederatedPointerEvent) => {
    if (!able()) return haptic("tick");
    if (!look(true)) haptic("press");
    onCancel(e.pointerId, () => void (c.destroyed || look(false)));
  });
  c.on("pointerup", () => look(false));
  c.on("pointerupoutside", () => look(false));
  c.on("pointertap", act);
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

  constructor(private readonly acts: Acts, press: (b: ButtonName) => void) {
    for (const name of NAMES) this.button(name, () => press(name));
    const F = D.buttons.fast;
    this.flare = spr("rl_i_fast", F.x + F.dx, F.y, Z.k);
    this.sparks = Array.from({ length: Z.sparks.n }, () => {
      const s = spr("rl_glow", F.x + F.dx, F.y);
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
    const K = D.buttons[name], box = new Container({ label: name }), key = new Container({ label: `key:${name}` }), face = spr(K.art), sign = spr(K.sign, K.dx), plus = K.sign === "rl_i_plus";
    box.position.set(K.x, K.y);
    key.addChild(face, sign);
    box.addChild(spr(K.rim), key);
    const glow = spr("rl_glow", K.x, K.y), click = spr(K.art, K.x, K.y);
    glow.width = face.texture.width * B.lampW;
    glow.height = face.texture.height * B.lampH;
    glow.alpha = click.alpha = 0;
    this.lights.addChild(glow, click);
    let mark: Sprite | null = null;
    if ("lamp" in K) {
      const [x, y] = K.lamp;
      mark = spr("rl_pip", x, y, L.mark.k);
      mark.alpha = 0;
      box.addChild(spr("rl_lamp_off", x, y, L.mark.k), mark);
    }
    const hit = new Container({ label: `hit:${name}` }), [x0, y0, x1, y1] = K.zone;
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.hitArea = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    pressing(hit, () => this.of[name].able, (down) => {
      const b = this.of[name], to = down ? B.down : 1, duration = down ? B.downS : B.upS, how = down ? ease.out : B.up;
      this.acts.to(key.scale, { x: to, y: to, duration, ease: how, overwrite: true });
      this.acts.to(key, { y: down ? B.fall : 0, duration, ease: how, overwrite: true });
      if (b.held && !down) this.clicked(name);
      b.held = down;
      this.paint(name);
    }, () => {
      if (plus && this.of[name].able) this.turnOver(name);
      act();
    });
    this.all.addChild(box, hit);
    this.of[name] = { key, face, sign, glow, click, mark, able: true, held: false };
  }
  /** it is let go: the light flashes over it and runs out from under its rim */
  private clicked(name: ButtonName): void {
    const { click } = this.of[name], C = B.click;
    this.acts.fromTo(click, { alpha: C.a }, { alpha: 0, duration: C.s, ease: ease.out, overwrite: true });
    this.acts.fromTo(click.scale, { ...ONE }, { x: C.k, y: C.k, duration: C.s, ease: ease.out, overwrite: true });
  }
  /** the colour of its face and its sign: in the shade while it is held, dull while it can do nothing */
  private paint(name: ButtonName): void {
    const { face, sign, able, held } = this.of[name];
    if (name === "fast" || name === "auto") return this.shade(name);
    face.tint = held ? B.tint : able ? 0xffffff : B.dull; // not-look: no tint
    sign.tint = able ? 0xffffff : B.dullSign; // not-look: no tint
  }
  /** the plus turns over: it has heard */
  private turnOver(name: ButtonName): void {
    const { sign } = this.of[name], P = L.plus;
    this.acts.fromTo(sign, { rotation: P.turn }, { rotation: 0, duration: P.s, ease: P.ease, overwrite: true });
    this.acts.fromTo(sign.scale, { x: P.k, y: P.k }, { ...ONE, duration: P.s, ease: ease.out, overwrite: true });
  }
  /** «look here»: the button hops and its light fades */
  call(name: ButtonName): void {
    const { key, glow } = this.of[name], H = D.hop;
    this.acts.fromTo(key.scale, { x: H.k, y: H.k }, { ...ONE, duration: H.s, ease: H.ease, overwrite: true });
    this.acts.fromTo(glow, { alpha: B.call }, { alpha: 0, duration: B.callS, overwrite: true, onComplete: () => void (this.inviting && this.beckon()) });
  }
  /** a button that can do nothing now is dull and does not move under the finger */
  able(name: ButtonName, on: boolean): void {
    const b = this.of[name];
    if (b.able === on) return;
    b.able = on;
    this.paint(name);
    this.acts.to(b.sign, { alpha: on ? 1 : B.off, duration: B.offS, overwrite: "auto" });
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
    }
    this.light("fast", this.fast, dt);
    this.light("auto", this.auto, dt);
    this.run(dt);
    this.crackle(dt);
  }
  private light(name: "fast" | "auto", on: boolean, dt: number): void {
    const was = this.bright[name], to = on ? 1 : 0;
    if (was === to) return;
    const v = approach(was, to, L.face.rate, dt);
    this.bright[name] = Math.abs(to - v) < NEAR ? to : v;
    this.shade(name);
  }
  private shade(name: "fast" | "auto"): void {
    const { face, sign, mark, held } = this.of[name], u = this.bright[name], S = held ? 0xffffff : mixTint(L.face.sign, 0xffffff, u); // not-look: to no tint
    face.tint = held ? B.tint : mixTint(L.face.off, L.face.on, u);
    sign.tint = S;
    if (name === "auto") this.play.tint = this.halt.tint = S;
    if (mark) mark.alpha = u;
  }
  private run(dt: number): void {
    const { sign } = this.of.auto;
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
    const { flare } = this, { sign } = this.of.fast, K = D.buttons.fast, S = Z.sparks;
    if (this.boltT < Math.max(Z.s, S.s)) {
      this.boltT += dt;
      this.throw();
    } else if (this.fast && (this.idle += dt) > Z.again.every) this.idle = 0;
    const u = this.boltT / Z.s, again = this.fast && this.idle < Z.again.s && this.boltT > Z.s, left = u < 1 ? 1 - u : again ? 1 - this.idle / Z.again.s : 0;
    flare.visible = left > 0;
    if (left <= 0) {
      if (sign.x !== K.dx) sign.x = K.dx;
      return;
    }
    const t = u < 1 ? this.boltT : this.idle, flick = Math.sin(t * Z.hz) > 0 ? 1 : 0.25; // not-look: on, and nearly off
    flare.alpha = (u < 1 ? Z.a : Z.again.a) * left * flick;
    sign.x = K.dx + (u < 1 ? Z.jolt * left * Math.sin(t * Z.hz * 1.7) : 0); // not-look: not in step with the light
  }
  /** the sparks of the bolt: where they are so long after it was lit */
  private throw(): void {
    const S = Z.sparks, t = this.boltT, K = D.buttons.fast, on = t < S.s, way = (S.v * (1 - Math.exp(-S.drag * t))) / S.drag;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i], a = i * 2.4 + 0.5, far = way * (0.6 + 0.4 * ((i * 0.618) % 1)); // not-look: no two go the same way
      s.visible = on;
      if (!on) continue;
      s.position.set(K.x + K.dx + Math.cos(a) * far, K.y + Math.sin(a) * far * 0.8 + S.g * t * t); // not-look: they start wide
      s.scale.set(S.size * (1 - t / S.s) * (0.7 + 0.3 * Math.cos(i * 5))); // not-look: they differ
      s.alpha = 1 - t / S.s;
    }
  }
}
