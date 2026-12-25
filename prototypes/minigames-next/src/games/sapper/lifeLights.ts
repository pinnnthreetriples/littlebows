// How the field lives: two spotlights wander over the hats, and the hat they find shows off. It lifts its brim and light and
// sparks come out from under it, it bows, something inside it rattles; the others dance on their podiums. Now and then the wand flies
// over the rows and every hat it passes hops. After «ИГРАТЬ» the room goes dark, the lamps strike one after the other and meet on the middle hat, and with
// its jump all the lights are on. A hat the player picks has both lamps on it, the rest of the room a little darker. Its numbers: design/parts/sapperLife.ts `lights`.
import { Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import type { Rect } from "../../core/layout";
import { fly, scaled } from "../../fx/particles";
import { approach, bell, clamp01, D2R, keyed, lerp, smooth, TAU } from "../../fx/curves";
import { glow, spotPool } from "../../fx/textures";
import { palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperLife } from "../../design/parts/sapperLife";
import { sapperArt } from "../../design/parts/sapperArt";
import { hop, Life, Swing, type Act, type Actor, type LifeStage } from "./life";
import { Body, glint, light, type Part, Rig } from "./parts";

const L = sapperLife.lights, S = L.spot, P = L.peek, W = L.wand, O = L.opening, FX = sapperLife.fx, STAGE = sapperLook.stage;
/** a spotlight that wanders, and one that rushes to the picked hat */
const roam = new Swing(...S.chase), rush = new Swing(...S.pick.chase);
/** the sparks out of a hat lifted on its left and on its right side */
const LEAK = [-1, 1].map((side) => {
  const up = -Math.PI / 2 + side * P.rays.deg * D2R;
  return { ...FX.peek, aMin: up - FX.peek.spread, aMax: up + FX.peek.spread };
});

/** The brim goes up on one side, light and sparks come from under it, and it slams shut. One for each spotlight: it has the light. */
class Peek implements Act {
  private glow = light(glow(), P.glow.w, P.glow.h);
  /** the spotlight's own beam, small, its narrow end under the brim */
  private rays = light(tex("sp_beam"), P.rays.w, P.rays.h, palette[P.rays.color]);
  private next = 0;
  constructor(private life: LightsLife) {
    this.rays.anchor.set(0.5, 0);
  }
  start(a: Actor, dir: number): void {
    a.hat.addChildAt(this.glow, a.hat.getChildIndex(a.hat.ride));
    a.hat.addChildAt(this.rays, a.hat.getChildIndex(a.hat.ride));
    this.glow.stand(dir * P.glow.x, P.glow.y);
    this.rays.stand(dir * P.rays.x, P.rays.y);
    this.next = P.sparks.from;
    a.begin(this, 0, dir);
  }
  run(a: Actor, t: number): boolean {
    const T = P.tremble, fall = (t - P.shut) / P.fall;
    let open = fall > 0 ? keyed(P.deg, P.shut) * (1 - fall * fall) : keyed(P.deg, t);
    if (t > T.from && fall <= 0) open += T.deg * Math.sin((TAU * t) / T.period);
    if (t < P.crouch) a.squash += P.squat * bell(t / P.crouch / 2);
    open = Math.max(0, open);
    // it turns over the edge that stays: the middle of the hat goes up with the brim
    a.deg -= a.dir * open;
    a.up += Math.sin(open * D2R) * P.foot + P.lift * clamp01(open / 10);
    const lit = keyed(P.light, t);
    this.glow.alpha = lit * P.glow.alpha;
    this.rays.alpha = lit * P.rays.alpha;
    this.rays.sy = lit;
    this.rays.deg = 180 + a.dir * P.rays.deg + P.rays.swing * Math.sin((TAU * t) / P.rays.period);
    while (t > this.next && this.next < P.shut) {
      this.next += P.sparks.every;
      this.life.leak(a);
    }
    if (fall < 1) return false;
    this.off();
    a.land(1);
    this.life.jolt(a);
    return true;
  }
  off(): void {
    this.glow.alpha = this.rays.alpha = 0;
  }
  dispose(): void {
    for (const p of [this.glow, this.rays]) if (!p.parent && !p.destroyed) p.destroy();
  }
}

/** Something inside wants out: it shakes harder and harder and jumps. */
const rattle: Act = {
  run(a, t) {
    const R = L.rattle;
    if (t >= R.time) {
      a.begin(hop, 0, a.dir, R.high);
      return false;
    }
    const u = t / R.time, w = Math.sin((TAU * t) / R.period);
    a.deg += R.deg * (R.low + u) * w;
    a.up += R.up * u * Math.abs(w);
    return false;
  },
};
/** A circus bow to both sides. */
const bow: Act = {
  run(a, t) {
    if (t >= L.bow.time) {
      a.land(0.5);
      return true;
    }
    a.deg += a.dir * keyed(L.bow.deg, t);
    a.up += keyed(L.bow.up, t);
    return false;
  },
};

/** One spotlight: where it aims, and what it is doing. */
class Spot {
  readonly beam = new Sprite(tex("sp_beam"));
  readonly halo = light(glow(), S.halo.size, S.halo.size, palette[S.halo.color]);
  readonly pool = light(spotPool(), S.pool.w, S.pool.h);
  readonly peek: Peek;
  x: number;
  y: number;
  private vx = 0;
  private vy = 0;
  /** how near a hat it is, 0 … 1: between two hats the light finds nothing to lie on */
  near = 0;
  /** it is on a hat the player has picked: quick, still and bright */
  keen = false;
  /** how far it has narrowed to that hat, 0 … 1 */
  private narrow = 0;
  /** where it is to aim */
  tx: number;
  ty: number;
  /** its light now */
  lit = 0;
  /** the hat it goes to or stands on */
  hat: Actor | null = null;
  shows = false;
  wait = 0;
  constructor(readonly i: number, life: LightsLife) {
    this.peek = new Peek(life);
    this.x = this.tx = S.lamps[i].x;
    this.y = this.ty = STAGE.h / 2;
    this.beam.anchor.set(0.5, 0);
    this.beam.blendMode = "add";
    this.beam.alpha = 0;
  }
  /** at once */
  aim(x: number, y: number): void {
    this.x = this.tx = x;
    this.y = this.ty = y;
    this.vx = this.vy = 0;
  }
  move(dt: number, t: number): void {
    const chase = this.keen ? rush : roam, K = S.pick;
    chase.tune(dt);
    const n = (this.narrow = approach(this.narrow, this.keen ? 1 : 0, this.keen ? K.up : S.up, dt));
    const dx = this.x - this.tx, dy = this.y - this.ty, vx = this.vx, vy = this.vy;
    this.x = this.tx + chase.place(dx, vx);
    this.vx = chase.pace(dx, vx);
    this.y = this.ty + chase.place(dy, vy);
    this.vy = chase.pace(dy, vy);
    const A = S.sway, sway = 1 - n, x = this.x + sway * A.x * Math.sin(TAU * (t / A.period + this.i / 2)), y = this.y + sway * A.y * Math.cos(TAU * (t / A.period + this.i / 4)), from = S.lamps[this.i];
    const far = Math.hypot(x - from.x, y - from.y), k = (far * S.len) / this.beam.texture.height;
    this.beam.position.set(from.x, from.y);
    this.beam.rotation = -Math.atan2(x - from.x, y - from.y);
    this.beam.scale.set(k * lerp(S.wide, K.wide, n), k);
    this.beam.alpha = lerp(S.alpha, K.alpha, n) * this.lit;
    this.halo.stand(x, y);
    this.halo.alpha = S.halo.alpha * this.lit * lerp(S.empty, 1, this.near) * lerp(1, K.halo, n);
    this.pool.stand(x, y - S.aimY + S.pool.y - S.pool.h / 2);
    this.pool.alpha = S.pool.alpha * this.lit * this.near;
    this.beam.visible = this.halo.visible = this.pool.visible = this.lit > 0;
  }
  /** how much of its light falls on a hat, 0 … 1 */
  on(a: Actor): number {
    return this.lit <= 0 ? 0 : Math.min(1, this.lit) * (1 - smooth(S.near, S.far, Math.hypot(this.x - a.hat.x, this.y - a.hat.y - S.aimY)));
  }
}

/** The wand on its flight over the rows. */
class Flight {
  readonly wand = new Body({ label: "lifeWand" });
  private glow = light(glow(), W.glow, W.glow);
  private star = glint("fx_glint", W.glow);
  /** when it passes each hat (a share of its way; over 1: never) */
  private meet: number[] = [];
  private t = -1;
  private drop = 0;
  x = 0;
  y = 0;
  constructor(private life: LightsLife) {
    const A = sapperArt.wand;
    // it is held by its star: the star flies along the way, the stick trails behind it
    this.wand.addChild(new Rig(A.layers, A.k, A.size[0] / 2, A.star), this.glow, this.star);
    this.wand.alpha = 0;
    this.wand.visible = false;
  }
  get up(): boolean {
    return this.t >= 0;
  }
  private put(u: number): void {
    this.x = STAGE.w / 2 - W.x * Math.cos(Math.PI * W.rows * u);
    this.y = lerp(W.top, W.bottom, u) + W.wave * Math.sin(TAU * W.waves * u);
  }
  start(actors: readonly Actor[]): void {
    this.t = this.drop = 0;
    this.wand.visible = true;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      let best: number = W.near;
      this.meet[i] = 2;
      if (!a.closed) continue;
      for (let u = 0; u <= 1; u += 0.01) { // not-look: the steps the way is searched in
        this.put(u);
        const d = Math.hypot(this.x - a.hat.x, this.y - a.hat.y - S.aimY);
        if (d < best) {
          best = d;
          this.meet[i] = u;
        }
      }
    }
    this.put(0);
  }
  stop(): void {
    if (this.t >= 0) this.t = Math.max(this.t, W.time - W.out);
  }
  move(dt: number, actors: readonly Actor[]): void {
    if (this.t < 0) return;
    this.t += dt;
    const u = this.t / W.time;
    if (u >= 1) {
      this.t = -1;
      this.wand.visible = false;
      return;
    }
    const x = this.x;
    this.put(u);
    this.wand.stand(this.x, this.y);
    this.wand.deg = Math.max(-W.most, Math.min(W.most, ((this.x - x) / dt) * W.lean)) + W.tail;
    this.wand.alpha = Math.min(1, this.t / W.in, (W.time - this.t) / W.out);
    const tw = 0.5 + 0.5 * Math.sin((TAU * this.t) / W.twinkle);
    this.glow.alpha = lerp(0.5, 1, tw);
    this.star.alpha = 1;
    this.star.k = lerp(0.5, 1, tw);
    this.star.deg += dt * 100;
    for (this.drop += dt; this.drop > W.trail; this.drop -= W.trail) this.life.dust(this.x, this.y);
    for (let i = 0; i < actors.length; i++) {
      if (this.meet[i] > u) continue;
      this.meet[i] = 2;
      if (actors[i].closed && !actors[i].act) actors[i].begin(hop, 0, this.x > x ? 1 : -1, W.high);
    }
  }
}

export class LightsLife extends Life {
  private veil = new Sprite(Texture.WHITE);
  private spots = [new Spot(0, this), new Spot(1, this)];
  private flight = new Flight(this);
  private motes: { s: Part; x: number; p: number; k: number }[] = [];
  private dark = 0;
  /** seconds of the opening, -1: it is over */
  private intro = -1;
  private struck = 0;
  private shown = 0;
  /** the light of the motes and the dance of all */
  private glowing = 0;
  private lately: Actor[] = [];
  /** the hat the player has picked, while it opens */
  private picked: Actor | null = null;

  constructor(stage: LifeStage) {
    super(stage);
    const M = L.motes;
    // over the room and under the hats (`cover`)
    this.veil.anchor.set(0.5);
    this.veil.tint = palette[L.veil.color];
    // the life may wait long for its first frame (under «КАК ИГРАТЬ»): until the room goes dark there is no veil
    this.veil.visible = false;
    this.back.addChildAt(this.veil, 0);
    for (const s of this.spots) this.back.addChild(s.halo, s.pool);
    for (let i = 0, n = Math.max(4, scaled(M.n)); i < n; i++) {
      const s = glint("fx_glint", lerp(M.size[0], M.size[1], Math.random()));
      s.tint = palette[M.color];
      this.motes.push({ s, x: ((i + Math.random()) / n) * STAGE.w, p: Math.random(), k: 0.5 + Math.random() });
      this.back.addChild(s);
    }
    for (const s of this.spots) this.front.addChildAt(s.beam, 0);
    this.front.addChild(this.flight.wand);
  }
  /** the window in the stage's px: the veil goes past all its edges (the stage is as narrow as a phone in a wide one too) */
  cover(r: Rect): void {
    this.veil.position.set(r.x + r.w / 2, r.y + r.h / 2);
    this.veil.setSize(r.w * L.veil.size, r.h * L.veil.size);
  }
  protected override get busy(): boolean {
    return this.intro >= 0 || this.flight.up || !!this.picked;
  }

  protected open(): void {
    this.intro = 0;
    this.struck = 0;
    this.shown = 0;
    this.spots.forEach((s, i) => {
      const a = this.actors[O.hats[i]];
      s.hat = null;
      s.lit = 0;
      s.aim(a.hat.x, a.hat.y + S.aimY);
    });
  }
  protected again(): void {
    this.light(null);
    this.spots.forEach((s, i) => this.seek(s, i / 4));
  }
  protected stop(picked: Actor | null): void {
    this.intro = -1;
    this.flight.stop();
    this.light(picked);
  }
  /** both lamps go to the picked hat (null: they are free again) */
  private light(a: Actor | null): void {
    this.picked = a;
    for (const s of this.spots) {
      s.keen = !!a;
      if (!a) continue;
      s.hat = null;
      s.shows = false;
      s.tx = a.hat.x;
      s.ty = a.hat.y + S.aimY;
    }
  }
  protected override get shining(): boolean {
    return !!this.picked || this.dark > 0 || this.glowing > 0 || this.spots[0].lit > 0 || this.spots[1].lit > 0;
  }

  protected direct(dt: number): void {
    const K = S.pick, off = sapperLife.level.off;
    this.glowing = approach(this.glowing, this.on ? 1 : 0, this.on ? S.up : S.down, dt);
    if (!this.on && this.glowing < off) this.glowing = 0;
    if (this.intro >= 0) this.overture(dt);
    else {
      this.dark = approach(this.dark, this.picked ? K.dark : 0, this.picked ? K.rate : L.veil.down, dt);
      if (!this.picked && this.dark < off) this.dark = 0;
      for (let i = 0; i < 2; i++) {
        const s = this.spots[i];
        if (this.picked) s.lit = approach(s.lit, 1, K.up, dt);
        else s.lit = approach(s.lit, this.on ? 1 : 0, this.on ? S.up : S.down, dt);
        if (!this.on && !this.picked && s.lit < off) s.lit = 0;
        if (this.on) this.lead(s, dt);
      }
    }
    if (this.flight.up) {
      this.flight.move(dt, this.actors);
      for (let i = 0; i < 2 && !this.picked; i++) {
        this.spots[i].tx = this.flight.x;
        this.spots[i].ty = this.flight.y;
      }
    }
    this.veil.alpha = this.dark * L.veil.alpha;
    this.veil.visible = this.dark > 0;
    for (let i = 0; i < 2; i++) {
      const s = this.spots[i];
      let near = 0;
      for (let k = 0; k < this.actors.length; k++) near = Math.max(near, s.on(this.actors[k]));
      s.near = near;
      s.move(dt, this.t);
    }
    this.dance();
    this.drift();
  }

  /** the room goes dark, the lamps strike one after the other, run to the middle hat, and with its jump the lights are on */
  private overture(dt: number): void {
    const t = (this.intro += dt), mid = this.actors[4].hat;
    this.dark = approach(this.dark, t > O.dark && t < O.burst ? 1 : 0, t < O.burst ? L.veil.up : L.veil.down, dt);
    for (let i = 0; i < 2; i++) {
      const s = this.spots[i], a = this.actors[O.hats[i]], since = t - O.strikes[i];
      s.lit = since < 0 ? 0 : keyed(S.strike, since);
      if (since >= 0 && this.struck === i) {
        this.struck++;
        a.begin(hop, 0, i ? -1 : 1, O.waveHigh);
      }
      if (t > O.run) {
        s.tx = mid.x;
        s.ty = mid.y + S.aimY;
      }
    }
    if (t >= O.burst - sapperLife.hop.crouch && this.struck === 2) {
      this.struck++;
      this.actors[4].act = null;
      this.actors[4].begin(hop, 0, 1, O.high);
    }
    if (t >= O.burst && this.struck === 3) {
      this.struck++;
      fly(this.sparks, FX.burst, mid.x, mid.y + S.aimY, O.stars);
      this.wave(mid, O.wave / 2, O.waveHigh);
    }
    if (t < O.end) return;
    this.intro = -1;
    this.again();
  }

  /** a spotlight looks for its hat, stands on it while it shows off, and goes on */
  private lead(s: Spot, dt: number): void {
    if (this.flight.up) return;
    const a = s.hat;
    if (!a || !a.closed) return this.seek(s, 0);
    s.tx = a.hat.x;
    s.ty = a.hat.y + S.aimY;
    s.wait -= dt;
    if (s.shows) {
      if (!a.act && s.wait <= 0) this.seek(s, 0);
    } else if (s.wait <= 0 && !a.act && Math.hypot(s.x - s.tx, s.y - s.ty) < S.found) {
      s.shows = true;
      s.wait = S.after;
      this.perform(s, a);
    }
  }
  private seek(s: Spot, wait: number): void {
    // after a round of the acts the wand flies; both lamps follow it
    if (this.shown >= L.each && !this.spots.some((o) => o.shows && o !== s)) {
      this.shown = 0;
      this.flight.start(this.actors);
      for (const o of this.spots) {
        o.hat = null;
        o.shows = false;
      }
      return;
    }
    const other = this.spots[1 - s.i].hat, free = this.actors.filter((a) => a.closed && a !== other && !this.lately.includes(a));
    const all = free.length ? free : this.actors.filter((a) => a.closed && a !== other);
    s.hat = all[Math.floor(Math.random() * all.length)] ?? null;
    s.shows = false;
    s.wait = S.before + wait;
    if (s.hat) this.lately = [...this.lately.slice(-2), s.hat];
  }
  private perform(s: Spot, a: Actor): void {
    const act = L.acts[this.shown++ % L.acts.length], dir = Math.random() < 0.5 ? -1 : 1;
    if (act === "peek") s.peek.start(a, dir);
    else if (act === "hop") a.begin(hop, 0, dir, L.rattle.high);
    else a.begin(act === "bow" ? bow : rattle, 0, dir);
  }

  /** the hats dance on their podiums, lit by where the lights are */
  private dance(): void {
    const D = L.dance, G = L.lit;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], h = a.hat, k = a.level * a.idle;
      if (!a.level && !this.glowing && !this.dark) continue;
      const p = this.t / D.period - h.col * D.col - h.row * D.row, w = Math.sin(Math.PI * p), up = Math.abs(w);
      const tide = lerp(D.ebb, 1, 0.5 + 0.5 * Math.sin(TAU * (this.t / D.tide - h.row * D.tideRow))) * k;
      a.up += D.high * up * tide;
      a.deg += D.deg * w * tide;
      a.squash += D.squash * (1 - 2 * up) * tide;
      const on = Math.min(1, this.spots[0].on(a) + this.spots[1].on(a));
      a.lit = lerp(1, lerp(lerp(G.off, G.dark, this.dark), G.on, on), Math.max(a.level, this.dark));
    }
  }
  private drift(): void {
    const M = L.motes, far = M.from - M.to;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i], u = (this.t * M.rise * m.k) / far + m.p, y = M.from - (u - Math.floor(u)) * far;
      m.s.stand(m.x + M.sway * Math.sin(TAU * (this.t / M.period + m.p)), y);
      m.s.alpha = this.glowing * M.alpha * Math.min(1, (M.from - y) / M.fade, (y - M.to) / M.fade) * (0.5 + 0.5 * Math.sin(TAU * ((this.t * 2) / M.period + m.p * 4)));
      m.s.visible = m.s.alpha > 0;
    }
  }

  // ---- what its acts call ----
  /** sparks out of the open side of a lifted hat */
  leak(a: Actor): void {
    fly(this.sparks, LEAK[a.dir < 0 ? 0 : 1], a.hat.x + a.dir * P.sparks.x, a.hat.y + P.sparks.y, 1, { exact: true });
  }
  dust(x: number, y: number): void {
    fly(this.sparks, FX.dust, x, y, 1, { exact: true });
  }
  /** the neighbours of a hat that slams shut give a little */
  jolt(a: Actor): void {
    for (const b of this.actors) if (b !== a && b.closed && Math.abs(b.hat.row - a.hat.row) + Math.abs(b.hat.col - a.hat.col) === 1) b.push(sapperLife.land.squash / 3);
  }
  override dispose(): void {
    for (const s of this.spots) s.peek.dispose();
    super.dispose();
  }
}
