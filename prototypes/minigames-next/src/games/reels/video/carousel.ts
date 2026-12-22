// Show 2: a carousel. Its canopy comes down from the arch, its platform up from the console, frames of the video and the reels' horses whirl
// round the pole; it slows down, the frame with the video steps out to the front. The finger turns the big frames: led left the sapphire one
// comes, led right the ruby one. The canopy's lamps are the clock.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, grey, inCubic, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { burst, middle, part, spr, whiteLight } from "../parts";
import type { Kit } from "./kit";
import { drive, soft } from "./motion";
import { Clip, Plane } from "./plane";
import { type Choice, Show } from "./show";

const C = videoLook.carousel, N = reelsLook.film.colors;
const STEP = TAU / C.n, STAND = C.run.at + C.run.s, OUT = STAND + C.out.wait, BANG = OUT + C.out.s, END = BANG + C.hero;

/** a frame of the carousel: the picture, the gold round it */
interface Pane { pic: Plane; rim: Plane }
type Fill = "video" | "keep" | "sell" | "shot";

export class Carousel extends Show {
  protected readonly quick = videoLook.quick;
  private readonly world = new Container({ label: "carousel" });
  private readonly ring = new Container({ label: "ring", sortableChildren: true });
  private readonly panes: Pane[];
  private readonly horses: Plane[];
  private readonly pole = new Container({ label: "pole" });
  private readonly drums = Array.from({ length: C.pole.n }, () => spr("rl_cr_pole"));
  private readonly roof = new Container({ label: "roof" });
  private readonly canopy = spr("rl_cr_roof");
  private readonly base = spr("rl_cr_base");
  private readonly lamps: Sprite[];
  /** the big frames: the one in front, the one that comes */
  private readonly big: [Pane, Pane];
  private readonly icon = new Plane(part("ic_video"), 1, 1, { nx: 2, ny: 2 });
  private readonly glow = middle(whiteLight());
  private readonly shots: Clip;
  /** half of the field's height in the world's units */
  private half = 1;
  private spin = 0;
  /** the ring of the big frames: 0 the video is in front, 1 the next on the right */
  private arc = 0;
  private flown = false;
  constructor(kit: Kit) {
    super(kit, "carouselShow", 1, 1);
    this.shots = new Clip(1, 1);
    const pane = (w: number): Pane => {
      const { orig } = part("rl_cr_panel"), h = (w * orig.height) / orig.width, side = w * C.big.open;
      return { pic: new Plane(part("rl_frag0"), side, side, { py: 0.5 - (C.big.down * h) / side }), rim: new Plane(part("rl_cr_panel"), w, h) }; // not-look: the opening's middle is a little lower than the frame's
    };
    this.panes = Array.from({ length: C.n }, () => pane(C.panel));
    this.horses = this.panes.map(() => {
      const t = part("rl_s_horse");
      return new Plane(t, (C.horse * t.orig.width) / t.orig.height, C.horse, { nx: 3, ny: 2 });
    });
    for (const p of this.panes) this.ring.addChild(p.pic, p.rim);
    this.pole.addChild(...this.drums);
    this.ring.addChild(this.pole, ...this.horses);
    this.lamps = Array.from({ length: C.lamps.n }, (_, i) => {
      const s = middle(whiteLight(), 0, 0, C.lamps.k);
      s.position.set(C.lamps.xs[i] * C.roof.w, C.lamps.y * this.tallOf());
      s.blendMode = "add";
      return s;
    });
    this.canopy.scale.set(C.roof.w / this.canopy.texture.orig.width);
    this.roof.addChild(this.canopy, ...this.lamps);
    this.base.scale.set(C.base.w / this.base.texture.orig.width);
    this.big = [pane(C.big.w), pane(C.big.w)];
    this.glow.blendMode = "add";
    this.world.addChild(this.base, this.ring, this.glow, this.roof, this.big[1].pic, this.big[1].rim, this.big[0].pic, this.big[0].rim, this.icon);
    this.addChild(this.world);
    this.eventMode = "none";
  }
  /** the canopy's height, units */
  private tallOf(): number {
    const { orig } = this.canopy.texture;
    return (C.roof.w * orig.height) / orig.width;
  }
  protected open(): void {
    const { kit } = this;
    this.world.position.set(kit.mid.x, kit.mid.y);
    this.world.scale.set(kit.fit);
    this.half = (kit.floor - kit.top) / 2 / kit.fit;
    this.clip.stop();
    this.spin = this.arc = 0;
    this.flown = false;
    // the pole is as many drums one over another as the field is tall
    const { orig } = this.drums[0].texture, k = C.pole.w / orig.width;
    this.drums.forEach((d, i) => {
      d.scale.set(k);
      d.y = (i - (C.pole.n - 1) / 2) * orig.height * k * C.pole.step;
    });
    for (const p of [...this.big]) p.pic.visible = p.rim.visible = false;
    this.icon.visible = this.glow.visible = false;
  }

  // ---- the carousel ----
  /** the canopy and the platform where they are: 1 in their places, 0 out of the field */
  private house(roof: number, base: number): void {
    this.roof.y = -this.half + C.roof.sink - C.roof.from * (1 - roof);
    this.base.y = this.half - C.base.lift + C.base.from * (1 - base);
    this.pole.y = C.y - 2 * this.half * (1 - Math.min(roof, base));
    this.pole.visible = this.roof.visible = this.base.visible = roof > 0.01; // not-look: out of sight
  }
  /** the ring turned by `a`; `r`: its radius; `dim`: how lit; the video's frame may be away */
  private whirl(a: number, r: number, dim: number, without: boolean, k = 1): void {
    this.pole.zIndex = 0;
    for (const d of this.drums) d.tint = grey(dim * C.pole.dim);
    for (let i = 0; i < C.n; i++) {
      const p = this.panes[i], h = this.horses[i], b = a + i * STEP, z = r * Math.cos(b), x = r * Math.sin(b), hb = b + STEP / 2, hz = r * Math.cos(hb);
      const lit = grey(dim * lerp(C.dark, 1, (Math.cos(b) + 1) / 2)), gone = without && i === 0;
      p.pic.visible = p.rim.visible = !gone;
      if (!gone) {
        this.lay(p, x, C.y, z, b, k);
        p.pic.zIndex = z;
        p.rim.zIndex = z + 1;
        p.pic.tint = p.rim.tint = lit;
        if (i === 0) this.clip.feed(p.pic);
      }
      h.at(r * Math.sin(hb), C.y + C.bob * Math.sin(this.clock * C.bobHz + i * 2), hz).turn(0, hb, 0).zoom(k).lay(C.pitch);
      h.zIndex = hz;
      h.tint = grey(dim * lerp(C.dark, 1, (Math.cos(hb) + 1) / 2));
    }
  }
  private lay(p: Pane, x: number, y: number, z: number, ry: number, k: number): void {
    p.pic.at(x, y, z).turn(0, ry, 0).zoom(k).lay(C.pitch);
    p.rim.at(x, y, z).turn(0, ry, 0).zoom(k).lay(C.pitch);
  }
  private fill(p: Pane, f: Fill): void {
    p.rim.visible = f === "video";
    if (f === "video") return this.clip.feed(p.pic);
    const t = part(f === "keep" ? "rl_cr_keep" : "rl_cr_sell");
    if (p.pic.texture !== t) p.pic.texture = t;
    p.pic.w = p.rim.w;
    p.pic.h = p.rim.h;
    p.pic.py = 0.5; // not-look: its middle
    p.pic.crop(0, 0, 1, 1);
  }
  /** the lamps: `left` of twelve burn; `run`: they chase each other */
  private light(left: number, run: number, hot: boolean): void {
    for (let i = 0; i < C.lamps.n; i++) {
      const s = this.lamps[i], chase = 0.5 + 0.5 * Math.sin(this.clock * C.lamps.blink - i * 1.2); // not-look: a wave along the row
      s.alpha = clamp01(left - i) * lerp(1, chase, run);
      s.tint = hot ? C.lamps.hot : C.lamps.tint;
    }
  }

  // ---- the way in ----
  private turned(t: number): number {
    return C.run.turns * TAU * (drive((t - C.run.at) / C.run.s, C.run.up, C.run.down) - 1);
  }
  protected come(t: number): boolean {
    const { kit } = this, { mid } = kit, s = t - BANG, Q = C.title, roof = outBack(clamp01((t - C.roof.at) / C.roof.s), 1), base = outBack(clamp01((t - C.base.at) / C.base.s), 1);
    kit.dark(C.veil * smooth(0, C.roof.s, t));
    if (this.first) this.dress();
    this.house(roof, base);
    if (this.at(C.roof.at + C.roof.s / 2)) {
      kit.h.shake(C.thud.y, C.thud.s);
      haptic("land");
    }
    const went = outCubic((t - C.in.at) / C.in.s), a = this.turned(t), out = clamp01((t - OUT) / C.out.s), e = outBack(out, 1.2); // not-look: a small overshoot
    // each frame that goes by in front clicks
    if (Math.floor(a / STEP) !== Math.floor(this.spin / STEP) && t > C.in.at) haptic("tick");
    this.spin = a;
    this.whirl(a, lerp(C.in.from, C.r, went), lerp(1, C.idle, out), out > 0);
    this.ring.visible = t > C.in.at;
    this.light(C.lamps.n * outCubic(t / C.roof.s), 1 - clamp01(s), false);
    const p = this.big[0], k = C.panel / C.big.w;
    p.pic.visible = out > 0;
    p.rim.visible = out > 0;
    if (out > 0) {
      // it dips back, then comes out of the ring to the front
      this.fill(p, "video");
      p.pic.tint = p.rim.tint = N.white;
      this.lay(p, 0, lerp(C.y, C.big.y, out), C.r * (1 - out) - C.r * C.out.dip * bell(out * 2), 0, lerp(k, 1, e)); // not-look: the dip is the first half
    }
    if (this.at(STAND)) haptic("press");
    if (this.at(BANG)) {
      this.clip.play();
      kit.bang(mid.x, mid.y + C.big.y * kit.fit, 1, N.ice);
      kit.dust(mid.x, mid.y, C.stars);
      burst(kit.h.sparks, mid.x, mid.y, C.sparks);
    }
    if (s > 0) {
      kit.light(outCubic(s) * lerp(1, 0.5, smooth(Q.out, C.hero, s)), N.blue); // not-look: half of it stays
      kit.say(s - Q.at, mid.y + Math.max(Q.y, 200 - this.half) * kit.fit, clamp01((s - Q.out) / Q.outS)); // not-look: under the canopy on a short phone
    }
    return t >= END;
  }
  private get first(): boolean {
    return this.at(0);
  }
  private dress(): void {
    for (let i = 1; i < C.n; i++) {
      this.shots.pick(i);
      this.shots.feed(this.panes[i].pic);
    }
  }

  // ---- the choice ----
  /** the big frames on their own ring: `arc` 0 the video in front, 1 the next one (`side` -1: led left, it comes from the right) */
  private front(turn: number, side: -1 | 1, dim: number): void {
    const A = C.arc, v = this.big[0], o = this.big[1], a = -turn, b = a - side * A.sep;
    this.fill(v, "video");
    v.rim.visible = true;
    this.fill(o, side < 0 ? "keep" : "sell");
    const put = (p: Pane, at: number): void => {
      this.lay(p, A.r * Math.sin(at), C.big.y, A.r * (Math.cos(at) - 1), at, 1);
      p.pic.tint = p.rim.tint = grey(dim * lerp(1, A.dim, clamp01(Math.abs(at) / A.sep)));
      p.pic.visible = Math.abs(at) < A.sep * 1.5; // not-look: behind the edge
      if (p === v) p.rim.visible = p.pic.visible;
    };
    put(v, a);
    put(o, b);
    const pic = part(side < 0 ? "ic_video" : "nt_key"), I = this.icon;
    I.visible = o.pic.visible && !this.flown && !(side > 0 && this.kit.key.visible);
    if (!I.visible) return;
    if (I.texture !== pic) I.texture = pic;
    I.w = pic.orig.width;
    I.h = pic.orig.height;
    I.at(A.r * Math.sin(b), C.big.y + C.big.down * o.rim.h, A.r * (Math.cos(b) - 1)).turn(0, b, 0).zoom(C.icon).lay(C.pitch);
    I.tint = o.pic.tint;
  }
  hold(c: Choice): void {
    const { kit } = this, { mid } = kit, A = C.arc;
    this.arc = approach(this.arc, soft(-c.dx * A.turn, A.sep * A.soft, A.soft) + A.sway * Math.sin(c.since * A.swayHz) * (1 - Math.abs(c.near)), 26, this.dt); // not-look: follows the finger at once
    this.spin += this.dt * C.idle;
    this.whirl(this.spin, C.r, C.idle, true);
    this.front(this.arc, this.arc >= 0 ? -1 : 1, 1);
    this.light((c.left / reelsLook.film.think) * C.lamps.n, 0, c.left <= videoLook.dial.hotAt);
    kit.light(0.5, c.near < 0 ? N.keep : c.near > 0 ? N.sell : N.blue); // not-look: half of it stays
    kit.dialAt(mid.x, mid.y + (this.roof.y + C.dial.y * this.tallOf()) * kit.fit, C.dial.k * kit.fit, clamp01(c.since * 3), c.beat); // not-look: up in a third of a second
    for (let k = -1; k <= 1; k += 2) kit.signAt(k as -1 | 1, mid.x + k * C.signs.x, mid.y + C.signs.y * 2 * this.half * kit.fit, clamp01(c.since * 3), Math.max(0, k * c.near), Math.max(0, -k * c.near)); // not-look: as above
  }

  // ---- the ways out ----
  private swing(t: number, side: -1 | 1): void {
    const G = C.go, u = clamp01(t / G.s);
    this.arc = lerp(this.arc, -side * C.arc.sep, 1 - (1 - inCubic(u)) ** (this.dt * 60)); // not-look: the same at any frame rate
    if (u >= 1) this.arc = -side * C.arc.sep;
  }
  /** the carousel whirls off: the canopy up, the platform down */
  private away(t: number): number {
    const u = clamp01(t / C.go.awayS), e = inCubic(u);
    this.spin += this.dt * (C.idle + C.go.spin * u);
    this.house(1 - e, 1 - e);
    this.whirl(this.spin, lerp(C.r, C.in.from, e), C.idle, true);
    this.ring.visible = u < 1;
    this.kit.dark(C.veil * (1 - e));
    this.light(C.lamps.n, 1, false);
    return u;
  }
  protected keep(t: number): boolean {
    const { kit } = this, { mid } = kit, G = C.go, Y = C.fly, at = G.s + G.hold, go = clamp01((t - at) / Y.s), q = inCubic(go), y = mid.y + C.big.y * kit.fit;
    this.swing(t, -1);
    kit.noSigns();
    kit.dial.visible = false;
    if (this.at(G.s)) {
      kit.bang(mid.x, y, G.power, N.keep);
      kit.dust(mid.x, y, G.stars);
      haptic("win");
    }
    const u = this.away(t - at);
    this.front(this.arc, -1, 1);
    this.big[0].pic.visible = this.big[0].rim.visible = t < G.s;
    kit.light(lerp(0.5, 1, smooth(0, G.s, t)) * (1 - go), N.keep, mid.x, y); // not-look: from half
    if (go > 0) {
      const p = this.big[1], x = lerp(0, Y.x, q) + Y.pull * C.big.w * bell(go), up = C.big.y - Y.up * q, k = lerp(1, 0.4, q), a = -Y.turns * TAU * q; // not-look: it goes off smaller
      p.pic.at(x, up, Y.z * q).turn(0, a, 0).zoom(k).lay(C.pitch);
      this.icon.at(x, up, Y.z * q).turn(0, a, 0).zoom(C.icon * k).lay(C.pitch);
      this.icon.visible = this.icon.front;
      p.pic.visible = go < 1;
      if (go < 1) burst(kit.h.sparks, mid.x + x * kit.fit, mid.y + up * kit.fit, Y.trail);
    }
    return u >= 1 && go >= 1 && t > at + Y.s + G.stay;
  }
  protected sell(t: number): boolean {
    const { kit } = this, { mid } = kit, G = C.go, born = G.s + C.keyAt, off = born + videoLook.key.hold, end = off + videoLook.key.flyS, y = mid.y + C.big.y * kit.fit;
    this.swing(t, 1);
    kit.noSigns();
    kit.dial.visible = false;
    if (this.at(G.s)) kit.bang(mid.x, y, G.power, N.sell);
    if (this.at(born)) {
      kit.bang(mid.x, y, G.power, N.gold);
      kit.dust(mid.x, y, G.stars);
    }
    if (t > born) kit.keyFly(t - born, mid.x, y);
    else kit.light(0.5, N.sell, mid.x, y); // not-look: half of it
    if (this.at(end)) kit.keyIn();
    const u = this.away(t - off);
    this.front(this.arc, 1, 1);
    this.big[0].pic.visible = this.big[0].rim.visible = t < G.s;
    if (t > off) {
      const e = inCubic(u);
      this.big[1].pic.at(0, C.big.y, C.fly.z * e).turn(0, 0, 0).zoom(1 - e).lay(C.pitch);
      this.big[1].pic.visible = u < 1;
    }
    return u >= 1 && t > end + 0.3; // not-look: the key's sparks are seen
  }
  protected vanish(t: number): boolean {
    const { kit } = this, { mid } = kit, L = C.lost, u = clamp01(t / L.backS), v = clamp01((t - L.backS) / L.spinS), pop = L.backS + L.spinS, off = clamp01((t - pop) / C.go.awayS), p = this.big[0], e = inCubic(v);
    kit.noSigns();
    kit.dial.visible = false;
    this.light(0, 0, true);
    // the frame goes back into the ring, everything whirls faster and faster and shuts round the pole
    this.spin = u < 1 ? lerp(this.spin, Math.round(this.spin / TAU) * TAU, 1 - (1 - u) ** (this.dt * 60)) : this.spin + this.dt * L.spin * v; // not-look: the same at any frame rate
    this.big[1].pic.visible = this.icon.visible = false;
    p.pic.visible = p.rim.visible = u < 1;
    if (u < 1) {
      this.arc = approach(this.arc, 0, 20, this.dt); // not-look: quickly home
      this.fill(p, "video");
      p.rim.visible = true;
      this.lay(p, 0, lerp(C.big.y, C.y, u), C.r * inCubic(u), -this.arc, lerp(1, C.panel / C.big.w, inCubic(u)));
    }
    this.whirl(this.spin, C.r * lerp(1, L.tight, e), lerp(C.idle, C.dark, v), u < 1, lerp(1, L.tight * 2, e)); // not-look: twice the ring's own shrinking
    this.ring.visible = t < pop;
    kit.light(0.5 * (1 - u), N.blue); // not-look: from half
    if (this.at(pop)) {
      kit.bang(mid.x, mid.y, L.power, N.ice);
      kit.smoke(mid.x, mid.y, L.smoke);
      kit.dust(mid.x, mid.y, C.go.stars);
    }
    const o = inCubic(off);
    this.house(1 - o, 1 - o);
    kit.dark(C.veil * (1 - o));
    return t > pop + Math.max(C.go.awayS, L.stay);
  }
}
