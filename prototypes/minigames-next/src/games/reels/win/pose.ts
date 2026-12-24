// How each of the eight symbols moves: at rest once in a while (`stir`), and when it has won its own act and then a loop of it (`set`). A pose is a function of the
// time: it moves the whole symbol (`mx`, `my`, `turn`, `kx`, `ky`), bends the net of its main piece point by point (`put`) and sets the other pieces (`bits`), each
// with its own timing. What moves when: design/parts/reelsRigs.ts.
import type { Sym } from "../../../design/parts/reels";
import { actLook, type Track } from "../../../design/parts/reelsRigs";
import { clamp01, lerp, smooth, TAU } from "../../../fx/curves";
import { swing, track } from "../track";

const A = actLook;
/** a piece beside the main one: how far it is moved, turned, drawn out about its own point, how much of it is seen */
export interface Bit { x: number; y: number; turn: number; kx: number; ky: number; a: number }
/** the places of the pieces: under the main one, over it */
export const LOW = 4, TOP = 3;
const end = (k: Track): number => k[k.length - 1][1];
/** how the last pose of a thing goes over into the first one of its next act */
const AGAIN = 0.14; // not-look: s, too short to be seen as a move

export class Pose {
  /** where `put` has put the point */
  x = 0;
  y = 0;
  mx = 0;
  my = 0;
  turn = 0;
  kx = 1;
  ky = 1;
  /** how much of its own light it gives now; is it upside down */
  glow = 0;
  upside = false;
  /** how wide its main piece is seen beside the rest of it: it turns round something */
  wide = 1;
  /** how much of the shadow it has at rest it still throws: its pieces are gathered, or up in the air */
  cast = 1;
  /** it acts: what is not seen of it at rest may be seen */
  moved = false;
  readonly bits: Bit[] = Array.from({ length: LOW + TOP }, () => ({ x: 0, y: 0, turn: 0, kx: 1, ky: 1, a: 1 }));
  private id: Sym = "seven";
  private live = 0;
  private a = 0;
  private b = 0;
  private c = 0;
  private d = 0;
  /** how much of its last pose is still in it as it begins once more */
  private late = 0;
  /** it has done its act before: the hat stands on its crown already */
  private risen = false;
  /** at rest: its trick, not its small move */
  private bold = false;
  private begin(id: Sym, live: number): void {
    this.id = id;
    this.live = live;
    this.moved = live > 0;
    this.mx = this.my = this.turn = this.a = this.b = this.c = this.d = this.glow = this.late = 0;
    this.kx = this.ky = this.wide = this.cast = 1;
    this.upside = false;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      b.x = b.y = b.turn = 0;
      b.kx = b.ky = b.a = 1;
    }
  }
  /** `t`: s since it began to live; `live`: how much of its act there is, 0..1; `again`: it has done its act before */
  set(id: Sym, t: number, live: number, again = false): void {
    this.begin(id, live);
    this.bold = false;
    this.risen = again;
    if (again) this.late = 1 - smooth(0, AGAIN, t);
    const s = A[id].win.s;
    if (t < s) this.act(Math.max(0, t), true);
    else this.loop(t - s);
  }
  /** at rest: `t` s since it began to stir; `bold`: it does its trick */
  stir(id: Sym, t: number, bold = false): void {
    this.begin(id, 1);
    this.bold = bold;
    this.risen = false;
    this.act(t, false);
  }
  /** a value of the act */
  private of(keys: Track, t: number): number {
    return track(keys, t) + this.late * (end(keys) - keys[0][1]);
  }
  private act(t: number, won: boolean): void {
    switch (this.id) {
      case "hat": return this.hat(t, won);
      case "seven": return this.seven(t, won);
      case "cards": return this.cards(t, won);
      case "orb": return this.orb(t, won);
      case "horse": return this.horse(t, won);
      case "watch": return this.watch(t, won);
      case "heart": return this.heart(t, won);
      case "jester": return this.jester(t, won);
    }
  }
  /** `t`: s since the act was over */
  private loop(t: number): void {
    const L = A[this.id].loop, q = (t / L.s) % 1, w = q * TAU, soft = smooth(0, L.s / 2, t);
    switch (this.id) {
      case "hat": return this.rock(w, soft);
      case "seven": return this.slam(q, t);
      case "cards": return this.wave(q, soft);
      case "orb": return this.hover(t, w);
      case "horse": return this.gallop(w, soft);
      case "watch": return this.tick(t, w, soft);
      case "heart": return this.throb(q, t);
      case "jester": return this.bob(w, soft);
    }
  }
  /** a point of the main piece (units from the middle of the symbol) as the act bends it: into `x`, `y` */
  put(x: number, y: number): void {
    this.x = x;
    this.y = y;
    if (this.live <= 0) return;
    switch (this.id) {
      case "seven":
        this.x += this.a * (A.seven.foot - y);
        return;
      case "cards":
        this.y += this.a;
        const over = A.cards.mid[0] + (A.cards.mid[1] - y) * A.cards.lean; // not-look: its own axis at this height
        this.x = over + (x - over) * (1 - this.d) + this.b * Math.sin((y - this.c) / A.cards.foot) * clamp01((A.cards.foot - y) / A.cards.foot);
        return;
      case "orb": {
        const [mx, my] = A.orb.mid;
        this.x = mx + (x - mx) * (1 + this.a);
        this.y = my + (y - my) * (1 + this.a) + this.b;
        return;
      }
      case "horse": return this.ride(x, y);
      case "watch": {
        // the chain comes after
        const [hx, hy] = A.watch.hub, R = A.watch.chain, far = x > hx && y > hy ? smooth(R.from, R.to, Math.hypot(x - hx, y - hy)) : 0;
        this.x += this.a * R.k * far;
        this.y -= (this.a * R.k * far) / 2;
        return;
      }
      case "heart": return this.beat(x, y);
      case "jester": return this.cap(x, y);
      default:
    }
  }
  /** it is pressed on its feet, `foot` units under its middle, by `p`, and gets as much wider */
  private press(p: number, foot: number, wide: number): void {
    const k = lerp(1, p, this.live);
    this.ky = k;
    this.kx = 1 + (1 - k) * wide;
    this.my += foot * (1 - k);
  }

  // ---- the hat: tips itself; or turns over in the air, slams down on its crown, and the cards shoot out of it ----
  private hat(t: number, won: boolean): void {
    const H = A.hat, L = won ? H.win : this.bold ? H.more : H.rest;
    this.press(track(L.press, t), H.foot, H.wide);
    this.my -= H.hop * track(L.up, t) * this.live;
    this.turn = track(L.turn, t) * this.live;
    if (!won && !this.bold) return this.deal(0, 0, 0);
    // done before, it stands on its crown already: a whole turn more
    const over = track(L.flip, t), c = Math.cos((this.risen ? 1 + 2 * over : over) * Math.PI);
    this.upside = c < 0;
    this.ky *= Math.max(H.thin, Math.abs(c));
    this.deal(this.of(L.rise, t), track(L.glow, t), 0);
  }
  /** the cards of the hat stand `up` high, 1: as they stay */
  private deal(up: number, glow: number, w: number): void {
    const H = A.hat, on = this.upside ? 1 : 0;
    this.bits[0].a = on;
    this.glow = glow * on;
    if (on) {
      this.kx *= H.least;
      this.ky *= H.least;
      this.my += H.foot * (1 - H.least);
    }
    for (let i = 0; i < H.cards.length; i++) {
      const [dx, dy, lean] = H.cards[i], b = this.bits[i + 1], k = Math.max(0, up);
      b.a = on && k > 0 ? 1 : 0;
      b.x = dx * k;
      b.y = -dy * k;
      b.turn = lean * k + H.loop.sway * w * Math.sin(i + 1);
    }
  }
  private rock(w: number, soft: number): void {
    const H = A.hat, L = H.loop, s = Math.sin(w);
    this.upside = true;
    this.turn = L.rock * s * soft * this.live;
    this.press(1 - (L.rock / 2) * Math.cos(2 * w) * soft, H.foot, H.wide);
    this.deal(1 + (L.bob / H.hop) * Math.sin(w - 1) * soft, 0.5 + 0.3 * Math.cos(w) * soft, soft * Math.sin(w - 1)); // not-look: a part of the turn late; the light as it was, and its breath
  }

  // ---- the seven: draws itself up; or leaps and slams, and the blow runs up it like a jelly ----
  private seven(t: number, won: boolean): void {
    const S = A.seven, L = won ? S.win : this.bold ? S.more : S.rest;
    this.press(track(L.press, t), S.foot, S.wide);
    this.my -= S.hop * track(L.up, t) * this.live;
    this.turn = track(L.turn, t) * this.live;
    this.a = S.jelly * swing(t - L.hit, S.hz, S.damp) * this.live * (won ? 1 : 0.4); // not-look: at rest it only trembles
    this.bits[LOW].turn = track(L.spin, t) * this.live;
    // its trick: it turns round like a coin, and is a seven from both sides
    if (this.bold && !won) this.kx *= Math.max(S.thin, Math.abs(Math.cos(track(S.more.whirl, t) * TAU)));
    this.lean();
  }
  /** its gear stays on it as it bends */
  private lean(): void {
    this.bits[LOW].x = this.a * (A.seven.foot - A.seven.gear);
  }
  private slam(q: number, t: number): void {
    const S = A.seven, L = S.loop, W = S.win, u = q * L.s, at = L.at * L.s;
    // the same leap, lower
    const k = u * (W.hit / at);
    this.press(1 + (track(W.press, u < at ? k : W.hit + u - at) - 1) * L.hop, S.foot, S.wide);
    this.my -= S.hop * L.hop * track(W.up, k) * this.live;
    this.turn = track(W.turn, k) * L.hop * this.live;
    this.a = S.jelly * L.hop * (u < at ? 0 : swing(u - at, S.hz, S.damp)) * this.live;
    this.bits[LOW].turn = L.spin * (t / L.s) * this.live;
    this.glow = u < at ? 0 : Math.exp(-(u - at) * S.damp);
    this.lean();
  }

  // ---- the cards: shut, then open one after another; won, they turn over in a wave and the middle one jumps ----
  private cards(t: number, won: boolean): void {
    const C = A.cards, L = won ? C.win : this.bold ? C.more : C.rest;
    this.spread(this.of(L.open, t), this.of(L.open, Math.max(0, t - C.lag)));
    this.a = C.hop * track(L.hop, t) * this.live;
    this.turn = -C.tilt * track(L.open, t) * this.live;
    this.b = C.ripple * swing(t - L.hit, TAU * 3, 4) * this.live; // not-look: as a card shivers
    this.over(track(L.flip, t), track(L.flip, t - C.wave), track(L.flip, t - 2 * C.wave));
    this.cast = (clamp01(1 - track(L.open, t)) * (Math.abs(this.bits[0].kx) + Math.abs(1 - this.d) + Math.abs(this.bits[1].kx))) / 3; // not-look: three cards
  }
  /** how far the left and the right card are shut (1) or thrown open (below 0) */
  private spread(l: number, r: number): void {
    const { shut, wide } = A.cards;
    this.bits[0].turn = (l > 0 ? shut[0] : wide[0]) * l * this.live;
    this.bits[1].turn = (r > 0 ? shut[1] * r : -wide[1] * r) * this.live;
  }
  /** how far each has turned over, 1: round */
  private over(l: number, mid: number, r: number): void {
    this.bits[0].kx = Math.cos(TAU * l * this.live);
    this.d = 1 - Math.cos(TAU * mid * this.live);
    this.bits[1].kx = Math.cos(TAU * r * this.live);
  }
  private wave(q: number, soft: number): void {
    const C = A.cards, L = C.loop, w = q * TAU, open = end(C.win.open), k = L.wave * soft;
    this.spread(open + k * Math.sin(w), open - k * Math.sin(w));
    this.over(0, track(L.flip, q), 0);
    this.a = C.hop * track(L.hop, q) * this.live;
    this.turn = C.tilt * Math.sin(w - 1) * soft * this.live;
    this.b = C.ripple * 0.5 * Math.sin(w - 2) * soft * this.live;
  }

  // ---- the ball: its mist turns and glows, it leaves its claws ----
  private orb(t: number, won: boolean): void {
    const L = won ? A.orb.win : this.bold ? A.orb.more : A.orb.rest;
    this.fog(track(L.spin, t), this.of(L.swell, t), this.of(L.up, t), this.of(L.glow, t));
    if (won) this.mx = A.orb.tremble.a * track(A.orb.win.shake, t) * Math.sin(t * A.orb.tremble.hz) * this.live;
  }
  private fog(spin: number, swell: number, up: number, glow: number): void {
    const O = A.orb, mist = this.bits[LOW], gloss = this.bits[LOW + 1];
    this.a = swell * this.live;
    this.b = -O.float * up * this.live;
    this.glow = glow * this.live;
    mist.y = gloss.y = this.b;
    mist.turn = spin * this.live;
    mist.kx = mist.ky = gloss.kx = gloss.ky = 1 + this.a;
  }
  private hover(t: number, w: number): void {
    const O = A.orb, W = O.win, L = O.loop, breath = Math.sin(w);
    this.fog(end(W.spin) + (L.spin * t) / L.s, end(W.swell), 1 + (L.bob / O.float) * breath, end(W.glow) * (1 + L.breath * breath));
  }

  // ---- the horse: gallops up and down its pole; or rears, leaps and whirls round it ----
  private horse(t: number, won: boolean): void {
    const H = A.horse, L = won ? H.win : this.bold ? H.more : H.rest;
    this.a = -H.rise * track(L.up, t) * this.live;
    this.b = track(L.rock, t) * this.live;
    this.c = track(L.rock, Math.max(0, t - 0.08)) * (1 / 0.11) * this.live; // not-look: the legs and the tail come after; a rock of the loop is one stride
    this.whirl(track(L.whirl, t) * TAU);
    this.cast = clamp01(1 - track(L.up, t));
  }
  private whirl(w: number): void {
    // edge on it is not a thread of torn pixels
    const c = Math.cos(w * this.live);
    this.wide = Math.max(A.horse.thin, Math.abs(c));
    this.d = 1 - (c < 0 ? -this.wide : this.wide);
    // on the far side of its pole the pole is before it
    this.bits[LOW].a = Math.sin(w) > 0 ? 1 : 0;
    this.glow = this.d / 2;
  }
  private gallop(w: number, soft: number): void {
    const H = A.horse, L = H.loop;
    this.a = -H.rise * L.rise * ((1 - Math.cos(w)) / 2) * this.live;
    this.b = -L.rock * Math.sin(w) * soft * this.live;
    this.c = -Math.sin(w - 1) * soft * this.live; // not-look: a part of the turn late
    this.whirl(0);
  }
  private ride(x: number, y: number): void {
    const H = A.horse, leg = smooth(H.legY, 3 * H.legY, y), tail = smooth(H.tailX, 2 * H.tailX, x) * (1 - leg), head = smooth(H.nod[0] / 2, 2 * H.nod[0], x) * smooth(0, H.nod[1], y);
    const bx = x + this.c * H.legs * leg * Math.max(-1, Math.min(1, (x - H.pole) / H.split)), by = y + this.c * H.tail * tail - this.c * H.head * head, across = bx - H.pole - by * this.b;
    this.x = H.pole + across * (1 - this.d);
    this.y = by + (bx - H.pole) * this.b + this.a;
  }

  // ---- the watch: its hands jump and it swings on its bow; or the hands race to twelve and it rings and leaps ----
  private watch(t: number, won: boolean): void {
    const W = A.watch, L = won ? W.win : this.bold ? W.more : W.rest, p = track(L.press, t), race = track(L.race, t), back = this.late * end(L.race), jumps = L.jumps.length;
    this.hang(track(L.swing, t) * this.live, track(L.swing, Math.max(0, t - W.chain.lag)) * this.live);
    if (won) this.my -= W.hop * track(W.win.up, t) * this.live;
    this.kx = this.ky = lerp(1, p, this.live);
    let long = 0;
    for (let i = 0; i < jumps; i++) long += (TAU / jumps) * this.jump(t - L.jumps[i]);
    // begun once more they go back from twelve the short way
    // its trick: time runs away with it, and comes back
    const gone = this.bold && !won ? track(W.more.gone, t) * TAU : 0;
    this.hands(gone + race * (W.stop.short + W.turns[1] * TAU) + back * W.stop.short, 3 * gone + long + race * (W.stop.long + W.turns[0] * TAU) + back * W.stop.long); // not-look: whole turns, so that both end where they stood
    this.glow = this.of(L.glow, t);
  }
  /** a hand goes on at once, a little past its place, and trembles there */
  private jump(t: number): number {
    const J = A.watch.jump;
    return t <= 0 ? 0 : clamp01(t / J.s) + J.over * swing(t - J.s, J.hz, J.damp) * (1 / 3);
  }
  private hands(short: number, long: number): void {
    this.bits[LOW].turn = short * this.live;
    this.bits[LOW + 1].turn = long * this.live;
  }
  /** it hangs `a` rad aside, and did `was` a moment ago */
  private hang(a: number, was: number): void {
    const [x, y] = A.watch.bow, c = Math.cos(a), s = Math.sin(a);
    this.turn = a;
    this.a = a - was;
    this.mx = x - (x * c - y * s);
    this.my = y - (x * s + y * c);
  }
  private tick(t: number, w: number, soft: number): void {
    const W = A.watch, L = W.loop, one = L.s / L.ticks, n = Math.floor(t / one);
    this.hang(L.swing * Math.sin(w) * soft * this.live, L.swing * Math.sin(w - (W.chain.lag / L.s) * TAU) * soft * this.live);
    this.hands(W.stop.short, W.stop.long + (TAU / 12) * (n + this.jump(t - n * one))); // not-look: a minute's hand from hour to hour
    this.glow = end(W.win.glow);
  }

  // ---- the heart: lub-dub; its gear and its key turn; won, it hops with its beats and leaps with its clap ----
  private heart(t: number, won: boolean): void {
    const H = A.heart, L = won ? H.win : this.bold ? H.more : H.rest;
    if (won) {
      this.press(track(H.win.press, t), H.foot, H.wide);
      this.my -= H.hop * track(H.win.up, t) * this.live;
      this.turn = track(H.win.turn, t) * this.live;
    }
    this.pulse(track(L.beat, t), track(L.gear, t), track(L.key, t), this.of(L.glow, t));
  }
  private pulse(k: number, gear: number, key: number, glow: number): void {
    const H = A.heart, wheel = this.bits[LOW], b = this.bits[0];
    this.a = k * this.live;
    this.glow = glow * this.live;
    wheel.turn = gear * this.live;
    wheel.kx = wheel.ky = 1 + this.a * 1.3; // not-look: what is in the middle comes nearest
    b.kx = Math.cos(key * H.key * this.live);
    // it is pushed out along itself
    b.x = this.a * H.r * H.push[0];
    b.y = this.a * H.r * H.push[1];
  }
  private beat(x: number, y: number): void {
    const [mx, my] = A.heart.mid, dx = x - mx, dy = y - my, r = Math.hypot(dx, dy) / A.heart.r, k = 1 + this.a * (1.3 - 0.45 * r); // not-look: it swells from the middle
    this.x = mx + dx * k;
    this.y = my + dy * k;
  }
  private throb(q: number, t: number): void {
    const L = A.heart.loop, W = A.heart.win, b = track(L.beat, q * L.s);
    this.my -= A.heart.hop * track(L.up, q * L.s) * this.live;
    this.turn = L.rock * Math.sin(((t / L.s) % 2) * Math.PI) * this.live; // not-look: this way in one loop, that way in the next
    this.pulse(b, end(W.gear) + (L.gear * t) / L.s, end(W.key) + smooth(0, 1, (t / L.s) % 1) + Math.floor(t / L.s), 0.3 + 4 * Math.max(0, b)); // not-look: its light beats with it
  }

  // ---- the jester: its head nods in the collar, its horns come after; or it sinks, holds its breath and flies out on a spring; it winks ----
  private jester(t: number, won: boolean): void {
    const J = A.jester, L = won ? J.win : this.bold ? J.more : J.rest, shake = track(L.shake, t), was = Math.max(0, t - 0.07); // not-look: the horns come so much later
    this.spring(this.of(L.spring, t), track(L.lean, t), track(L.lean, was), this.of(L.spring, was));
    this.mx = J.tremble.a * shake * Math.sin(t * J.tremble.hz) * this.live;
    this.wink(track(L.wink, t) > 0.5); // not-look: shut or not
  }
  /** `k`: how long the spring is now; `lean`: how far it leans; how both were a moment ago */
  private spring(k: number, lean: number, wasLean: number, was: number): void {
    const J = A.jester, coil = this.bits[1], on = this.live;
    this.a = lerp(1, k, on);
    this.cast = clamp01(this.a);
    this.b = lean * on;
    this.c = wasLean * on;
    this.d = (k - was) * on;
    coil.ky = Math.max(0.05, this.a); // not-look: a spring pressed flat
    coil.turn = this.b;
    // its collar feels it
    this.press(1 - 0.05 * (this.a - 1), J.box, 1); // not-look: a little
  }
  /** the eyelid lies on the bent face */
  private wink(shut: boolean): void {
    const [x, y] = A.jester.wink, lid = this.bits[LOW];
    lid.a = shut ? 1 : 0;
    if (!shut) return;
    this.cap(x, y);
    lid.x = this.x - x;
    lid.y = this.y - y;
    lid.turn = this.b;
    lid.kx = lid.ky = lerp(A.jester.least, 1, clamp01(this.a / 0.7)); // not-look: as the cap
  }
  private cap(x: number, y: number): void {
    const J = A.jester, H = J.horns, [cx, cy] = J.coil, small = lerp(J.least, 1, clamp01(this.a / 0.7)); // not-look: from here on it fits
    const hx = x - H.at[0], hy = y - H.at[1], far = clamp01((Math.hypot(hx, hy) - H.from) / H.reach), side = Math.max(-1, Math.min(1, hx / H.reach));
    // the horns hang back: they turn after the hoop, and are left behind as it flies up
    const turn = lerp(this.b, this.c, far) + (this.c - this.b) * far * H.k, px = H.at[0] + hx * small, py = H.at[1] + hy * small + this.d * H.k * J.long * far * (0.5 + 0.5 * Math.abs(side));
    const up = J.long * (this.a - 1), dx = px - cx, dy = py - cy - up, c = Math.cos(turn), s = Math.sin(turn);
    this.x = cx + dx * c - dy * s;
    this.y = cy + dx * s + dy * c;
  }
  private bob(w: number, soft: number): void {
    const J = A.jester, L = J.loop, was = w - 0.7, stay = end(J.win.spring); // not-look: the horns come so much later
    this.spring(stay + L.spring * Math.sin(2 * w) * soft, L.lean * Math.sin(w) * soft, L.lean * Math.sin(was) * soft, stay + L.spring * Math.sin(2 * was) * soft);
    const q = w / TAU;
    this.wink(q > L.wink[0] && q < L.wink[1]);
  }
}
/** what it does at rest, its small move or its trick */
export const restOf = (id: Sym, bold: boolean): { readonly s: number; readonly hit: number } => (bold ? A[id].more : A[id].rest);
/** the small blows before the one of the act: the heart beats twice before it claps */
const EARLY = A.heart.win.early;
/** which of its blows is the one of the act */
export const main = (id: Sym): number => (id === "heart" ? EARLY.length : 0) + 1;
/** how many blows of its act there have been, `t` s after it began to live: the one of the act, then one a loop */
export function blows(id: Sym, t: number): number {
  const { win, loop } = A[id], act = main(id);
  if (t >= win.hit) return t < win.s ? act : act + Math.floor((t - win.s) / loop.s - loop.at + 1);
  let n = 0;
  if (act > 1) for (let i = 0; i < EARLY.length; i++) if (t >= EARLY[i]) n++;
  return n;
}
