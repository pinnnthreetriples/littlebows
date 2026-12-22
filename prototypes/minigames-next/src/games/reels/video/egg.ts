// Show 4: a jewelled egg. It falls onto the field, rocks, light beats in its seam three times, its doors fly open and the video is inside. The
// finger rocks the egg: led left the light in it turns sapphire, led right ruby, and the door of that side opens wider. The gems round the
// video are the clock.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, grey, inCubic, lerp, mixTint, outBack, outCubic, ring, smooth, TAU } from "../../../fx/curves";
import { burst, middle, part, spr, whiteLight } from "../parts";
import type { Kit } from "./kit";
import { soft } from "./motion";
import { Plane } from "./plane";
import { type Choice, Show } from "./show";

const G = videoLook.egg, N = reelsLook.film.colors, D = G.drop, B = G.beat, LAND = D.at + D.s, BURST = G.burst.at, END = BURST + G.hold;
/** the egg's outline: its half-width at a height, a share; the narrow end is up */
const outline = (v: number): number => {
  const y = 2 * v - 1; // not-look: from -1 to 1
  return Math.sqrt(Math.max(0, 1 - y * y)) * (1 + 0.16 * y) / 1.013; // not-look: an egg, not an ellipse
};

interface Door { out: Plane; lining: Plane; side: -1 | 1 }

export class Egg extends Show {
  protected readonly quick = videoLook.quick;
  /** it rocks about its foot */
  private readonly world = new Container({ label: "eggWorld" });
  private readonly body = spr("rl_eg_body");
  private readonly crown = spr("rl_eg_crown");
  private readonly stand = spr("rl_eg_stand");
  private readonly cup = spr("rl_eg_cup");
  private readonly shade = spr("rl_shade");
  private readonly pic = new Plane(part("rl_frag0"), G.w * G.open.w, G.h * G.open.h, { nx: 6, ny: 12, outline }); // not-look: cells of its grid: the outline is smooth
  private readonly doors: [Door, Door];
  private readonly seam = middle(whiteLight());
  private readonly glow = middle(whiteLight());
  private readonly lamps: Sprite[];
  private lean = 0;
  private gape = [0, 0];
  constructor(kit: Kit) {
    super(kit, "eggShow", G.w * G.open.w, G.h * G.open.h);
    this.body.scale.set(G.w / this.body.texture.orig.width, G.h / this.body.texture.orig.height);
    this.crown.scale.set(G.crown.w / this.crown.texture.orig.width);
    this.stand.scale.set(G.stand.w / this.stand.texture.orig.width);
    this.pic.y3 = G.open.y * G.h;
    const door = (side: -1 | 1): Door => {
      const shape = { px: side < 0 ? 0 : 1, nx: 4, ny: 6 }, out = new Plane(part(side < 0 ? "rl_eg_left" : "rl_eg_right"), G.w / 2, G.h, shape), lining = new Plane(part(side < 0 ? "rl_eg_inl" : "rl_eg_inr"), G.w / 2, G.h, shape); // not-look: cells of its grid
      return { out, lining, side };
    };
    this.doors = [door(-1), door(1)];
    this.lamps = Array.from({ length: G.lamps.n }, (_, i) => {
      const [x, y] = G.lamps.at[i], s = middle(whiteLight(), x * G.w, y * G.h, G.lamps.k);
      s.blendMode = "add";
      return s;
    });
    for (const s of [this.seam, this.glow]) s.blendMode = "add";
    // the egg stands in the cup: its back behind the egg, its front before it
    const top = G.h / 2 - G.stand.sink, k = this.stand.scale.y;
    this.cup.scale.set(k);
    this.stand.anchor.y = this.cup.anchor.y = 0;
    this.stand.y = this.cup.y = top;
    this.shade.y = top + this.stand.texture.orig.height * k;
    this.crown.y = G.h * G.crown.y;
    // all the light lies over all the things: one blend, one draw call
    this.world.addChild(this.shade, this.cup, this.crown, this.pic, this.body, this.doors[0].lining, this.doors[1].lining, this.doors[0].out, this.doors[1].out, this.stand, this.glow, ...this.lamps, this.seam);
    this.addChild(this.world);
    this.eventMode = "none";
  }
  protected open(): void {
    this.clip.stop();
    this.lean = 0;
    this.gape[0] = this.gape[1] = 0;
    this.world.visible = false;
    this.world.alpha = 1;
    this.dim(0);
    this.glow.alpha = this.seam.alpha = 0;
    this.light(0, false);
  }

  // ---- the egg ----
  /** the egg's middle at (x, y) of the stage, leaning by `a` about its foot, `sx`×`sy` of its size */
  private put(x: number, y: number, a: number, sx: number, sy: number): void {
    const { mid, fit } = this.kit, foot = (G.h / 2) * fit;
    this.world.visible = true;
    this.world.rotation = a;
    this.world.scale.set(fit * sx, fit * sy);
    this.world.position.set(mid.x + x + Math.sin(a) * foot, mid.y + G.y * fit + y + foot - Math.cos(a) * foot * sy);
  }
  /** how wide each door stands open, rad */
  private gapes(l: number, r: number): void {
    this.gape[0] = l;
    this.gape[1] = r;
    for (const d of this.doors) {
      const a = d.side < 0 ? l : r;
      d.out.at((d.side * G.w) / 2, 0).turn(0, d.side * a, 0).lay();
      d.lining.at((d.side * G.w) / 2, 0).turn(0, d.side * a, 0).lay();
      const shut = Math.cos(a) > 0;
      d.out.visible = shut;
      d.lining.visible = !shut;
      d.out.tint = grey(lerp(0.45, 1, Math.max(0, Math.cos(a)))); // not-look: it turns from the light
      d.lining.tint = grey(lerp(0.5, 1, Math.max(0, -Math.cos(a)))); // not-look: as above
    }
    const seen = l > 0 || r > 0;
    this.pic.visible = seen;
    if (!seen) return;
    this.clip.feed(this.pic);
    this.pic.lay();
  }
  private light(left: number, hot: boolean): void {
    for (let i = 0; i < G.lamps.n; i++) {
      const s = this.lamps[G.lamps.n - 1 - i];
      s.alpha = clamp01(left - i);
      s.tint = hot ? G.lamps.hot : G.lamps.tint;
    }
  }
  private dim(k: number): void {
    const c = mixTint(N.white, G.lost.dim, k);
    this.body.tint = this.crown.tint = this.stand.tint = this.cup.tint = this.pic.tint = c;
    if (k > 0) for (const d of this.doors) d.out.tint = c;
  }

  // ---- the way in ----
  protected come(t: number): boolean {
    const { kit } = this, { mid, fit } = kit, s = t - LAND, b = t - BURST, Q = G.title, cy = mid.y + G.y * fit;
    kit.dark(G.veil * smooth(0, LAND, t));
    const fall = clamp01((t - D.at) / D.s), sq = s > 0 ? ring(s, D.freq, D.damp) * D.squash : -D.squash * inCubic(fall) * 0.6; // not-look: a little drawn out as it falls
    let gape = 0, seam = 0, shake = 0;
    for (const at of G.beats) {
      const u = clamp01((t - at) / B.s);
      gape = Math.max(gape, B.gap * bell(u));
      seam = Math.max(seam, bell(u) * (1 + B.grow * G.beats.indexOf(at)));
      if (u > 0 && u < 1) shake = Math.sin(t * B.shiverHz) * B.shiver * fit;
      if (!this.at(at)) continue;
      haptic("press");
      for (let k = -1; k <= 1; k++) burst(kit.h.sparks, mid.x, cy + (k * G.h * fit) / 3, B.sparks); // not-look: three places of the seam
    }
    const wide = b > 0 ? G.burst.wide * outBack(clamp01(b / G.burst.s), G.burst.over) : gape, rock = s > 0 && b < 0 ? D.rock * Math.sin(s * D.rockHz) * Math.exp(-s * D.rockDamp) : 0;
    this.put(shake, -D.from * fit * (1 - fall * fall), rock, (1 + sq) * (b > 0 ? 1 + 0.06 * ring(b, D.freq, D.damp) : 1), 1 - sq); // not-look: the burst swells it a little
    this.world.visible = t > D.at;
    this.gapes(wide, wide);
    this.seam.alpha = b > 0 ? Math.max(0, 1 - b * 5) : clamp01(seam); // not-look: gone in a fifth of a second
    this.seam.tint = N.ice;
    this.seam.scale.set(B.seam[0] * (1 + seam), B.seam[1]);
    this.glow.visible = false;
    if (this.at(LAND)) {
      kit.h.shake(D.shake, D.s);
      kit.smoke(mid.x, cy + (G.h / 2) * fit, D.dust, 0.7); // not-look: low dust
      burst(kit.h.sparks, mid.x, cy + (G.h / 2) * fit, G.sparks, G.w * fit);
      haptic("big");
    }
    if (this.at(BURST)) {
      this.clip.play();
      kit.bang(mid.x, cy, 1, N.ice);
      kit.dust(mid.x, cy, G.stars);
      burst(kit.h.sparks, mid.x, cy, G.sparks);
    }
    if (b > 0) {
      kit.light(outCubic(b * 2) * lerp(1, 0.6, smooth(Q.out, G.hold, b)), N.blue, mid.x, cy); // not-look: a part of it stays
      kit.say(b - Q.at, Math.max(kit.top + 130 * fit, cy + Q.y * fit), clamp01((b - Q.out) / Q.outS)); // not-look: under the arch on a short phone
      this.light(G.lamps.n * outCubic(b / G.hold), false);
    } else kit.light(clamp01(seam) * 0.5, N.blue, mid.x, cy); // not-look: half
    return t >= END;
  }

  // ---- the choice ----
  hold(c: Choice): void {
    const { kit } = this, { mid, fit } = kit, R = G.rock, cy = mid.y + G.y * fit, wide = G.burst.wide;
    this.lean = approach(this.lean, soft(c.dx * R.turn, R.most, 0.5) + R.sway * Math.sin(c.since * R.swayHz) * (1 - Math.abs(c.near)), 24, this.dt); // not-look: follows the finger at once
    const l = Math.max(0, -c.near), r = Math.max(0, c.near), k = 1 + G.breath * Math.sin(c.since * 4); // not-look: a slow breath
    this.put(0, 0, this.lean, k, k);
    this.gapes(wide + R.door * l - R.doorIn * r, wide + R.door * r - R.doorIn * l);
    this.light((c.left / reelsLook.film.think) * G.lamps.n, c.left <= videoLook.dial.hotAt);
    this.glow.visible = c.near !== 0;
    this.glow.tint = c.near < 0 ? N.keep : N.sell;
    this.glow.alpha = R.wash * Math.abs(c.near);
    this.glow.scale.set(R.washK, R.washK * 1.4); // not-look: as tall as the opening
    kit.light(0.6, c.near < 0 ? N.keep : c.near > 0 ? N.sell : N.blue, mid.x, cy); // not-look: a part of it stays
    kit.dialAt(mid.x, cy + G.dial.y * G.h * fit, G.dial.k * fit, clamp01(c.since / G.dial.s), c.beat);
    const co = Math.cos(this.lean), si = Math.sin(this.lean);
    for (let s = -1; s <= 1; s += 2) {
      const x = s * G.signs.x * G.w * fit, y = G.signs.y * G.h * fit;
      kit.signAt(s as -1 | 1, mid.x + x * co - y * si, cy + x * si + y * co, clamp01(c.since / G.dial.s), Math.max(0, s * c.near), Math.max(0, -s * c.near));
    }
  }

  // ---- the ways out ----
  /** both doors slam */
  private shut(t: number, color: number): number {
    const { kit } = this, { mid, fit } = kit, u = clamp01(t / G.shut.s), e = inCubic(u), cy = mid.y + G.y * fit;
    kit.noSigns();
    kit.dial.visible = false;
    this.glow.visible = u < 1;
    this.gapes(u < 1 ? lerp(this.gape[0], 0, 1 - (1 - e) ** (this.dt * 60)) : 0, u < 1 ? lerp(this.gape[1], 0, 1 - (1 - e) ** (this.dt * 60)) : 0); // not-look: the same at any frame rate
    this.light(0, false);
    if (this.at(G.shut.s)) {
      kit.bang(mid.x, cy, G.shut.power, color);
      haptic("land");
    }
    return u;
  }
  protected keep(t: number): boolean {
    const { kit } = this, { mid, fit } = kit, K = G.keep, at = G.shut.s + K.hold, go = clamp01((t - at) / K.s), q = go * go, down = bell(clamp01((t - at + K.hold / 2) / (K.hold / 2 + K.s / 4))); // not-look: it crouches before the leap
    const u = this.shut(t, N.keep), sq = K.crouch * down * (go < 0.3 ? 1 : 0.3); // not-look: as above
    this.put(K.x * q, -K.up * fit * Math.sin((go * TAU) / 4), lerp(this.lean, 0, u) + K.turn * q, 1 + sq, 1 - sq);
    if (this.at(at)) {
      kit.dust(mid.x, mid.y + (G.h / 2) * fit, K.stars);
      haptic("win");
    }
    if (go > 0 && go < 1) burst(kit.h.sparks, this.world.x, this.world.y, K.trail);
    kit.light(0.6 * (1 - go), N.keep, mid.x, mid.y + G.y * fit); // not-look: a part of it stays
    kit.dark(G.veil * (1 - smooth(at, at + K.s + K.stay, t)));
    return t > at + K.s + K.stay;
  }
  protected sell(t: number): boolean {
    const { kit } = this, { mid, fit } = kit, S = G.sell, born = G.shut.s + S.windS, end = born + videoLook.key.hold + videoLook.key.flyS, cy = mid.y + G.y * fit, w = clamp01((t - G.shut.s) / S.windS), off = inCubic((t - born - S.sinkAt) / S.sinkS);
    const u = this.shut(t, N.sell);
    // it winds itself up: shivers harder and harder, gold light beats out of the seam, and a key leaps out
    const shiver = w > 0 && w < 1 ? Math.sin(t * B.shiverHz) * S.shake * w * fit : 0;
    this.put(shiver, S.sink * fit * off, lerp(this.lean, 0, u) + (shiver / (S.shake + 1)) * 0.02, 1, 1); // not-look: it rocks with it
    this.world.visible = off < 1;
    this.seam.alpha = t > born ? Math.max(0, 1 - (t - born) * 3) : w * (0.6 + 0.4 * Math.sin(w * w * S.turns * TAU)); // not-look: it beats quicker and quicker
    this.seam.tint = N.gold;
    this.seam.scale.set(B.seam[0] * (1 + 2 * w), B.seam[1]); // not-look: three times as wide at the end
    if (t < born) kit.light(lerp(0.6, 1, w), t < G.shut.s ? N.sell : N.gold, mid.x, cy); // not-look: from a part of it
    if (this.at(born)) {
      kit.bang(mid.x, cy, 1, N.gold);
      kit.dust(mid.x, cy, G.stars / 2); // not-look: half as many
    }
    if (t > born) kit.keyFly(t - born, mid.x, cy);
    if (this.at(end)) kit.keyIn();
    kit.dark(G.veil * (1 - smooth(end - S.sinkS, end + S.sinkS, t)));
    return t > end + S.sinkS;
  }
  protected vanish(t: number): boolean {
    const { kit } = this, { mid, fit } = kit, L = G.lost, u = this.shut(t, N.ice), w = clamp01((t - G.shut.s) / L.s), pop = G.shut.s + L.s, cy = mid.y + G.y * fit, k = lerp(1, L.k, inCubic(w));
    this.dim(outCubic(w));
    this.put(Math.sin(t * B.shiverHz) * L.shake * w * fit, 0, lerp(this.lean, 0, u), k, k);
    this.world.visible = w < 1;
    this.seam.alpha = w * 0.6; // not-look: a faint line
    this.seam.tint = N.ice;
    this.seam.scale.set(B.seam[0] * (1 - w / 2), B.seam[1]);
    kit.light(0.6 * (1 - u), N.blue, mid.x, cy); // not-look: from a part of it
    if (this.at(pop)) {
      kit.bang(mid.x, cy, L.power, N.ice);
      kit.smoke(mid.x, cy, L.smoke);
      kit.dust(mid.x, cy, G.keep.stars);
    }
    kit.dark(G.veil * (1 - smooth(pop + L.stay / 3, pop + L.stay, t))); // not-look: a third of the wait
    return t > pop + L.stay;
  }
}
