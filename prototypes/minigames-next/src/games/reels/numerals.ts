// The number of a win of «Барабаны»: free gold digits with a body of their own, no plate, no window. A place turns over like a die, a fast one runs in a smear, a new one falls in and throws the
// others aside. Two pairs of pictures a place (what goes, what comes), all of them made ahead; every move is a function of the time since something happened.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { digitsLook } from "../../design/parts/reelsDigits";
import { bell, clamp01, lerp, mixTint, outBack, outCubic, TAU } from "../../fx/curves";
import { Sheen } from "./big/title";
import { middle, part, spr } from "./parts";

const D = digitsLook, R = D.roll, N = D.born, G = D.give, Z = D.star, L = D.lock, Y = D.fly, TEN = 10, QUARTER = Math.PI / 2, WHITE = 0xffffff, FAINT = 0.01; // not-look: no tint; under this it is not seen
/** what has not happened yet */
const NEVER = Infinity;
export type Metal = "d" | "e";

/** one place of the number */
class Place {
  readonly bodies = [middle(Texture.EMPTY), middle(Texture.EMPTY)] as const;
  readonly faces = [middle(Texture.EMPTY), middle(Texture.EMPTY)] as const;
  readonly smear = spr("rl_bw_sm");
  readonly hot = middle(Texture.EMPTY);
  readonly sheen = new Sheen(part("rl_bw_d0"), D.sheen.w, D.sheen.lean);
  /** what it shows, what went before it, what it is to show; -1: nothing */
  digit = -1;
  was = -1;
  goal = -1;
  /** s since its turn began (under 0: it waits), how long that takes; since it was born; since a blow, how hard; since its hop */
  t = 0;
  s = 0;
  age = NEVER;
  blow = NEVER;
  hard = 0;
  hop = NEVER;
  /** s since the last change; is it a run; how much of the smear is seen; the light on it */
  since = 0;
  runs = false;
  blur = 0;
  lit = 0;
  last = false;
  /** it is born from above, not from the left */
  falls = false;
  /** where it is and how quickly it moves; how wide */
  x = 0;
  v = 0;
  w = 0;
  constructor() {
    for (const b of this.bodies) b.anchor.set(D.body.ax, D.body.ay);
    this.hot.blendMode = "add";
    this.hot.tint = D.hot.tint;
    this.clear();
  }
  clear(): void {
    this.digit = this.was = this.goal = -1;
    this.t = this.s = this.since = this.blur = this.lit = this.x = this.v = this.w = this.hard = 0;
    this.age = this.blow = this.hop = NEVER;
    this.runs = this.last = this.falls = false;
    this.show(false);
  }
  show(on: boolean): void {
    this.bodies[0].visible = this.bodies[1].visible = this.faces[0].visible = this.faces[1].visible = this.smear.visible = this.hot.visible = this.sheen.visible = on;
  }
}

export class Numerals {
  /** the digits and the star; the light over them */
  readonly row = new Container({ label: "numerals" });
  readonly glow = new Container({ label: "numeralsShine" });
  private readonly places: Place[] = Array.from({ length: D.most }, () => new Place());
  private readonly metals: Record<Metal, Texture[]>;
  private readonly backs = Array.from({ length: TEN }, (_, i) => part(`rl_bw_b${i}` as ArtName));
  private readonly star: Sprite;
  private readonly starBack: Sprite;
  private readonly starHot: Sprite;
  private metal: Metal = "d";
  /** how many places it has; how wide it all is, with the star */
  private n = 0;
  wide = 0;
  private value = -1;
  private clock = 0;
  /** s since a light set off over it, since the star's turn */
  private swept = NEVER;
  private spun = NEVER;
  /** the light on all of them, 0..1 */
  heat = 0;
  /** where its first place comes from: over it, or under it */
  drop: number = N.drop;
  /** how much room is kept on its left (a plus) */
  lead = 0;
  /** `metals`: which pictures it may take, all of them on the graphics card with it */
  constructor(metals: readonly Metal[], star: ArtName) {
    const set = (m: Metal): Texture[] => Array.from({ length: TEN }, (_, i) => part(`rl_bw_${m}${i}` as ArtName));
    const gold = set("d");
    this.metals = { d: gold, e: metals.includes("e") ? set("e") : gold };
    this.star = spr(star, 0, 0, Z.k);
    this.starBack = spr(star, 0, 0, Z.k);
    this.starHot = spr(star, 0, 0, Z.k);
    this.starHot.blendMode = "add";
    const { row, glow, places } = this;
    row.addChild(this.starBack);
    for (const p of places) row.addChild(...p.bodies);
    for (const p of places) row.addChild(p.smear, ...p.faces);
    row.addChild(this.star);
    glow.addChild(...places.map((p) => p.hot), this.starHot, ...places.map((p) => p.sheen));
    row.eventMode = glow.eventMode = "none";
    this.dress("d", WHITE);
  }
  clear(): void {
    for (const p of this.places) p.clear();
    this.n = this.wide = this.heat = 0;
    this.value = -1;
    this.swept = this.spun = NEVER;
    this.star.position.set(0);
    this.star.scale.set(Z.k);
    this.star.visible = this.starBack.visible = true;
  }
  /** what it is made of from now on; `tint`: of its body */
  dress(metal: Metal, tint: number): void {
    this.metal = metal;
    for (const p of this.places) {
      for (const b of p.bodies) b.tint = tint;
      this.put(p, 0, p.was);
      this.put(p, 1, p.digit);
    }
    this.starBack.tint = tint;
  }
  private put(p: Place, side: 0 | 1, digit: number): void {
    if (digit < 0) return;
    p.faces[side].texture = this.metals[this.metal][digit];
    p.bodies[side].texture = this.backs[digit];
    if (side) p.hot.texture = p.sheen.texture = p.faces[side].texture;
  }
  /** Shows `v`: what has changed turns over, a new place falls in. Says whether one has come. */
  write(v: number): boolean {
    if (v === this.value) return false;
    this.value = v;
    let x = v, grew = false;
    for (let i = 0; i < D.most && (x > 0 || i === 0); i++, x = Math.floor(x / TEN)) {
      const p = this.places[i];
      p.goal = x % TEN;
      if (p.digit >= 0) continue;
      p.digit = p.goal;
      p.age = p.t = p.s = 0;
      p.falls = !this.n;
      this.put(p, 1, p.digit);
      this.n = i + 1;
      grew = true;
    }
    return grew;
  }
  /** `v` at once: its places fall in one after another from the left, each has its room already */
  now(v: number): void {
    this.write(v);
    for (let i = 0; i < this.n; i++) {
      const p = this.places[i];
      p.w = reelsLook.digit.wide[p.digit] * D.narrow;
      p.age = -(this.n - 1 - i) * N.lag;
      p.falls = true;
    }
  }
  /** The whole sum: its places turn over for the last time, from the last to the first; a new one rams them as the last of them comes round. How many s till the last of them has locked. */
  land(v: number): number {
    const had = this.n;
    this.write(v);
    for (let i = 0; i < this.n; i++) {
      const p = this.places[i];
      if (i >= had) p.age = -Math.max(0, (had - 1) * L.lag + (i - had) * N.s - L.ram);
      else {
        p.last = true;
        p.runs = false;
        p.was = p.digit;
        this.put(p, 0, p.was);
        p.digit = p.goal;
        this.put(p, 1, p.digit);
        p.s = L.s;
        p.t = -i * L.lag;
      }
    }
    return had < this.n ? N.s - this.places[this.n - 1].age : (had - 1) * L.lag + L.s;
  }
  /** every place turns over to the same number again, from the first to the last */
  tumble(): void {
    for (let i = 0; i < this.n; i++) {
      const p = this.places[i];
      p.last = true;
      p.was = p.digit;
      this.put(p, 0, p.was);
      p.s = L.s;
      p.t = -(this.n - 1 - i) * L.lag;
    }
  }
  /** all of them give under a blow */
  press(k: number, hot = k): void {
    for (let i = 0; i < this.n; i++) this.strike(this.places[i], k, hot);
  }
  private strike(p: Place, k: number, hot: number): void {
    p.blow = 0;
    p.hard = k;
    p.lit = Math.max(p.lit, hot);
  }
  /** a wave runs through them from the left */
  wave(): void {
    for (let i = 0; i < this.n; i++) this.places[i].hop = -(this.n - 1 - i) * D.hop.lag;
  }
  /** a light runs over them */
  sweep(): void {
    this.swept = 0;
  }
  spin(): void {
    this.spun = 0;
  }
  /** the place `i` from the left is lit */
  light(i: number, k: number): void {
    const p = this.places[this.n - 1 - i];
    if (p) p.lit = Math.max(p.lit, k);
  }
  get many(): number {
    return this.n;
  }
  /** how far from the row's middle its star reaches: it is there at once as a place comes, and bigger as it turns, while the row still makes room */
  get reach(): number {
    return this.star.x + this.star.width / 2;
  }

  /** every frame; `fly`: how far they are on their way up to `tx`, `ty` (the row's units), 0..1, under 0: they stand */
  step(dt: number, tall: number, fly: number, tx: number, ty: number): void {
    const { places, n } = this;
    this.clock += dt;
    this.swept += dt;
    this.spun += dt;
    let all = 0;
    for (let i = 0; i < n; i++) {
      const p = places[i];
      this.turn(p, dt, i);
      // it opens no room for itself before it has struck
      if (!p.w && p.age < N.s * 0.6) continue; // not-look: a little sooner
      const to = lerp(reelsLook.digit.wide[p.digit], D.run, p.blur) * D.narrow;
      p.w = p.w > 0 ? lerp(p.w, to, 1 - Math.exp(-dt * D.snug)) : to;
      all += p.w + D.gap;
    }
    this.wide = all + Z.w + this.lead;
    let right = this.wide / 2 - Z.w;
    const own = this.spun / Z.spin, S = Z.k * (1 + this.heat / TEN), { star, starBack, starHot } = this; // not-look: a tenth
    star.x = right + Z.w / 2 + Z.x;
    star.y = Z.y;
    star.rotation = Math.sin(this.clock * Z.hz) * Z.sway + (own < 1 ? TAU * outCubic(own) : 0);
    star.scale.set(S * (1 + bell(own) / 4)); // not-look: a quarter bigger as it turns
    if (fly >= 0) this.way(star, n, fly, tx, ty);
    starBack.visible = star.visible;
    starBack.position.set(star.x, star.y + Z.back * star.scale.y);
    starBack.scale.copyFrom(star.scale);
    starBack.rotation = star.rotation;
    starHot.position.copyFrom(star.position);
    starHot.scale.copyFrom(star.scale);
    starHot.rotation = star.rotation;
    starHot.alpha = Math.min(1, this.heat + 0.7 * bell(own)); // not-look: a share
    starHot.visible = star.visible && starHot.alpha > FAINT;
    for (let i = 0; i < n; i++) {
      const p = places[i], seat = right - p.w / 2;
      if (p.w > 0) right -= p.w + D.gap;
      if (p.age <= 0) {
        p.show(false);
        continue;
      }
      if (p.age <= dt || !p.w) p.x = seat;
      else {
        p.v += ((seat - p.x) * D.spring.k - p.v * D.spring.c) * dt;
        p.x += p.v * dt;
      }
      this.stand(p, tall, i, fly, tx, ty);
    }
  }
  /** its own time goes on: a turn ends and, if its number has gone on meanwhile, the next one begins */
  private turn(p: Place, dt: number, i: number): void {
    const young = p.age < N.s;
    p.t += dt;
    p.age += dt;
    p.blow += dt;
    p.hop += dt;
    p.since += dt;
    p.lit *= Math.exp(-dt * D.hot.damp);
    if (young && p.age >= N.s) this.slam(p, i);
    if (p.last && p.t >= p.s) {
      p.last = false;
      this.strike(p, L.squash, L.hot);
    }
    if (p.t >= p.s && p.goal !== p.digit && !p.last) {
      const over = p.s > 0 ? p.t - p.s : 0;
      p.runs = p.since < R.near;
      p.s = p.runs ? R.fast : Math.min(R.slow, p.since * R.share);
      p.since = 0;
      p.t = p.runs ? Math.min(over, dt) : 0;
      p.was = p.digit;
      p.digit = p.goal;
      this.put(p, 0, p.was);
      this.put(p, 1, p.digit);
    }
    if (p.since > R.near) p.runs = false;
    p.blur = lerp(p.blur, p.runs ? 1 : 0, 1 - Math.exp(-dt * R.soft));
  }
  /** a new place has struck: the others fly aside and hop */
  private slam(p: Place, i: number): void {
    this.strike(p, N.squash, N.hot);
    let k = 1;
    for (let j = i - 1; j >= 0; j--, k *= N.fade) {
      const q = this.places[j];
      q.v += N.kick * k;
      q.hop = -(i - 1 - j) * D.hop.lag;
      q.lit = Math.max(q.lit, k / 2); // not-look: half of its own
    }
    this.spun = 0;
  }
  /** where one digit is now, how it is turned and pressed */
  private stand(p: Place, tall: number, i: number, fly: number, tx: number, ty: number): void {
    const [back, body] = p.bodies, [off, face] = p.faces, { smear, hot, sheen } = p, fresh = clamp01(p.age / N.s) ** N.pow, H = D.box[1] * R.edge * tall;
    const q = p.blow < G.s ? p.hard * Math.exp(-p.blow * G.damp) * Math.cos(p.blow * G.w) : 0, u = p.hop < 0 ? 0 : bell(p.hop / D.hop.s), near = lerp(N.from, 1, fresh);
    const kx = D.narrow * near * (1 + q * G.wide), ky = tall * near * (1 - q), foot = (D.box[1] / 3) * ky * q; // not-look: it is pressed onto its foot
    // the first of them falls, a later one comes from the left
    const y = (p.falls ? this.drop : N.y) * (1 - fresh) - D.hop.y * u + foot, x = p.x + (p.falls ? 0 : N.x * (1 - fresh)), a = p.s > 0 && p.t < p.s ? (p.runs ? clamp01(p.t / p.s) : outBack(p.t / p.s, R.over)) : 1, w = p.t < 0 ? 0 : a;
    const come = (1 - w) * QUARTER, go = Math.min(1, w) * QUARTER, long = 1 + R.tall * p.blur, solid = lerp(1, R.left, p.blur), turn = N.turn * (1 - fresh);
    const cy = Math.cos(come), gy = Math.cos(go), going = w < 1 && p.was >= 0;
    face.position.set(x, y + H * Math.sin(come));
    face.scale.set(kx, ky * long * cy);
    face.rotation = turn;
    face.visible = cy > FAINT;
    face.tint = mixTint(WHITE, R.low, Math.sin(Math.abs(come)));
    face.alpha = solid;
    off.visible = back.visible = going && gy > FAINT;
    if (going) {
      off.position.set(x, y - H * Math.sin(go));
      off.scale.set(kx, ky * long * gy);
      off.tint = mixTint(WHITE, R.high, Math.sin(go));
      off.alpha = solid;
    }
    smear.visible = p.blur > FAINT;
    if (smear.visible) {
      smear.position.set(x, y);
      smear.scale.set((kx * p.w) / (D.narrow * D.run * D.narrow), ky);
      smear.alpha = R.smear * p.blur;
    }
    if (fly >= 0) this.way(face, this.n - 1 - i, fly, tx, ty);
    body.visible = face.visible;
    body.position.copyFrom(face.position);
    body.scale.copyFrom(face.scale);
    body.rotation = face.rotation;
    if (back.visible) {
      back.position.copyFrom(off.position);
      back.scale.copyFrom(off.scale);
    }
    hot.alpha = Math.min(1, p.lit + this.heat);
    hot.visible = face.visible && hot.alpha > FAINT;
    if (hot.visible) {
      hot.position.copyFrom(face.position);
      hot.scale.copyFrom(face.scale);
      hot.rotation = face.rotation;
    }
    this.gleam(p, sheen, face);
  }
  /** the light that runs over the row, this digit's part of it */
  private gleam(p: Place, sheen: Sheen, face: Sprite): void {
    const S = D.sheen, u = this.swept / S.s, [w] = D.box, run = S.w + S.lean, at = lerp(-this.wide / 2 - run, this.wide / 2 + run, u) - p.x, v = (at / D.narrow + w / 2 + run) / (w + run); // not-look: from its left edge
    sheen.visible = u < 1 && face.visible && v > 0 && v < 1;
    if (!sheen.visible) return;
    sheen.position.copyFrom(face.position);
    sheen.scale.copyFrom(face.scale);
    sheen.rotation = face.rotation;
    sheen.alpha = Sheen.share(S.a);
    sheen.lay(v);
  }
  /** the way up of one of them, the `k`th from the left: it draws itself back, then goes, smaller and smaller */
  private way(s: Sprite, k: number, fly: number, tx: number, ty: number): void {
    const all = 1 - Y.lag * this.n, u = clamp01((fly - k * Y.lag) / all), back = bell(clamp01(u / Y.crouch) / 2), go = clamp01((u - Y.crouch) / (1 - Y.crouch)) ** Y.pow, size = (1 + Y.swell * back) * lerp(1, Y.end, go);
    s.visible = u < 1;
    s.position.set(lerp(s.x, tx, go) + Math.sign(s.x) * Y.bow * bell(go), lerp(s.y + Y.back * back, ty, go));
    s.scale.set(s.scale.x * size, s.scale.y * size);
  }
}
