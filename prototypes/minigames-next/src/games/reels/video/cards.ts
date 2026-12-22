// Show 3: a conjurer's trick. Every place of the field turns over into a card, the cards whirl up, fold into a deck, one flies out, turns in
// the air and opens with the video; the rest spread behind it like a peacock's tail, a sapphire half and a ruby one. A card of the tail falls
// every half a second: it is the clock. The finger leans the card to one half or the other.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, grey, inCubic, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { burst, middle, part, spr, whiteLight } from "../parts";
import type { Cell, Reel } from "../reel";
import type { Kit } from "./kit";
import { soft } from "./motion";
import { Plane } from "./plane";
import { type Choice, Show } from "./show";

const C = videoLook.cards, H = C.hero, A = C.fan, N = reelsLook.film.colors, HALF = A.n / 2;
const OPEN = H.at + H.s, END = OPEN + C.hold;

/** a card of the tail: its back or its face, and where it was when it was let go */
interface Leaf { box: Container; back: Sprite; face: Container; side: -1 | 1; fell: number }

export class Cards extends Show {
  protected readonly quick = videoLook.quick;
  private readonly world = new Container({ label: "cards" });
  private readonly pack = new Container({ label: "pack", sortableChildren: true });
  private readonly places: Plane[];
  private readonly home = Array.from({ length: C.n }, () => ({ x: 0, y: 0, k: 1, a: 0, r: 0 }));
  private readonly tail = new Container({ label: "tail" });
  private readonly leaves: Leaf[];
  private readonly pic = new Plane(part("rl_frag0"), H.w * H.open[0], H.h * H.open[1]);
  private readonly rim = new Plane(part("rl_cd_front"), H.w, H.h);
  private readonly back = new Plane(part("rl_cd_back"), H.w, H.h);
  /** the light that slides over the foil, the light of the side it leans to */
  private readonly sheen = middle(whiteLight());
  private readonly wash = middle(whiteLight());
  private lean = 0;
  /** where the card is, for the ways out */
  private readonly now = { x: 0, y: 0, ry: 0, rz: 0, k: 1 };
  constructor(kit: Kit) {
    super(kit, "cardsShow", H.w * H.open[0], H.h * H.open[1]);
    this.places = Array.from({ length: C.n }, () => new Plane(part("rl_cd_back"), C.w, C.h, { nx: 3, ny: 3 }));
    this.pack.addChild(...this.places);
    this.leaves = Array.from({ length: A.n }, (_, i) => {
      const side = i < HALF ? -1 : 1, box = new Container(), back = spr("rl_cd_back"), face = new Container(), pic = spr(side < 0 ? "rl_cd_keep" : "rl_cd_sell");
      for (const s of [back, pic]) s.scale.set(A.w / s.texture.orig.width);
      const icon = side < 0 ? spr("ic_video", 0, A.iconY, A.icon) : spr("nt_key", 0, A.iconY, A.icon);
      face.addChild(pic, icon);
      box.addChild(back, face);
      return { box, back, face, side, fell: -1 };
    });
    // the outer ones lie under the inner ones
    for (let i = 0; i < HALF; i++) this.tail.addChild(this.leaves[i].box, this.leaves[A.n - 1 - i].box);
    for (const s of [this.sheen, this.wash]) s.blendMode = "add";
    this.wash.scale.set(C.wash.k);
    this.world.addChild(this.tail, this.pack, this.wash, this.pic, this.rim, this.back, this.sheen);
    this.addChild(this.world);
    this.eventMode = "none";
  }
  protected open(_: readonly Cell[], reels: readonly Reel[]): void {
    const { kit } = this, { mid, fit } = kit;
    this.world.position.set(mid.x, mid.y);
    this.world.scale.set(fit);
    this.clip.stop();
    this.lean = 0;
    for (let i = 0; i < C.n; i++) {
      const c = reels[i % 4].row(Math.floor(i / 4)), o = this.home[i], next = reels[0].row(1).y - reels[0].row(0).y; // not-look: four reels
      o.x = (reels[i % 4].x - mid.x) / fit; // not-look: as above
      o.y = (c.y - mid.y) / fit;
      o.k = Math.min(1, (next / fit / C.h) * 0.96); // not-look: a gap between two cards
      o.a = Math.atan2(o.y, o.x);
      o.r = Math.hypot(o.x, o.y);
    }
    for (const l of this.leaves) {
      l.fell = -1;
      l.box.visible = false;
    }
    for (const s of [this.pic, this.rim, this.back, this.sheen, this.wash]) s.visible = false;
  }

  // ---- the pieces ----
  /** the field's cards at the time `t` of the way in */
  private storm(t: number): void {
    const F = C.flip, Q = C.whirl, D = C.fold;
    this.pack.visible = t < H.at + H.s;
    if (!this.pack.visible) return;
    for (let i = 0; i < C.n; i++) {
      const p = this.places[i], o = this.home[i], late = ((i % 4) + Math.floor(i / 4)) * F.lag, f = clamp01((t - F.at - late) / F.s); // not-look: four in a row
      p.visible = f > 0;
      if (!p.visible) continue;
      const w = clamp01((t - Q.at) / Q.s), e = w * w, d = clamp01((t - D.at) / D.s), g = inCubic(d), up = smooth(0, 0.5, w); // not-look: they rise in its first half
      const a = o.a + TAU * Q.turns * (e + d / 4) + (i / C.n) * TAU * up, r = lerp(lerp(o.r, Q.r, up), 0, g), y = lerp(lerp(o.y, (i / (C.n - 1) - 0.5) * Q.tall, up), H.y - i * D.dx, g); // not-look: strung out from top to foot
      const x = Math.cos(a) * r, z = Math.sin(a) * r * up * Q.squash;
      p.at(x, lerp(lerp(o.y, y, up), y, w) + Math.sin(a) * r * (1 - Q.squash) * up * Q.tilt, z);
      // edge-on it is not yet a card: it grows out of the symbol
      const roll = Q.tumble * Math.sin(w * TAU + i) * up * (1 - g), face = Math.atan2(x, z) * up * (1 - g); // not-look: each leans in its own time
      p.turn(roll * 0.5, (1 - outBack(f)) * (TAU / 4) + face + roll * 0.6, lerp(0, (i % 3 - 1) * D.jitter, g)).zoom(o.k * lerp(lerp(1, Q.big, up), H.from * (H.w / C.w), g)).lay(); // not-look: at most a quarter of the way up
      p.zIndex = z + i / C.n;
      p.tint = grey(lerp(C.dark, 1, clamp01(0.5 + (z / Q.r) * 0.5 + (1 - up)))); // not-look: from the far side to the near one
    }
  }
  /** the big card where `now` has it */
  private card(dim: number): void {
    const n = this.now, tint = grey(dim);
    for (const p of [this.pic, this.rim, this.back]) p.at(n.x, n.y, 0).turn(0, n.ry, n.rz).zoom(n.k).lay();
    this.back.turn(0, n.ry + TAU / 2, -n.rz).lay();
    const { front } = this.rim;
    this.pic.visible = this.rim.visible = front;
    this.back.visible = !front;
    this.clip.feed(this.pic);
    this.pic.tint = this.rim.tint = this.back.tint = tint;
    // the foil: a strip of light runs over it as it turns
    const S = C.sheen, u = Math.sin(n.ry);
    this.sheen.visible = this.sheen.alpha > 0;
    this.sheen.alpha = S.a * Math.min(1, Math.abs(u) * 3) * dim * (Math.abs(Math.cos(n.ry)) > 0.3 && n.k > 0.8 ? 1 : 0); // not-look: not on its edge, not when it is small
    this.sheen.position.set(n.x + u * H.w * n.k, n.y);
    this.sheen.scale.set(S.w * n.k, S.h * n.k);
    this.sheen.rotation = n.rz;
  }
  /** the tail: `open` 0 folded .. 1 spread; `side`/`near`: the half the finger leads to comes up */
  private spread(open: number, near: number, left: number): void {
    const step = reelsLook.film.think / A.n;
    for (let i = 0; i < A.n; i++) {
      const l = this.leaves[i], u = i / (A.n - 1) - 0.5, mine = near * l.side, order = i < HALF ? i : A.n - 1 - i; // not-look: from the outer ones in
      // an outer card on the left, then one on the right, and so on
      const falls = (order * 2 + (i < HALF ? 0 : 1) + 1) * step, gone = reelsLook.film.think - falls - left;
      const f = this.act === "hold" || this.act === "gone" ? Math.max(0, gone) : l.fell;
      if (l.fell < 0 && gone > 0 && this.act === "hold") haptic("tick");
      l.fell = this.act === "keep" && f > 0 ? f + this.dt : f;
      const M = C.fall, d = clamp01(f / M.s), a = u * 2 * A.a * open * (1 + A.near * Math.max(0, mine) - A.fold * Math.max(0, -mine)) + A.shake * Math.sin(this.clock * A.hz + i); // not-look: both halves
      const r = A.r * (1 + A.grow * Math.max(0, mine) * 0.4); // not-look: a part of its growth
      l.box.visible = open > 0 && d < 1;
      if (!l.box.visible) continue;
      l.box.position.set(Math.sin(a) * r + l.side * M.side * d, A.y - Math.cos(a) * r + M.down * d * d);
      l.box.rotation = a + l.side * M.turn * d;
      const flip = clamp01(open * 1.6 - 0.6 + 0.0001), c = Math.cos((1 - flip) * (TAU / 2)); // not-look: they turn over in the last part
      l.face.visible = c > 0;
      l.back.visible = c <= 0;
      l.box.scale.set(Math.max(0.05, Math.abs(c)) * (1 + A.grow * Math.max(0, mine)), 1 + A.grow * Math.max(0, mine)); // not-look: never quite on its edge
      l.box.alpha = 1 - 0.6 * Math.max(0, -mine); // not-look: the other half steps back
    }
  }

  // ---- the way in ----
  protected come(t: number): boolean {
    const { kit, now: n } = this, { mid, fit } = kit, s = t - OPEN, Q = C.title, u = clamp01((t - H.at) / H.s), e = outCubic(u);
    kit.dark(C.veil * smooth(C.flip.at + C.flip.s, C.whirl.at, t));
    this.storm(t);
    for (let i = 0; i < 7; i++) if (this.at(C.flip.at + i * C.flip.lag)) haptic("tick"); // not-look: the diagonals of the field
    if (this.at(C.fold.at + C.fold.s)) {
      kit.h.shake(H.thud, C.flip.s);
      haptic("land");
      burst(kit.h.sparks, mid.x, mid.y, C.deal.trail);
    }
    if (u > 0) {
      n.x = 0;
      n.y = H.y - H.jump * bell(u);
      n.k = lerp(H.from, 1, e);
      n.ry = -(1 - e) * H.turns * TAU - (1 - u) * (TAU / 2);
      n.rz = 0;
      this.card(1);
    }
    if (this.at(OPEN)) {
      this.clip.play();
      kit.bang(mid.x, mid.y, 1, N.ice);
      kit.dust(mid.x, mid.y, C.stars);
      burst(kit.h.sparks, mid.x, mid.y, C.sparks);
    }
    if (s > 0) {
      kit.light(outCubic(s) * lerp(1, 0.5, smooth(Q.out, C.hold, s)), N.blue); // not-look: half of it stays
      kit.say(s - Q.at, mid.y + Q.y * fit, clamp01((s - Q.out) / Q.outS));
      this.spread(outBack(clamp01((s - Q.out) / A.s), 1.2), 0, reelsLook.film.think); // not-look: a small overshoot
    }
    return t >= END + A.s;
  }

  // ---- the choice ----
  hold(c: Choice): void {
    const { kit, now: n } = this, { mid, fit } = kit, L = C.lean;
    this.lean = approach(this.lean, soft(c.dx * L.turn, L.most, L.soft), 28, this.dt); // not-look: follows the finger at once
    n.x = c.dx * L.x;
    n.y = H.y;
    n.k = 1;
    n.ry = -this.lean + L.sway * Math.sin(c.since * L.swayHz) * (1 - Math.abs(c.near));
    n.rz = c.dx * L.roll;
    this.card(1);
    this.spread(1, c.near, c.left);
    this.wash.visible = c.near !== 0;
    this.wash.tint = c.near < 0 ? N.keep : N.sell;
    this.wash.alpha = C.wash.a * Math.abs(c.near);
    this.wash.position.set(Math.sign(c.near) * H.w / 2 + n.x, n.y);
    kit.light(0.5, c.near < 0 ? N.keep : c.near > 0 ? N.sell : N.blue); // not-look: half of it stays
    kit.dialAt(mid.x + n.x * fit, mid.y + C.dial.y * fit, C.dial.k * fit, clamp01(c.since / C.dial.s), c.beat);
    for (let k = -1; k <= 1; k += 2) kit.signAt(k as -1 | 1, mid.x + k * C.signs.x, mid.y + C.signs.y * fit, clamp01(c.since / C.dial.s), Math.max(0, k * c.near), Math.max(0, -k * c.near));
  }

  // ---- the ways out ----
  private quiet(): void {
    this.kit.noSigns();
    this.kit.dial.visible = this.wash.visible = false;
  }
  /** the tail folds into the card's place */
  private gather(u: number): void {
    this.spread(1 - inCubic(u), 0, this.last.left);
    if (u >= 1) for (const l of this.leaves) l.box.visible = false;
  }
  protected keep(t: number): boolean {
    const { kit, now: n } = this, { mid, fit } = kit, G = C.deal, u = clamp01(t / G.gatherS), v = clamp01((t - G.gatherS - G.back) / G.s), e = outCubic(u), pull = bell(clamp01((t - G.gatherS) / (G.back + G.s / 2)));
    this.quiet();
    this.gather(u);
    // it turns its back, takes the whole deck behind it, and is dealt to the left
    n.x = lerp(this.last.dx * C.lean.x, 0, e) + kit.mid.x * 0.2 * pull + G.x * inCubic(v); // not-look: a share of the half of the stage
    n.y = H.y;
    n.k = lerp(1, G.deckK, e);
    n.ry = lerp(-this.lean, TAU / 2, e);
    n.rz = -G.spin * inCubic(v) + 0.12 * pull; // not-look: it cocks before the throw
    this.card(1);
    if (this.at(G.gatherS)) {
      kit.bang(mid.x, mid.y, G.power, N.keep);
      kit.dust(mid.x, mid.y, G.stars);
      haptic("win");
    }
    if (v > 0 && v < 1) burst(kit.h.sparks, mid.x + n.x * fit, mid.y + n.y * fit, G.trail);
    kit.light(0.5 * (1 - v), N.keep); // not-look: from half
    kit.dark(C.veil * (1 - smooth(G.gatherS + G.back, G.gatherS + G.back + G.s + G.stay, t)));
    return t > G.gatherS + G.back + G.s + G.stay;
  }
  protected sell(t: number): boolean {
    const { kit, now: n } = this, { mid, fit } = kit, M = C.melt, u = clamp01(t / M.s), e = u ** M.power, y = mid.y + H.y * fit, end = M.s + videoLook.key.hold + videoLook.key.flyS;
    this.quiet();
    // it spins on its toe, thinner and thinner, till only a key is left
    n.x = lerp(this.last.dx * C.lean.x, 0, outCubic(u));
    n.y = H.y;
    n.k = lerp(1, M.k, e);
    n.ry = -this.lean * (1 - u) - e * (M.turns + 0.25) * TAU; // not-look: it ends on its edge
    n.rz = 0;
    this.card(1);
    if (u >= 1) this.pic.visible = this.rim.visible = this.back.visible = this.sheen.visible = false;
    for (let i = 0; i < A.n; i++) {
      const l = this.leaves[i], q = inCubic(u);
      if (l.fell > 0) {
        l.box.y += C.fall.down * this.dt * 2; // not-look: it falls out of sight quicker
        l.box.visible = u < 1;
        continue;
      }
      l.box.visible = u < 1;
      l.box.alpha = 1 - q;
      l.box.x += l.side * M.scatter * u * this.dt;
    }
    if (this.at(M.s)) {
      kit.bang(mid.x, y, 1, N.gold);
      kit.dust(mid.x, y, C.deal.stars * 2); // not-look: twice as many
    }
    if (t > M.s) kit.keyFly(t - M.s, mid.x, y);
    else kit.light(lerp(0.5, 1, u), N.sell, mid.x, y); // not-look: from half
    if (this.at(end)) kit.keyIn();
    kit.dark(C.veil * (1 - smooth(M.s + videoLook.key.hold, end + M.stay, t)));
    return t > end + M.stay;
  }
  protected vanish(t: number): boolean {
    const { kit, now: n } = this, { mid, fit } = kit, L = C.lost, b = clamp01(t / L.backS), u = clamp01((t - L.backS) / L.s), e = inCubic(u), pop = L.backS + L.s;
    this.quiet();
    this.spread(1, 0, -t);
    // it turns its back to the player, then whirls into nothing
    n.x = lerp(this.last.dx * C.lean.x, 0, b);
    n.y = H.y;
    n.k = lerp(1, L.k, e);
    n.ry = -this.lean * (1 - b) + outCubic(b) * (TAU / 2) + e * L.turns * TAU;
    n.rz = e * 2; // not-look: it falls over as it goes
    this.card(lerp(1, 0.7, b)); // not-look: a little darker
    if (u >= 1) this.pic.visible = this.rim.visible = this.back.visible = this.sheen.visible = false;
    kit.light(0.5 * (1 - b), N.blue); // not-look: from half
    if (this.at(L.backS)) haptic("press");
    if (this.at(pop)) {
      kit.bang(mid.x, mid.y + H.y * fit, L.power, N.ice);
      kit.smoke(mid.x, mid.y + H.y * fit, L.smoke);
      kit.dust(mid.x, mid.y, C.deal.stars);
    }
    kit.dark(C.veil * (1 - smooth(pop + L.stay / 3, pop + L.stay, t))); // not-look: a third of the wait
    return t > pop + L.stay;
  }
}
