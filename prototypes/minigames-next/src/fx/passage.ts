// The passage of light into the secret room (old room/portal.js + portal.css). The door's side grows it until it is
// everything (enter); the room starts under the same picture and lets it go into the heart of the wheel (leave).
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { onFrame } from "../core/loop";
import { palette } from "../design/tokens";
import { passageLook } from "../design/parts/passage";
import { passageBase, passageCore, passageEdge, rays } from "./textures";
import { pic } from "../ui/pixi/kit";

const P = passageLook;
const D2R = Math.PI / 180;
/** the old keyframes: 0 → 20% fades in, 80% → 100% fades out */
const fade = (u: number, a: number, b: number) => (u < a ? u / a : u > b ? (1 - u) / (1 - b) : 1);

// the door's side hands its passage to the room, which lets it go once its first frames are drawn (old: the room's
// page carried the same picture); if no room takes it, it lets go by itself
let waiting: Passage | null = null;
export function handOver(p: Passage, W: number, H: number): void {
  waiting = p;
  gsap.delayedCall(passageLook.handOver, () => {
    if (waiting !== p) return;
    waiting = null;
    p.leave(W * passageLook.at.x, H * passageLook.at.y);
  });
}
export function takePassage(): Passage | null {
  const p = waiting;
  waiting = null;
  return p;
}

export class Passage extends Container {
  private bg = new Container();
  private far = new Container();
  private core: Sprite;
  private hoops: Graphics[] = [];
  private stars: Sprite[] = [];
  private stop: () => void;
  private vmin = 1;
  private vmax = 1;

  /** full: the picture is whole from the first frame (the room's side) */
  constructor(W: number, H: number, full: boolean) {
    super({ label: "passage" });
    this.eventMode = "none";
    for (const t of [passageBase(), rays("passage", "white", P.rays.alpha, P.rays.on, P.rays.period), passageEdge()]) {
      const s = new Sprite(t);
      s.anchor.set(0.5);
      this.bg.addChild(s);
    }
    this.core = new Sprite(passageCore());
    this.core.anchor.set(0.5);
    for (let i = 0; i < P.hoops.n; i++) this.hoops.push(new Graphics());
    for (let i = 0; i < P.stars.n; i++) this.stars.push(pic("fx_star", P.stars.size));
    this.far.addChild(this.core, ...this.hoops, ...this.stars);
    this.addChild(this.bg, this.far);
    this.size(W, H);
    this.bg.alpha = full ? 1 : 0;
    this.core.scale.set(full ? this.coreK : this.coreK * P.core.from);
    this.stop = onFrame((_dt, now) => this.tick(now / 1000));
  }

  private coreK = 1;
  private starK = 1;
  /** hoops and stars together fade by this on the way out */
  restK = 1;
  size(W: number, H: number): void {
    const x = W * P.at.x, y = H * P.at.y;
    const r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    this.vmin = Math.min(W, H) / 100;
    this.vmax = Math.max(W, H) / 100;
    for (const s of this.bg.children as Sprite[]) {
      s.position.set(x, y);
      s.width = s.height = r * 2;
    }
    this.far.position.set(x, y);
    this.coreK = (P.core.vmin * this.vmin) / this.core.texture.width;
    this.starK = this.stars[0]?.scale.x ?? this.starK;
    this.hoops.forEach((g, i) => {
      const thin = i % 2 === 1;
      g.clear().circle(0, 0, (P.hoops.vmin * this.vmin) / 2).stroke({ width: (thin ? P.hoops.thin : P.hoops.wide) * this.vmin, color: thin ? palette.gold3 : palette.cyan1 });
    });
  }

  private tick(t: number): void {
    const H = P.hoops, S = P.stars;
    this.hoops.forEach((g, i) => {
      const u = (t / H.period + i / H.n) % 1;
      const k = H.from + (1 - H.from) * u * u;
      g.scale.set(k);
      g.alpha = fade(u, H.fadeIn, H.fadeOut) * this.restK;
    });
    this.stars.forEach((s, i) => {
      const u = (t / S.period + ((i * S.spread) % S.n) / S.n) % 1;
      const e = u * u;
      const a = (i * S.step + S.offset) * D2R;
      const d = e * S.to * this.vmax;
      s.position.set(Math.cos(a) * d, Math.sin(a) * d);
      s.scale.set(this.starK * (S.from + (S.end - S.from) * e));
      s.alpha = fade(u, S.fadeIn, S.fadeOut) * this.restK;
    });
  }

  /** the door's side: the light grows until it is everything; resolves after the breath inside */
  enter(): Promise<void> {
    const E = P.enter;
    gsap.to(this.bg, { alpha: 1, ...E.bg });
    gsap.to(this.core.scale, { x: this.coreK, y: this.coreK, ...E.core });
    return new Promise((r) => gsap.delayedCall(E.hold, r));
  }

  /** the room's side: the light lets go, its glow sinks into the point (x, y); then it is gone */
  leave(x: number, y: number): void {
    const L = P.leave;
    gsap.to(this.bg, { alpha: 0, ...L.bg, delay: L.delay });
    gsap.to(this.far, { x, y, ...L.core, delay: L.delay });
    gsap.to(this.core.scale, { x: this.coreK * P.core.from, y: this.coreK * P.core.from, ...L.core, delay: L.delay });
    gsap.to(this.core, { alpha: 0, ...L.coreFade, delay: L.delay + L.coreFade.delay });
    gsap.to(this, { restK: 0, ...L.rest, delay: L.delay });
    gsap.delayedCall(L.delay + L.core.duration + L.coreFade.delay, () => this.dispose());
  }

  dispose(): void {
    this.stop();
    gsap.killTweensOf([this, this.bg, this.far, this.core, this.core.scale]);
    this.destroy({ children: true, context: true });
  }
}
