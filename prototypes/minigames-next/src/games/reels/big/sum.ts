// The number of a big win: painted digits side by side and a star after them, on a gold plate that springs up out of the hat; the last show opens a grand frame in its place.
// A place whose digit has changed hops, a whole hundred is a punch, a held breath trembles; the whole sum strikes. At the end it goes into the hat
// and is spat up into the counter.
import { Container, type Sprite, Texture } from "pixi.js";
import { tex } from "../../../core/assets";
import type { ArtName } from "../../../design/art";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, flash, lerp, mixTint, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { long, Places } from "../digits";
import { middle, part, spr, whiteLight } from "../parts";
import { Sheen } from "./title";

const D = bigLook.digit, P = bigLook.plate, L = P.lamps, F = bigLook.frame, Z = F.rubies, S = bigLook.swallow, Y = bigLook.fly, TEN = 10, WHITE = 0xffffff; // not-look: no tint

export class Sum {
  /** the plate; the lights over it */
  readonly body = new Container({ label: "bigSum" });
  readonly shine = new Container({ label: "bigSumShine" });
  private readonly plate = spr("rl_bw_plate");
  /** the grand frame, the white of its birth, the light that runs over it, its rubies */
  private readonly frame = spr("rl_bw_case");
  private readonly hotFrame = spr("rl_bw_case");
  private readonly sheen = new Sheen(part("rl_bw_case"), F.sheen.w, undefined, F.sheen.rows);
  private readonly rubies: Sprite[] = [];
  private readonly glints: Sprite[] = [];
  private readonly round = new Container({ label: "bigLamps" });
  /** the lamps' own bodies: they lie on the violet glass and hide it, so that a light is warm, not lilac */
  private readonly glass = new Container({ label: "bigLampGlass" });
  /** the digits and their light: they stand on the plate, but do not go with it; where they stand while the show lasts */
  readonly row = new Container({ label: "bigRow" });
  readonly glow = new Container({ label: "bigRowShine" });
  readonly seat = new Container({ label: "bigRowSeat" });
  private readonly pics: Texture[] = Array.from({ length: TEN }, (_, i) => part(`rl_bw_d${i}` as ArtName));
  private readonly digits: Sprite[] = [];
  private readonly hot: Sprite[] = [];
  /** what each place shows (from the right), s since it changed */
  private readonly shown: number[] = [];
  private readonly since: number[] = [];
  private readonly places = new Places(D.k * D.narrow, D.gap);
  private readonly star = spr("rl_bw_star", 0, 0, D.star);
  private readonly halos: Sprite[] = [];
  private readonly lamps: Sprite[] = [];
  private value = -1;
  /** each whole one of this is a punch */
  unit = 100;
  /** how far each show is drawn out in its field */
  readonly stretch: number[] = P.y.map(() => 1);
  /** how much higher the plate of each show stands in a low field, the show's units */
  readonly up: number[] = P.y.map(() => 0);
  /** which show it stands in; where the plate is, how big */
  private tier = 0;
  private y = 0;
  private k = 1;
  /** how small the row is and how wide: they come to their new values softly */
  private fit = 1;
  private wide = 0;
  private long = 0;
  /** how big the row is on its plate, how far under its middle it stands */
  private size = 1;
  private dy = 0;
  /** s since: the plate sprang up, a blow pressed it, a hundred came, the whole sum stood, the frame opened, the crown landed, its digits struck */
  private t = -1;
  private hit = -1;
  private hundred = -1;
  private stands = -1;
  private grand = -1;
  private lit = -1;
  private flip = -1;
  private turned = -1;
  private beaten = -1;
  /** where the light is that runs round the frame's stones, 0..1 of a round from the top; below 0: none */
  runs = -1;
  private count = 0;
  /** how much of the lamps' round the words of a title have lit; how hard it holds its breath; how much of the light is out */
  private share = 0;
  shiver = 0;
  hush = 0;
  private flies = false;
  private clock = 0;
  constructor() {
    this.plate.anchor.set(P.ax, P.ay);
    this.body.addChild(this.plate, this.glass, this.frame);
    this.seat.addChild(this.row);
    this.row.addChild(this.star);
    for (let i = 0; i < D.most; i++) {
      const s = middle(Texture.EMPTY), h = middle(Texture.EMPTY);
      h.blendMode = "add";
      h.tint = D.hot;
      this.digits.push(s);
      this.hot.push(h);
      this.shown.push(-1);
      this.since.push(1);
      this.row.addChild(s);
      this.glow.addChild(h);
    }
    for (const [x, y] of L.at) {
      const h = middle(whiteLight(), x, y, L.halo), s = middle(whiteLight(), x, y, L.k);
      h.blendMode = "add";
      h.tint = L.haloTint;
      this.halos.push(h);
      this.lamps.push(s);
      this.round.addChild(h);
      this.glass.addChild(s);
    }
    for (const [x, y] of Z.at) {
      const s = middle(whiteLight(), x, y);
      s.tint = Z.tint;
      s.blendMode = "add";
      this.rubies.push(s);
      const g = middle(tex("fx_glint"));
      g.blendMode = "add";
      this.glints.push(g);
    }
    this.hotFrame.blendMode = "add";
    this.hotFrame.tint = F.hotTint;
    this.frame.tint = F.tint;
    this.shine.addChild(this.round, this.hotFrame, this.sheen, ...this.rubies, ...this.glints);
    this.hide();
  }
  hide(): void {
    this.body.visible = this.shine.visible = this.row.visible = this.glow.visible = this.flies = false;
    this.seat.addChild(this.row);
    this.t = this.hit = this.hundred = this.stands = this.grand = this.lit = this.flip = this.turned = this.beaten = this.runs = this.value = -1;
    this.share = this.shiver = this.hush = this.long = this.tier = 0;
    this.shown.fill(-1);
    this.places.clear();
    this.dress();
  }
  /** it springs up in the show `tier` */
  open(tier: number): void {
    this.t = this.clock = 0;
    this.move(tier, true);
    this.body.visible = this.shine.visible = this.row.visible = this.glow.visible = true;
  }
  /** the next show: it goes over there, or is there at once */
  move(tier: number, at: boolean): void {
    this.tier = tier;
    if (!at) return;
    this.y = P.y[tier] * this.stretch[tier] - this.up[tier];
    this.k = P.step[tier];
    this.dy = D.dy[this.room];
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** the plate opens into the grand frame */
  bloom(): void {
    this.grand = 0;
    this.dress();
  }
  /** the crown has landed: the stones light up one after another */
  crowned(): void {
    this.lit = 0;
  }
  /** the words of a title light its lamps, each its share of them */
  fill(share: number): void {
    this.share = share;
  }
  private dress(): void {
    const big = this.grand >= 0;
    this.plate.visible = this.round.visible = this.glass.visible = !big;
    this.frame.visible = big;
    this.hotFrame.visible = this.sheen.visible = false;
    for (const r of this.rubies) r.visible = big;
    for (const g of this.glints) g.visible = false;
  }
  /** a title has struck over it */
  press(): void {
    this.hit = 0;
  }
  /** the whole of it is here: its digits strike */
  land(): void {
    this.stands = 0;
    this.hundred = -1;
    this.shiver = 0;
    this.flip = 0;
    // a new place: the row is in its room at once, the blow may hold the picture still just now
    this.long = 0;
  }
  /** a beat of the show: the number leaps out and comes back */
  beat(): void {
    this.beaten = 0;
  }
  /** how much of that beat is left */
  private get leap(): number {
    const { inS, s } = D.beat, t = this.beaten;
    return t < 0 ? 0 : t < inS ? t / inS : 1 - outCubic((t - inS) / s);
  }
  /** its digits turn over one after another */
  turn(): void {
    this.turned = 0;
  }
  /** it strikes once more, the light runs round it */
  lap(): void {
    this.stands = 0;
  }
  /** Shows `v`; says whether a whole unit has come. */
  write(v: number): boolean {
    if (v === this.value) return false;
    const was = this.value, n = Math.min(D.most, long(v));
    this.value = v;
    this.count = n;
    let x = v;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i], g = i < n ? x % TEN : -1;
      x = Math.floor(x / TEN);
      s.visible = h.visible = i < n;
      if (g !== this.shown[i]) {
        this.shown[i] = g;
        this.since[i] = 0;
        if (g >= 0) s.texture = h.texture = this.pics[g];
      }
    }
    const fresh = Math.floor(v / this.unit) > Math.floor(Math.max(0, was) / this.unit);
    if (fresh) this.hundred = 0;
    return fresh;
  }
  /** where the digits are to be spat from: they lie in the layer `to` now, over the arch */
  leave(to: Container): void {
    to.addChild(this.row);
    this.row.visible = this.flies = true;
    this.row.alpha = 1;
    this.row.rotation = 0;
    this.row.tint = WHITE;
    this.body.visible = this.shine.visible = this.glow.visible = false;
  }
  /** the share `u` of its way up from `y0` to `x`, `y` */
  fly(u: number, y0: number, x: number, y: number): void {
    const { row } = this, up = outCubic(u);
    row.position.set(x * u, lerp(y0, y, up));
    row.scale.set(this.size * (u < 0.35 ? lerp(Y.from, Y.way, outCubic(u / 0.35)) : lerp(Y.way, Y.end, Math.pow((u - 0.35) / 0.65, Y.pow)))); // not-look: it is whole after a third of its way
  }
  /** how high a place jumps `t` s after its digit changed: the last ones run too fast to be seen jumping */
  private hop(i: number): number {
    return i ? -D.hop * Math.min(i, 2) * bell(this.since[i] / D.hopS) : 0;
  }
  /** `heat`: how near the next step, 0..1; `thump`: what is left of a beat; `out`, `last`: how far the plate and the digits have gone into the hat's `mouth` */
  step(dt: number, heat: number, thump: number, out: number, last: number, mouth: number): void {
    if (this.t < 0) return;
    const { tier } = this, soft = 1 - Math.exp(-dt * P.rate);
    this.t += dt;
    this.clock += dt * lerp(L.hz[tier], L.hz[L.hz.length - 1], heat);
    if (this.hit >= 0) this.hit += dt;
    if (this.hundred >= 0) this.hundred += dt;
    if (this.stands >= 0) this.stands += dt;
    if (this.lit >= 0) this.lit += dt;
    if (this.flip >= 0) this.flip += dt;
    if (this.turned >= 0) this.turned += dt;
    if (this.beaten >= 0) this.beaten += dt;
    const come = outBack(this.t / P.s, P.over), dip = this.hit < 0 ? 0 : P.dip * Math.sin(this.hit * P.dipHz) * Math.exp(-this.hit * P.dipDamp);
    this.y = lerp(this.y, P.y[tier] * this.stretch[tier] - this.up[tier], soft);
    this.k = lerp(this.k, P.step[tier], soft);
    const punch = this.hundred < 0 ? 0 : clamp01(1 - this.hundred / D.punchS), land = this.stands < 0 ? 0 : clamp01(1 - this.stands / D.lastS);
    const { body, shine } = this, k = P.k * this.k * lerp(P.from, 1, come) * (1 + P.thump * thump + P.slam * land * land), y = this.y + dip + P.rise * (1 - outCubic(this.t / P.s));
    shine.alpha = (1 - out) * (1 - this.hush);
    body.tint = mixTint(WHITE, P.dark, this.hush);
    body.position.set(0, lerp(y, mouth, out));
    body.scale.set(k * Math.pow(1 - out, S.thin), k * Math.pow(1 - out, S.tall));
    body.rotation = shine.rotation = S.turn * out;
    shine.position.copyFrom(body.position);
    shine.scale.copyFrom(body.scale);
    this.numbers(dt, punch, land);
    if (!this.flies) this.stand(k, y, last, mouth);
    if (this.grand >= 0) this.show(dt, thump, land);
    else this.blaze(heat, Math.max(land, punch));
  }
  /** the digits on the plate: they tremble as they hold their breath, and go into the hat by themselves, after all the rest */
  private stand(k: number, y: number, last: number, mouth: number): void {
    const { row, glow, size, clock, shiver: q } = this, a = D.shiver * q, w = D.shiverHz * (this.t + clock / TEN);
    row.position.set(a * Math.sin(w * 1.13), lerp(y + this.dy * k, mouth, last) + a * Math.sin(w)); // not-look: not on one line
    const big = size * k * (1 + (this.turned < 0 ? 0 : D.turn.pop * (1 - outCubic(this.turned / D.turn.popS)))) * (1 + D.beat.k * this.leap);
    row.scale.set(big * Math.pow(1 - last, S.thin), big * Math.pow(1 - last, S.tall));
    row.rotation = S.turn * last;
    row.tint = mixTint(WHITE, D.dark, this.hush);
    glow.position.copyFrom(row.position);
    glow.scale.copyFrom(row.scale);
    glow.rotation = row.rotation;
    glow.alpha = (1 - last) * (1 - this.hush);
  }
  /** whose room the number has now: the wide one is there once the grand frame has opened */
  private get room(): number {
    return this.grand < F.s / 2 ? Math.min(this.tier, 1) : this.tier;
  }
  private numbers(dt: number, punch: number, last: number): void {
    const at = this.room, soft = this.long ? 1 - Math.exp(-dt * D.fit) : 1, all = D.size[at];
    this.wide = this.places.step(this.shown, this.long ? 1 - Math.exp(-dt * D.snug) : 1) + D.starW;
    // a new place makes the row longer: it moves over, it does not jump
    this.long = lerp(this.long, this.wide, soft);
    this.fit = lerp(this.fit, Math.min(all, D.room[at] / this.wide), soft);
    this.size = Math.min(D.room[at] / this.long, this.fit * (1 + Math.max(D.punch * punch * punch, D.last * last * last * last) + D.breath * Math.sin(this.t * D.breathHz)));
    const end = this.long / 2 - D.starW;
    this.dy = lerp(this.dy, D.dy[at], soft);
    // a long number is drawn higher: the plate is filled, however many places it has
    const run = this.stands < 0 ? -1 : this.stands % D.sheen.every, high = Math.max(1, Math.min(D.tall, D.high[at] / (this.fit * D.k * this.pics[0].height)));
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i];
      this.since[i] += dt;
      if (!s.visible) continue;
      s.x = h.x = end - this.places.x[i];
      s.y = h.y = this.hop(i);
      const late = (this.count - 1 - i) * D.lockLag, own = this.stands < 0 ? -1 : (this.stands - late) / D.lockS, lock = own < 0 || own >= 1 ? 0 : 1 - own, over = this.flip < 0 ? 1 : lerp(D.flip.from, 1, outBack((this.flip - i * D.flip.lag) / D.flip.s, 2)); // not-look: it goes a little too far back
      // both its sides read the same: a «1» is never seen from behind
      const round = this.turned < 0 ? 1 : Math.abs(Math.cos(TAU * smooth(0, 1, (this.turned - (this.count - 1 - i) * D.turn.lag) / D.turn.s)));
      s.scale.set(D.k * D.narrow * (1 + D.lock * lock * lock) * round, D.k * high * (1 + D.lock * lock * lock) * over);
      h.scale.copyFrom(s.scale);
      const sheen = run < 0 ? 0 : D.sheen.a * bell((run - (D.most - i) * D.sheen.lag) / D.sheen.s);
      h.alpha = Math.min(1, D.lit * punch * punch + D.white * lock * lock + sheen);
      h.visible = h.alpha > bigLook.few;
    }
    this.star.x = end + D.starW / 2; // the gap of the last digit stands before it
    this.star.scale.set(D.star * (1 + D.punch * last) * lerp(1, high, D.starHigh)); // a hundred punches the digits alone
    this.star.rotation = Math.sin(this.t * D.breathHz) * D.punch + (this.stands < 0 ? 0 : TAU * outCubic(this.stands / D.spinS)) + (this.beaten < 0 ? 0 : Math.PI * outCubic(this.beaten / D.beat.star)); // (its five rays: half a turn and a whole one end alike but for a tenth)
  }
  /** the grand frame springs open; a light runs over it, its rubies glow with the beats */
  private show(dt: number, thump: number, last: number): void {
    this.grand += dt;
    const { grand, frame, hotFrame, sheen } = this, k = lerp(F.from, 1, outBack(grand / F.s, F.over)), hot = clamp01(1 - grand / F.hotS), run = ((grand % F.sheen.every) - (F.sheen.every - F.sheen.s)) / F.sheen.s;
    frame.scale.set(k);
    hotFrame.scale.set(k);
    hotFrame.alpha = F.hot * hot * hot;
    hotFrame.visible = hot > 0;
    sheen.visible = run > 0;
    if (run > 0) {
      sheen.alpha = Sheen.share(F.sheen.a * bell(run));
      sheen.lay(smooth(0, 1, run));
    }
    for (let i = 0; i < this.rubies.length; i++) {
      const r = this.rubies[i], on = Math.max(this.leap, this.lit < 0 ? 0 : bell((this.lit - i * Z.lag) / Z.litS)), beat = 0.6 + 0.4 * Math.sin(grand * Z.hz + i), far = Math.abs(this.runs - Z.phase[i]), by = this.runs < 0 ? 0 : clamp01(1 - Math.min(far, 1 - far) / Z.near); // not-look: it never goes out
      r.scale.set(Z.k[i] * k * (1 + thump / 3 + Math.max(on, by))); // not-look: a share of the beat
      const up = Math.max(on, by), g = this.glints[i], own = Z.k[i] * k;
      r.alpha = Math.min(1, Z.a * Math.min(1, beat + thump + last) + Z.lit * up);
      g.visible = up > bigLook.faint;
      if (!g.visible) continue;
      g.position.set(r.x + Z.glint.at[0] * own, r.y + Z.glint.at[1] * own);
      g.setSize(Z.glint.size * own * up);
      g.rotation = grand * Z.glint.turn;
      g.alpha = up;
    }
  }
  private blaze(heat: number, all: number): void {
    const tint = mixTint(L.tint, L.hot, Math.max(heat, all)), whole = this.stands < 0 ? 0 : smooth(0, 1, this.stands / D.lastS) * (0.5 + Math.sin(this.stands * L.blink) / 2);
    const n = this.lamps.length, lap = this.stands >= 0 && this.stands < L.lap ? (this.stands / L.lap) * (n + L.tail) : -1;
    for (let i = 0; i < n; i++) {
      const run = lap < i ? 0 : Math.max(0, 1 - (lap - i) / L.tail);
      const a = Math.max(run, i < this.share * n ? 1 : 0, lerp(L.dim, 1, flash(this.clock - i * L.step, L.pow)), all, whole), h = this.halos[i], s = this.lamps[i];
      s.tint = tint;
      s.alpha = a * (1 - this.hush);
      h.alpha = a * L.haloA;
    }
  }
}
