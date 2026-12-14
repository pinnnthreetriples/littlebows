// The player's taps during the turbo's cruise (carnival salute): every tap shoots an energy orb from the finger along a
// bowed path into the button's charge (it gulps when the orb lands), the screen's edges glow with the stage and flare at a stage-up; in
// the turbo they chase in carnival colours and a tap bursts into a small firework at the finger. Screen pixels.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { glow as glowTex } from "../../fx/textures";
import { salvo, type Emitter } from "../../fx/particles";

const P = turboLook.taps;
const O = P.orb;
type Pt = { x: number; y: number };
interface Orb { c: Container; parts: Sprite[]; p: { v: number }; a: Pt; b: Pt; m: Pt; busy: boolean }

export class TapFx {
  readonly view = new Container({ label: "tapFx" });
  /** the screen's edge glow: the scene puts it under its buttons, so the glow never washes over the charge */
  readonly edgeView = new Container({ label: "tapEdges" });
  private orbs: Orb[] = [];
  private edges: Sprite[] = [];
  private flare = { v: 0 };
  private cores: Sprite[] = [];
  private coreI = 0;

  constructor() {
    this.view.eventMode = "none";
    for (let i = 0; i < 4; i++) {
      const s = new Sprite(glowTex());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      this.edges.push(s);
    }
    for (let i = 0; i < 4; i++) {
      const s = new Sprite(glowTex());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      this.cores.push(s);
    }
    for (let i = 0; i < O.pool; i++) {
      const c = new Container({ label: "orb" });
      const parts: Sprite[] = [];
      // the trail (oldest first), the glow, the white-hot core
      for (let k = 0; k < O.trail + 1; k++) {
        const s = new Sprite(glowTex());
        s.anchor.set(0.5);
        s.blendMode = "add";
        parts.push(s);
      }
      const core = new Sprite(tex("fx_star"));
      core.anchor.set(0.5);
      core.blendMode = "add";
      parts.push(core);
      c.addChild(...parts);
      c.visible = false;
      this.orbs.push({ c, parts, p: { v: 0 }, a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, m: { x: 0, y: 0 }, busy: false });
    }
    this.edgeView.eventMode = "none";
    this.edgeView.addChild(...this.edges);
    this.view.addChild(...this.orbs.map((o) => o.c), ...this.cores);
  }

  /** a tap at `at` (screen px): an orb flies to `to` (the charge's front) and `onLand` runs when it gets there; in the
   *  turbo the tap is a firework at the finger instead */
  tap(at: Pt, to: Pt, stage: number, turbo: boolean, fx: Emitter, onLand: () => void): void {
    if (turbo) {
      const col = palette[turboLook.salute.fireworks.colors[Math.floor(Math.random() * turboLook.salute.fireworks.colors.length)]];
      salvo(fx, at.x, at.y, P.burst.n, col);
      const c = this.cores[this.coreI++ % this.cores.length];
      c.visible = true;
      c.position.set(at.x, at.y);
      c.tint = col;
      gsap.fromTo(c, { width: P.burst.core, height: P.burst.core, alpha: P.burst.coreAlpha }, { alpha: 0, duration: P.burst.coreOut, overwrite: true, onComplete: () => void (c.visible = false) });
      return;
    }
    const o = this.orbs.find((x) => !x.busy) ?? this.orbs[0];
    gsap.killTweensOf(o.p);
    o.busy = true;
    o.a = { ...at };
    o.b = { ...to };
    const dx = to.x - at.x, dy = to.y - at.y, d = Math.hypot(dx, dy);
    // the bow: up and away from the straight line
    o.m = { x: (at.x + to.x) / 2 - (dy / (d || 1)) * d * O.bow * Math.sign(dx || 1), y: Math.min(at.y, to.y) - d * O.bow };
    const col = palette[O.colors[Math.min(O.colors.length - 1, stage)]];
    o.parts.forEach((s, i) => {
      if (i < o.parts.length - 1) s.tint = col;
    });
    o.c.visible = true;
    this.place(o, 0);
    gsap.fromTo(o.p, { v: 0 }, { v: 1, duration: O.duration, ease: O.ease, onUpdate: () => this.place(o, o.p.v), onComplete: () => {
      o.c.visible = false;
      o.busy = false;
      onLand();
    } });
  }

  /** a stage-up: the edges flare */
  stageUp(): void {
    gsap.fromTo(this.flare, { v: P.edge.flare }, { v: 0, ...P.edge.flareOut, overwrite: true });
  }

  /** the orb at share p of its flight: a quadratic curve, the trail behind it */
  private place(o: Orb, p: number): void {
    const at = (u: number): Pt => {
      const q = Math.max(0, u), r = 1 - q;
      return { x: r * r * o.a.x + 2 * r * q * o.m.x + q * q * o.b.x, y: r * r * o.a.y + 2 * r * q * o.m.y + q * q * o.b.y };
    };
    const k = 1 - (1 - O.endK) * p;
    const n = o.parts.length;
    o.parts.forEach((s, i) => {
      const core = i === n - 1, lag = core ? 0 : (n - 2 - i) * O.trailGap;
      const pt = at(p - lag);
      s.position.set(pt.x, pt.y);
      const size = core ? O.core : O.size * (1 - (n - 2 - i) / (O.trail + 1));
      s.width = s.height = size * k;
      s.alpha = core ? 1 : 1 - (n - 2 - i) / (O.trail + 1);
      if (core) s.rotation = p * Math.PI * 2;
    });
  }

  /** every frame: the screen's size, the stage, whether the turbo runs */
  update(t: number, w: number, h: number, stage: number, turbo: boolean, on: boolean): void {
    const E = P.edge;
    const pu = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * E.cycle);
    const base = !on ? 0 : turbo ? E.turbo * (1 - E.pulse + E.pulse * pu) : E.alpha[Math.min(2, stage)] * (1 - E.pulse * (1 - pu));
    const a = base + this.flare.v;
    const step = Math.floor(t * E.cycle * 2);
    const i0 = E.thick * E.inset;
    const place = [[w / 2, i0, w * E.over, E.thick * 2], [w - i0, h / 2, E.thick * 2, h * E.over], [w / 2, h - i0, w * E.over, E.thick * 2], [i0, h / 2, E.thick * 2, h * E.over]];
    this.edges.forEach((s, i) => {
      s.visible = a > E.min;
      if (!s.visible) return;
      const [x, y, sw, sh] = place[i];
      s.position.set(x, y);
      s.width = sw;
      s.height = sh;
      s.alpha = Math.min(1, a);
      s.tint = palette[turbo ? E.colors[(step + i) % E.colors.length] : E.stageColors[Math.min(2, stage)]];
    });
  }

  dispose(): void {
    for (const o of this.orbs) gsap.killTweensOf(o.p);
    gsap.killTweensOf(this.flare);
    for (const c of this.cores) gsap.killTweensOf(c);
  }
}
