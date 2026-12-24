// The works of the clockwork of «Завод»: every part of it is a sprite of its own over a shadow of its own. What a tap does to them depends on how far it is wound
// (`beat`, the taps it holds), not on the time, so a slow finger sees the same as a quick one. Every tap turns the key, the great gear follows it by a tooth, the
// dial clicks open and shut (`gaps`, over the places of the parts), what lies under the finger jumps loose (`loose`), and the part that this tap changes makes the one great move. At two of
// the taps the whole dial is thrown open. In the storm its parts scatter over the screen and spring off its edges, and come home one by one, quicker and quicker, the key last; a tap drives the next one in.
// Nothing is made after the constructor.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { type Clap, worksLook } from "../../design/parts/reelsWorks";
import { approach, bell, clamp01, D2R, inCubic, lerp, mixTint, mod, outCubic, outQuad, ring, smooth, TAU } from "../../fx/curves";
import { part, spr } from "./parts";
import { A, fold, folded, K, type Kind, Part, R, smear, X } from "./windPart";

const L = worksLook, G = L.gear, T = L.taps, F = L.fling, C = L.clap, M = L.move, Q = L.squash, D = L.land, P = L.lamps, U = L.quarter, J = L.loose, Y = L.lean, FOUR = 4, TOOTH = TAU / G.teeth, UP = -TAU / 4;
export type Mood = "wind" | "breath" | "storm";
/** what the hand feels of the parts that come home in a frame: a small one, a quarter of the dial, the screws */
export const CLACK = { none: 0, small: 1, half: 2, screws: 3 } as const;

export class Works extends Container {
  /** what of it is light, for the layer of the lights: the lamps' own, the light that runs round the rim, the glint */
  readonly shine: Sprite[] = [];
  /** where parts have struck in this frame, from the middle, and how hard (0: only sparks; 1: the key, the last of them); read by its owner */
  readonly hitX = new Float32Array(L.hits);
  readonly hitY = new Float32Array(L.hits);
  readonly hitK = new Float32Array(L.hits);
  /** and how many sparks fly off it */
  readonly hitN = new Float32Array(L.hits);
  hits = 0;
  /** the heaviest part that has come home in this frame (CLACK) */
  clack: number = CLACK.none;
  /** the seams of the dial (rad) that throw out dust in this frame */
  readonly seams = new Float32Array(L.hits);
  seamN = 0;
  /** what all of it feels in this frame: the speed its size takes; the key has been turned to its end */
  feel = 0;
  locked = false;
  /** how far the dial is open, for what burns round it */
  open = 0;
  /** the edges of the screen from its middle, in its own units: the side, the counter's foot, the console: the parts of the burst spring off them */
  side = Infinity;
  roof = Infinity;
  floor = Infinity;
  /** it leans to the finger (-1..1 and a little more): the higher a part lies the more it gives */
  leanX = 0;
  leanY = 0;
  /** how hard it burns round it: a shadow does not lie on fire */
  blaze = 0;
  private readonly parts: Part[] = [];
  private readonly ghosts: Sprite[] = [];
  private readonly quarters: Part[];
  private readonly screws: Part[];
  private readonly pinions: Part[];
  private readonly gear: Part;
  private readonly pawl: Part;
  private readonly spring: Part;
  private readonly stone: Part;
  private readonly key: Part;
  private readonly shank = spr("rl_wd_shank");
  /** the ruby tooth of the great gear */
  private readonly tooth = spr("rl_wd_stone");
  private readonly plate = spr("rl_wd_plate");
  private plateK = 1;
  private plateV = 0;
  private readonly paper: Sprite;
  private readonly lamps: Sprite[] = [];
  private readonly glows: Sprite[] = [];
  private readonly lit = new Float32Array(T.all);
  /** a lamp that burns, one that is out: its glass; which of them are out */
  private readonly burning = part("rl_wd_lamp");
  private readonly dim = part("rl_wd_dim");
  private readonly dead = new Uint8Array(T.all).fill(1);
  private readonly popT = new Float32Array(T.all).fill(1);
  /** as they are painted now: a colour is mixed only when it changes; the great gear's too */
  private readonly seen = new Float32Array(T.all).fill(-1);
  private hot = -1;
  /** how many burn; it goes with them */
  private lamped = 0;
  private readonly flare = spr("rl_glow");
  private flareT = 1;
  private readonly star = spr("rl_vd_burst");
  private starT = 1;
  private readonly sheens = [spr("rl_glow"), spr("rl_glow")] as const;
  private sheenT = 1;
  private readonly glint = spr("rl_twinkle");
  /** the great gear: where it is to be, where it is, how fast; the teeth it still owes the key, since when */
  private goal = 0;
  private turn = 0;
  private v = 0;
  private owed = 0;
  private owedT = 0;
  private beat = 0;
  private mood: Mood = "wind";
  private t = 0;
  private clock = 0;
  private tickT = 0;
  private pokeT = -1;
  /** since the last tap; how far the key has slipped back */
  private idle = 0;
  private slip = 0;
  private glintT = 0;
  private glintOn: Part;
  private shutting = false;
  /** the dial thrown open: how far now, how far it was and is to be, since when (-1: shut), how */
  private gap = 0;
  private gapFrom = 0;
  private gapTo = 0;
  private gapT = -1;
  private how: Clap = C.click;
  /** the same for each quarter, one after another; how many of them have slammed; how quickly the finger drums (1: slowly) */
  private readonly gaps = new Float32Array(FOUR);
  private slammed = 0;
  private pace = 1;
  /** what the taps have knocked loose: the four quarters, the four screws: how far each has jumped out, how fast; which way it turns with that */
  private readonly loose = new Float32Array(2 * FOUR);
  private readonly looseV = new Float32Array(2 * FOUR);
  private hand = 1;
  /** how hard it all rattles since the last tap, units */
  private rattle = 0;
  /** the clock of the burst: it all but stops for the blow, floats, goes on */
  private tau = 0;
  /** all stands still for so long */
  private stop = 0;
  private sucked = false;
  private turned = false;
  private turnT = 0;

  constructor() {
    super({ label: "windWorks" });
    const S = L.shade, ghost = "ghost", tint = L.tint;
    const put = (art: ArtName, kind: Kind, i: number): Part => {
      const p = new Part(spr(art), spr(art), kind, i);
      p.shade.tint = S.color;
      p.shade.label = ghost;
      this.parts.push(p);
      return p;
    };
    const lay = (...all: readonly Part[]): void => {
      for (const p of all) this.addChild(p.shade);
      for (const p of all) this.addChild(p.s2d);
    };
    const paper = (this.paper = spr("rl_wd_plate", S.dial.x, S.dial.y, S.dial.k)), { plate } = this, trail = new Container({ label: ghost }), lamps = new Container({ label: ghost });
    paper.tint = S.color;
    paper.label = this.flare.label = this.star.label = this.shank.label = ghost;
    plate.tint = tint.plate;
    this.addChild(paper, plate, trail);
    for (let i = 0; i < L.ghost.n; i++) {
      const g = spr("rl_wd_screw");
      g.visible = false;
      this.ghosts.push(g);
      trail.addChild(g);
    }
    this.pinions = L.pinions.map((o, i) => put(o.art, "pinion", i));
    this.gear = put("rl_wd_cog", "gear", 0);
    this.quarters = [0, 1, 2, 3].map((i) => put("rl_wd_quarter", "quarter", i));
    this.screws = [0, 1, 2, 3].map((i) => put("rl_wd_screw", "screw", i));
    this.pawl = put("rl_wd_pawl", "pawl", 0);
    this.pawl.s2d.anchor.x = this.pawl.shade.anchor.x = L.pawl.axle;
    this.spring = put("rl_wd_spring", "spring", 0);
    this.stone = put("rl_wd_stone", "stone", 0);
    this.key = put("rl_wd_key", "key", 0);
    lay(...this.pinions);
    lay(this.gear);
    this.addChild(this.tooth);
    lay(...this.quarters);
    this.addChild(lamps);
    lay(...this.screws, this.pawl);
    lay(this.spring);
    lay(this.stone);
    // the light of the last blow lies behind the key: it never hides it
    this.flare.tint = D.flare.color;
    this.star.tint = D.flare.color;
    this.shank.anchor.y = 1; // not-look: it turns about its lower end
    this.addChild(this.flare, this.star, this.shank);
    lay(this.key);
    for (const p of [...this.pinions, this.pawl]) p.s2d.tint = tint.small;
    for (let i = 0; i < T.all; i++) {
      const s = spr("rl_wd_dim"), g = spr("rl_glow");
      this.lamps.push(s);
      this.glows.push(g);
      lamps.addChild(s);
    }
    this.glintOn = this.stone;
    this.shine.push(...this.glows, ...this.sheens, this.glint);
    this.fresh();
  }
  /** it is thrown in: unwound, its parts still on their way to their places */
  fresh(): void {
    this.mood = "wind";
    this.beat = this.goal = this.turn = this.v = this.t = this.tickT = this.hits = this.seamN = this.open = this.gap = this.stop = this.idle = this.slip = this.owed = this.leanX = this.leanY = this.rattle = this.tau = this.plateV = this.lampT = 0;
    this.plateK = this.pace = 1;
    this.loose.fill(0);
    this.looseV.fill(0);
    this.gaps.fill(0);
    this.gapped = false;
    this.pokeT = this.gapT = -1;
    this.flareT = this.sheenT = this.starT = 1;
    this.shutting = this.sucked = this.turned = this.locked = false;
    this.lit.fill(0);
    this.popT.fill(1);
    this.key.goal[R] = 0;
    this.pose(false);
    for (const p of this.parts) p.jump();
    for (const q of this.quarters) {
      q.at[X] += L.enter.quarter;
      q.go(M.enter);
    }
    for (const s of this.screws) {
      s.at[X] = L.enter.screw;
      s.go(M.enter);
    }
  }
  /** the dial opens and slams shut; again in the middle of it: from where it is, and a click does not cut a great one short */
  private clap(how: Clap): void {
    const to = lerp(how.far[0], how.far[1], Math.min(1, this.beat / T.all));
    this.stop = 0;
    if (this.gapT >= 0 && this.how.off > 0 && how === C.click) return;
    this.gapFrom = Math.max(this.gap, to * how.first);
    this.gapTo = Math.max(to, this.gapFrom);
    this.gap = this.gapFrom;
    this.gapT = -C.wait;
    this.gapped = true;
    this.slammed = 0;
    this.how = how;
  }
  /** a finger strikes the way (dx, dy) from the middle, `r` units out: the part under it jumps out farthest, the more it is wound (`h`) */
  knock(dx: number, dy: number, r: number, h: number): void {
    const edge = clamp01(r / J.reach), v = lerp(J.v[0], J.v[1], h);
    this.hand = dx > 0 ? 1 : -1;
    this.rattle = lerp(J.rattle.tap[0], J.rattle.tap[1], h);
    for (let i = 0; i < this.loose.length; i++) {
      const a = (i < FOUR ? 0 : L.screw.a) + this.seat(i % FOUR), w = Math.max(0, Math.cos(a) * dx + Math.sin(a) * dy) ** 2;
      this.looseV[i] = Math.max(this.looseV[i], v * Math.max(J.least, lerp(J.mid, w, edge)) * (i < FOUR ? 1 : J.screw));
    }
  }
  /** a tap at (x, y) from the middle while the parts are out: it drives the next one home, the key once all the others lie; too soon for that, it spins the one under the finger */
  drive(x: number, y: number): void {
    const Z = F.drive;
    if (!this.out) return;
    let one: Part | null = null, best = Infinity, flying = false;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      flying ||= p.kind !== "key" && (!p.home || p.mt >= 0);
      if (p.home || p.kind === "key" || !p.way) continue;
      const d = this.t < Z.from ? Math.hypot(Math.cos(p.at[A]) * p.at[X] - x, Math.sin(p.at[A]) * p.at[X] - y) : p.back;
      if (d < best) {
        best = d;
        one = p;
      }
    }
    if (!one && !flying && !this.key.home) one = this.key;
    if (!one) return;
    if (this.t < Z.from) {
      one.spin += Math.sign(one.spin) * Z.spin;
      this.spark(Math.cos(one.at[A]) * one.at[X], Math.sin(one.at[A]) * one.at[X], Z.flash, D.edge.n);
    } else {
      one.hard = Z.k;
      one.back = Math.min(one.back, this.t + this.homeward(one).s);
    }
  }
  /** a tap: the key is turned, the gear follows, the pawl jumps, the dial clicks; `n` of them came while it was thrown in */
  tap(n = 1): void {
    const { key } = this, Z = L.key;
    // drummed quickly, the dial opens and shuts quicker: every tap is a stroke of its own
    this.pace = Math.max(C.least, Math.min(1, this.idle / C.beat));
    this.idle = 0;
    // nothing disturbs the breath, nor the parts on their way home
    if (this.mood === "breath" || (this.mood === "storm" && !this.turned)) return;
    this.clap(C.click);
    if (this.mood === "storm") return;
    key.at[R] -= this.slip;
    key.was[R] -= this.slip;
    this.slip = 0;
    if (this.pokeT >= 0) key.goal[R] -= L.poke.turn;
    this.pokeT = -1;
    key.goal[R] += Z.turn * n;
    key.v[R] += Z.kick;
    this.pawl.v[R] += L.pawl.kick;
    if (!this.owed) this.owedT = 0;
    this.owed += L.tap.teeth;
  }
  /** the glove shows how: the key is turned as for a tap, and slips back, for nobody holds it; the `nth` time the dial opens wider */
  poke(nth: number): void {
    if (this.pokeT >= 0) return;
    this.key.goal[R] += L.poke.turn;
    this.key.v[R] += L.key.kick;
    this.pawl.v[R] += L.pawl.kick;
    this.goal += TOOTH;
    this.pokeT = L.poke.s;
    this.clap(C.show[nth % C.show.length]);
  }
  /** it bursts from where it is */
  burst(): void {
    const { key } = this;
    this.mood = "storm";
    this.t = this.gap = this.stop = this.slip = this.owed = 0;
    this.gapT = -1;
    this.gapped = false;
    this.gaps.fill(0);
    this.turned = this.locked = false;
    this.pose(true);
    // the key falls in from over its bed as it lies: it is turned when it is in
    key.goal[A] = -UP;
    this.tau = this.rattle = 0;
    this.loose.fill(0);
    this.looseV.fill(0);
    for (const p of this.parts) {
      const w = F.parts[p.kind][p.i];
      p.from.set(p.at);
      p.home = false;
      p.mt = -1;
      p.hard = 1;
      p.way = w;
      p.back = w.at;
      p.aim = w.a * D2R + (Math.random() - 0.5) * F.luck;
      p.x0 = Math.cos(p.at[A]) * p.at[X];
      p.y0 = Math.sin(p.at[A]) * p.at[X];
      p.hops = p.tum = p.speed = 0;
      p.spin = w.w;
    }
    this.sheenT = 1;
  }
  /** it is to go: whatever is open shuts, the screws go in, the small gears under the great one; the key stays */
  shut(): void {
    this.shutting = this.turned = true;
    this.mood = "wind";
    this.beat = 0;
    this.ungap();
    this.pose(false);
    this.key.goal.set(this.key.at);
    this.key.goal[X] = 0;
    this.key.goal[K] = L.key.k;
    for (const p of this.parts) p.go(M.shut);
  }
  /** it stands there and no finger has touched it yet */
  get begs(): boolean {
    return this.mood === "wind" && !this.shutting && !this.beat;
  }
  /** in the storm: the key is in, all of it runs */
  get whole(): boolean {
    return this.turned;
  }
  /** its parts are out, or on their way home */
  get out(): boolean {
    return this.mood === "storm" && !this.turned;
  }
  private seat(i: number): number {
    return (i - 1) * (TAU / 4);
  }
  /** the goals: by the taps it holds, or all of it together and running (`whole`) */
  private pose(whole: boolean): void {
    const tight = this.mood === "breath" && this.sucked, b = whole || tight ? 0 : this.beat, S = L.screw, rest = U.rest[Math.min(b, T.all)];
    for (let i = 0; i < this.quarters.length; i++) {
      const { goal: g } = this.quarters[i];
      g[X] = U.x + rest;
      g[A] = this.seat(i);
      g[R] = i * (TAU / 4);
    }
    for (let i = 0; i < this.screws.length; i++) {
      const { goal: g } = this.screws[i], out = b >= T.screw + S.order[i];
      g[X] = S.x + rest + (out ? S.out : 0);
      g[A] = S.a + this.seat(i);
      g[R] = out ? -S.turns * TAU : 0;
      g[K] = out ? S.k : 1;
    }
    for (let i = 0; i < this.pinions.length; i++) {
      const { goal: g } = this.pinions[i], O = L.pinions[i], out = whole || b >= T.pinion + i;
      g[X] = out ? G.pitch * (1 + O.teeth / G.teeth) : L.hidden.x;
      g[A] = O.a;
      g[K] = out ? 1 : L.hidden.k;
    }
    const p = this.pawl.goal, w = this.spring.goal, Z = L.spring, steps = b < T.tight ? 0 : Math.min(b, T.all) - T.tight + 1;
    p[X] = L.pawl.x;
    p[A] = L.pawl.a;
    p[R] = L.pawl.rot;
    w[R] = -Z.turn * steps;
    w[K] = tight ? Z.tight : Z.k[Math.min(Z.k.length - 1, steps)];
    this.stone.goal[K] = tight || b < T.stone ? L.stone.low : b >= T.late ? L.stone.high : L.stone.up;
    this.key.goal[K] = L.key.k;
  }
  /** it holds `taps` now: what each new one sets off */
  private wind(taps: number): void {
    const now = Math.min(T.all, Math.floor(taps + 0.05)), was = this.beat; // not-look: the rounding of a share
    // it runs down a tap later than it was wound, so that a part does not flutter on the edge
    if (now > was) this.beat = now;
    else if (taps < was - 1.2) this.beat = was - 1; // not-look: as above
    else return;
    this.pose(false);
    if (this.beat < was) {
      // what comes loose last goes home first, with a blow; the key and the gear run back
      const p = this.changed(was);
      if (p) p.go(M.home, D.bite);
      this.key.goal[R] -= L.key.turn;
      this.goal -= TOOTH;
      this.pawl.v[R] += L.pawl.tick;
      return;
    }
    for (let b = was + 1; b <= now; b++) {
      const p = this.changed(b);
      if (p) p.go(p.kind === "screw" ? M.screw : p.kind === "pinion" ? M.pinion : M.rise, p.kind === "screw" ? 0 : D.bite);
      if (b === T.open || b === T.lock) this.clap(C.great[b === T.open ? 0 : 1]);
      if (b === T.lock) {
        this.spring.go(M.rise, D.bite);
        this.spring.v[K] += L.spring.coil;
      }
      this.late(b - T.late);
    }
  }
  /** the part that this tap sets loose, or puts in */
  private changed(b: number): Part | null {
    if (b < T.screw + this.screws.length) return this.screws[L.screw.order.indexOf((b - T.screw) as 0)]; // not-look: which of the four has this number
    if (b === T.stone) return this.stone;
    if (b >= T.pinion && b < T.pinion + this.pinions.length) return this.pinions[b - T.pinion];
    return b === T.tight ? this.spring : null;
  }
  /** the last taps: a blow of its own to each */
  private late(i: number): void {
    const E = L.late;
    if (i < 0 || i > E.last) return;
    if (i === 0) this.stone.go(M.rise, D.bite);
    else if (i === 1) {
      this.pawl.v[R] += E.pawl;
      this.pawl.v[K] += E.swell;
      this.strike(this.pawl, D.bite);
    } else if (i === 2) {
      this.goal += TOOTH * E.leap;
      for (const p of this.pinions) p.go(M.leap, D.bite);
    } else for (const p of this.screws) p.go(M.rise, D.screw);
  }
  private strike(p: Part, k: number): void {
    if (this.hits >= this.hitK.length) return;
    // a small gear strikes where it bites
    const x = p.kind === "pinion" ? G.pitch : p.at[X], i = this.hits++;
    this.hitX[i] = Math.cos(p.at[A]) * x;
    this.hitY[i] = Math.sin(p.at[A]) * x;
    this.hitK[i] = k;
    this.hitN[i] = D.sparks;
  }
  /** a flash at a place that is no part's bed: the edge of the screen */
  private spark(x: number, y: number, k: number, n: number): void {
    if (this.hits >= this.hitK.length) return;
    const i = this.hits++;
    this.hitX[i] = x;
    this.hitY[i] = y;
    this.hitK[i] = k;
    this.hitN[i] = n;
  }
  private seam(a: number): void {
    if (this.seamN < this.seams.length) this.seams[this.seamN++] = a;
  }
  /** a part is in its place: it is crushed, springs off, and all of it feels the blow */
  private struck(p: Part): void {
    if (p.kind === "screw") p.v[R] += D.wobble;
    if (!p.blow) return;
    this.strike(p, p.blow);
    if (this.mood === "storm") this.clack = Math.max(this.clack, p.kind === "quarter" ? CLACK.half : p.kind !== "screw" ? CLACK.small : p.i ? CLACK.none : CLACK.screws);
    p.sq = 0;
    p.sqK = p.kind === "key" ? Q.key : Q.part;
    this.feel += p.kind === "key" ? D.key : p.kind === "quarter" ? D.half : D.push;
    if (p.kind === "pinion") this.v -= D.recoil;
    else if (p.kind === "quarter") {
      p.v[X] += D.off;
      this.seam(p.at[A] + TAU / 8); // not-look: half of a quarter
      this.seam(p.at[A] - TAU / 8); // not-look: as above
      this.sheenT = 0;
      if (this.mood === "storm" && p.i === this.quarters.length - 1) this.tuck();
    } else if (p.kind === "key") {
      this.stop = D.stop;
      this.flareT = 0;
      for (const s of this.screws) this.seam(s.at[A]);
    }
  }
  /** the dial has shut over the small gears: they go in under the great one, what is left is round */
  private tuck(): void {
    for (const p of this.pinions) {
      p.goal[X] = L.hidden.x;
      p.goal[K] = L.hidden.k;
      p.go(M.tuck);
    }
  }
  /** a quarter of the dial slams shut, all four of them at once or one after another */
  private slam(i: number): void {
    const { how } = this, q = this.quarters[i];
    if (!how.off) return;
    this.feel += D.clap / FOUR;
    this.sheenT = 0;
    if (!q.home) return;
    q.sq = 0;
    q.sqK = Q.clap;
    q.v[X] += how.off;
    this.clack = Math.max(this.clack, CLACK.small);
    this.seam(this.screws[i].at[A]);
    this.strike(this.screws[i], 0);
    this.screws[i].v[R] += D.wobble;
  }
  /** what is thrown open sets out from where it is seen */
  private ungap(): void {
    for (let i = 0; i < FOUR; i++) {
      this.quarters[i].at[X] = this.quarters[i].was[X];
      this.screws[i].at[X] = this.screws[i].was[X];
    }
    this.loose.fill(0);
    this.looseV.fill(0);
    this.gapT = -1;
    this.gap = 0;
    this.gapped = false;
    this.gaps.fill(0);
  }
  private gapped = false;
  private gaped(dt: number): void {
    if (!this.gapped) return;
    const H = this.how;
    this.gapT += H.off ? dt : dt / this.pace;
    for (let i = 0; i < FOUR; i++) {
      const t = this.gapT - H.lag * i, u = (t - H.shutAt) / H.shutS;
      this.gaps[i] = u <= 0 ? lerp(this.gapFrom, this.gapTo, outQuad(t / H.openS)) : this.gapTo * (1 - clamp01(u) ** H.pow);
      if (u >= 1 && this.slammed === i) {
        this.slammed++;
        this.slam(i);
      }
    }
    // what lies in the middle goes by the first of them
    this.gap = this.gaps[0];
    if (this.slammed < FOUR) return;
    this.gapped = false;
    this.gapT = -1;
  }
  /** what the taps have knocked loose springs back; the rattle dies away to what it is wound to */
  private settle(dt: number, heat: number): void {
    const { loose, looseV } = this, Z = J.rattle;
    this.rattle = approach(this.rattle, this.mood === "wind" && !this.shutting ? Z.rest * heat * heat : 0, Z.rate, dt);
    for (let i = 0; i < loose.length; i++) {
      looseV[i] += (-loose[i] * J.stiff - looseV[i] * J.damp) * dt;
      loose[i] = Math.min(J.most, loose[i] + looseV[i] * dt);
    }
  }
  /** `taps`: how many it holds; `heat` 0..1: how hard it is strained */
  step(dt: number, mood: Mood, taps: number, heat: number): void {
    this.hits = this.seamN = this.feel = this.clack = 0;
    this.locked = false;
    this.clock += dt;
    if (!this.shutting && mood !== this.mood && mood !== "storm") {
      this.mood = mood;
      this.t = 0;
      if (mood === "breath") this.jam();
    }
    const storm = this.mood === "storm", breath = this.mood === "breath";
    // a hard blow stops the picture
    if (this.stop > 0) this.stop -= dt;
    else {
      this.t += dt;
      // the key jams, and for a moment nothing moves; then all is drawn in at once, and is still
      if (breath && !this.sucked && this.t >= L.breath.jam + L.breath.hold) this.suck();
      if (!breath || this.sucked || this.t < L.breath.jam + dt) this.move(dt, taps, storm, breath);
    }
    this.draw(dt, heat);
    if (!this.shutting) this.lampOn(dt, storm || breath ? T.all : Math.floor(taps + 0.05), storm || breath); // not-look: the rounding of a share
    this.light(dt, this.lamped);
    this.gleam(dt, heat);
  }
  /** a lamp burns when the light from the finger has come to it */
  private lampOn(dt: number, to: number, now: boolean): void {
    this.lampT = to > this.lamped ? this.lampT + dt : 0;
    if (to > this.lamped && !now && this.lampT < P.late) return;
    this.lamped = to;
    this.lampT = 0;
  }
  private lampT = 0;
  /** how many of its lamps burn; where the `i`th one is now, from its middle */
  get burn(): number {
    return this.lamped;
  }
  lampAt(i: number): Sprite {
    return this.lamps[i % T.all];
  }
  private move(dt: number, taps: number, storm: boolean, breath: boolean): void {
    if (!storm && !breath && !this.shutting) {
      this.wind(taps);
      this.pose(false);
      this.wait(dt);
    }
    if (storm) this.run(dt);
    this.gaped(dt);
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      p.sq += dt;
      if (!p.home) this.flung(p, this.flow);
      else if (p.mt >= 0 && p.fly(dt)) this.struck(p);
    }
    for (let left = Math.min(dt, 0.05); left > 0; left -= L.step) { // not-look: a long frame does not throw the springs
      const h = Math.min(left, L.step);
      this.settle(h, clamp01(taps / T.all));
      this.v = Math.min(G.fastest, this.v + ((this.goal - this.turn) * L.gearStiff - this.v * L.gearDamp) * h);
      this.turn += this.v * h;
      for (let i = 0; i < this.parts.length; i++) if (this.parts[i].home && this.parts[i].mt < 0) this.parts[i].spring(h);
    }
  }
  /** the last tap: the key goes on for a part of its turn and is stuck, the dial strains apart */
  private jam(): void {
    const { key } = this;
    this.beat = T.all;
    this.sucked = false;
    // the ring of lamps is full: all of them leap at once
    this.popT.fill(0);
    this.owed = 0;
    this.ungap();
    this.pose(false);
    key.goal[R] += L.key.jam - L.key.turn;
    key.go(M.jam);
    this.pawl.v[R] += L.pawl.kick;
    for (const q of this.quarters) {
      q.goal[X] = U.x + U.jam;
      q.go(M.jam);
    }
    for (const s of this.screws) {
      s.goal[X] = L.screw.x + U.jam + L.screw.out;
      s.go(M.jam);
    }
  }
  private suck(): void {
    this.sucked = true;
    this.pose(false);
    this.goal = this.turn - L.breath.back;
    for (const p of this.parts) p.go(M.suck);
  }
  /** between two taps: the gear follows the key, the clock ticks before the first of them; nobody taps: the key slips back a little */
  private wait(dt: number): void {
    const S = L.key.slip;
    this.idle += dt;
    this.owedT += dt;
    if (this.owed && this.owedT >= L.gearLag) {
      this.goal += TOOTH * this.owed;
      this.owed = 0;
    }
    if (this.pokeT >= 0) {
      this.pokeT -= dt;
      if (this.pokeT < 0) {
        this.key.goal[R] -= L.poke.turn;
        this.goal -= TOOTH;
      }
    }
    if (this.beat && this.idle > S.at) this.slip = approach(this.slip, S.far, S.rate, dt);
    this.tickT += dt;
    if (this.beat || this.tickT < L.tick.every) return;
    this.tickT = 0;
    this.goal += TOOTH * L.tick.teeth;
    this.pawl.v[R] += L.pawl.tick;
  }
  /** the storm: the gear stands while the parts are out, turns slowly for the small ones to bite, stands for the key; the key is turned, and all of it runs */
  private run(dt: number): void {
    const { key } = this;
    if (!this.turned) {
      this.warp(dt);
      if (this.gear.home && this.t < F.hushAt) this.goal += F.race * dt;
      if (!key.home || key.mt >= 0) return;
      this.turned = true;
      this.turnT = -1;
      key.goal[R] += L.key.turn;
      key.go(M.turn);
      // all of it is let go at once
      this.locked = true;
      this.blaze = 1;
      this.sheenT = this.starT = 0;
      return;
    }
    if (key.mt >= 0) return;
    if (this.turnT < 0) {
      this.turnT = 0;
    }
    const { at, push } = L.run.beat, was = this.turnT;
    this.turnT += dt;
    if (was < at && this.turnT >= at) {
      this.feel += push;
      this.sheenT = 0;
    }
    const u = clamp01(this.turnT / L.run.s);
    this.goal += lerp(L.run.from, L.run.to, u) * dt;
    key.goal[R] += L.key.unwind * u * dt;
  }
  /** the clock of the burst: ajar, the blow, at full speed, all of it floats, on */
  private warp(dt: number): void {
    const V = F.warp, t = this.t, s = t <= V.ajar ? 1 : t < V.crack ? V.held : t < V.on[0] ? lerp(1, V.k, clamp01((t - V.slow[0]) / (V.slow[1] - V.slow[0]))) : lerp(V.k, V.then, clamp01((t - V.on[0]) / (V.on[1] - V.on[0])));
    this.flow = dt * s;
    this.tau += this.flow;
  }
  /** how much of the burst's own time this frame was */
  private flow = 0;
  private homeward(p: Part): (typeof M)[keyof typeof M] {
    return p.kind === "key" ? M.last : p.hard > 1 ? M.driven : p.kind === "quarter" ? M.half : p.way?.d ? M.back : M.core;
  }
  /** Blown out over the screen: shot off, braked by its own weight, it springs off the edges and turns round there; then it goes home. `d`: the burst's own time */
  private flung(p: Part, d: number): void {
    const O = p.way;
    if (!O) return;
    const { from, at } = p, { tau, t } = this, q = 1 - Math.exp(-tau / O.m), m = this.homeward(p), leave = p.back - m.s, k = lerp(from[K], O.k, q);
    at[K] = k;
    at[R] += p.spin * d;
    p.tum += O.tum * d;
    if (O.d) {
      const way = O.d * q + O.v * tau, half = O.r * k, was = p.hops, x1 = p.x0 + Math.cos(p.aim) * way, y1 = p.y0 + Math.sin(p.aim) * way + F.fall * tau * tau;
      const x = fold(x1, half - this.side, this.side - half, O.e), nx = folded(), y = fold(y1, half - this.roof, this.floor - half, O.e), ny = folded(), pull = inCubic((t - leave + F.pullS) / F.pullS);
      p.hops = nx + ny;
      if (p.hops > was) this.edged(p, x, y, (O.d / O.m) * (1 - q) * O.e ** was);
      at[X] = Math.hypot(x, y) + F.pull * pull;
      at[A] = Math.atan2(y, x);
      at[K] += F.near * pull;
    } else at[X] = from[X] * (1 - q);
    if (t < leave) return;
    const blow = p.kind === "key" ? D.last : p.hard * (p.kind === "quarter" ? D.quarter : p.kind === "pinion" ? D.small : p.kind === "screw" ? D.screw : D.core);
    // the key is the same after half a turn
    if (p.kind === "key") p.goal[R] += Math.round((at[R] - p.goal[R]) / Math.PI) * Math.PI;
    p.go(m, blow, t - leave);
  }
  /** it strikes the edge of the screen: a flash and sparks there, its spin turns round */
  private edged(p: Part, x: number, y: number, v: number): void {
    const E = D.edge, w = p.way;
    p.spin *= -F.edge;
    if (!w || v < E.least) return;
    // at its rim, where it touches
    const half = w.r * p.at[K], gx = this.side - Math.abs(x) - half, gy = y > 0 ? this.floor - y - half : this.roof + y - half, wall = gx < gy;
    this.spark(wall ? Math.sign(x) * this.side : x, wall ? y : y > 0 ? this.floor : -this.roof, p.kind === "quarter" || p.kind === "key" ? E.heavy : E.k, E.n);
    p.sq = 0;
    p.sqK = Q.part;
  }
  /** the part's own turn as it is drawn: what runs with the great gear, what is meshed with it */
  private turnOf(p: Part): number {
    const { turn } = this, r = p.at[R];
    if (p.kind === "gear" || p.kind === "spring") return r + turn;
    if (p.kind === "stone") return r + turn * L.stone.turn;
    if (p.kind === "key") return this.slip ? r - this.slip + L.key.slip.a * Math.sin(this.clock * L.key.slip.hz) * clamp01(this.slip) : r;
    if (p.kind !== "pinion" || !p.home) return r;
    // its gap stands where the tooth of the great gear is
    const O = L.pinions[p.i];
    return r + O.a + Math.PI - (Math.PI + G.teeth * (turn - O.a)) / O.teeth;
  }
  private draw(dt: number, heat: number): void {
    const { parts, gap, how, gaps, loose, rattle, clock, leanX, leanY } = this, bent = leanX !== 0 || leanY !== 0, wide = this.gapTo || 1, H = L.ghost, S = L.shade, shutter = H.s / Math.max(dt, H.s);
    let open = 0, ghost = 0;
    const rest = U.rest[Math.min(this.beat, T.all)];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], { s2d: s, at, was, kind, goal } = p, ring4 = kind === "quarter" || kind === "screw";
      let x = at[X], k = at[K], a = at[A], r = this.turnOf(p), gone = 0;
      if (p.home && (p.mt < 0 || this.mood !== "storm")) {
        if (ring4) {
          // the dial goes out, each part by its own; what the finger has knocked loose goes farther and turns
          const g = gaps[p.i], j = loose[kind === "quarter" ? p.i : p.i + FOUR], u = g / wide;
          gone = g + j;
          x += gone;
          a += how.twist * u;
          r += how.twist * u + j * (kind === "quarter" ? J.turn : J.spin) * this.hand;
          k *= 1 + how.lift * u;
        } else if (gap) k *= 1 + gap * (C.rise[kind] ?? 0);
        // it rattles in its bed, the more it is wound
        if (rattle > 0.05 && kind !== "gear" && kind !== "stone") { // not-look: as good as still
          const w = rattle * Math.sin(clock * J.rattle.hz[i & 1] + i * 2.4); // not-look: no two alike
          x += w;
          r += w * J.rattle.turn;
        }
      }
      if (kind === "quarter") open += x - U.x;
      k = Math.max(0, k); // not-look: the spring may throw it past nothing
      const high = Y.up[kind] * Y.x, lx = bent ? leanX * high : 0, ly = bent ? leanY * high : 0, ox = Math.cos(a) * x, oy = Math.sin(a) * x, px = ox + lx, py = oy + ly, dx = ox - Math.cos(was[A]) * was[X], dy = oy - Math.sin(was[A]) * was[X], far = Math.hypot(dx, dy) * shutter;
      // crushed along the way it came
      const q = p.sq < Q.s ? p.sqK * ring(p.sq, Q.hz, Q.damp) : 0;
      if (q) smear(s, px, py, r, k, x ? Math.cos(a) : 1, x ? Math.sin(a) : 0, 1 - q, 1 + q * Q.across);
      else if (far > H.from) smear(s, px, py, r, k, dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy), 1 + Math.min(H.long, far * H.grow), 1);
      else {
        if (s.skew.x || s.skew.y) s.skew.set(0);
        s.position.set(px, py);
        s.rotation = r;
        s.scale.set(k);
      }
      const base = kind === "pinion" ? 1 : kind === "key" ? L.key.k : 1, away = p.home && p.mt < 0 ? kind === "quarter" ? gone : 0 : Math.abs(x - goal[X]);
      p.cast(Math.max(0, k / base - 1) * S.size + away * S.way, k, r);
      if (bent) {
        p.shade.x -= lx * Y.shade;
        p.shade.y -= ly * Y.shade;
      }
      if (p.tum) {
        // it tumbles: its picture gets thinner and wider; on its way home it turns its face to the eye
        const f = lerp(Math.max(F.thin, Math.abs(Math.cos(p.tum))), 1, !p.home ? 0 : p.mt < 0 ? 1 : clamp01(p.mt / F.faceS));
        if (p.home && (p.mt < 0 || p.mt > F.faceS)) p.tum = 0;
        s.scale.y *= f;
        p.shade.scale.y *= f;
      }
      if (kind === "quarter") this.carry(p.i, px, py, r, k);
      if (far > H.from && s.visible) ghost = this.trail(p, ghost, px, py, dx, dy, r, k, shutter);
      was[X] = x;
      was[A] = a;
      was[R] = r;
      was[K] = k;
    }
    for (let i = ghost; i < this.ghosts.length; i++) this.ghosts[i].visible = false;
    this.open = open / this.quarters.length;
    const paper = this.paper;
    paper.alpha = S.dial.a * clamp01(1 - this.blaze * S.dial.fire);
    // the shadow on the reels goes out with the dial
    paper.scale.set(S.dial.k * (1 + Math.min(S.dial.most, Math.max(0, this.open - rest) / P.r)));
    paper.position.set(S.dial.x - leanX * Y.x * Y.shade, S.dial.y - leanY * Y.x * Y.shade);
    this.base(dt);
    this.barrel();
    const hot = this.mood === "wind" ? heat : 1;
    if (hot !== this.hot) this.gear.s2d.tint = mixTint(L.tint.cog, L.tint.hot, (this.hot = hot));
    this.starT += dt / D.star.s;
    const E = D.flare, { flare, star } = this, u = this.flareT, w = this.starT;
    star.visible = w < 1;
    if (star.visible) {
      star.alpha = D.star.a * (1 - w * w);
      star.scale.set(D.star.k * lerp(0.6, 1, outCubic(w))); // not-look: it opens as it goes
      star.rotation = D.star.turn * w;
    }
    flare.visible = u < 1;
    if (!flare.visible) return;
    this.flareT += dt / E.s;
    flare.alpha = E.a * (1 - u * u);
    flare.scale.set(E.k * lerp(0.7, 1, u)); // not-look: it opens as it goes
  }
  /** the plate is thrown back from the eye by the blow and comes up again; the ruby tooth goes with its gear */
  private base(dt: number): void {
    const { plate, tooth, gear } = this, Z = F.plate, h = Math.min(dt, 0.033), hit = this.out && this.t < Z.until; // not-look: a long frame does not throw the spring
    if (hit || this.plateK !== 1) {
      this.plateV += (((hit ? Z.k : 1) - this.plateK) * Z.stiff - this.plateV * Z.damp) * h;
      this.plateK += this.plateV * h;
      if (!hit && Math.abs(this.plateK - 1) + Math.abs(this.plateV) < 0.002) this.plateK = 1; // not-look: it stands
      plate.scale.set(this.plateK);
    }
    plate.position.set(this.leanX * Y.x * Y.up.plate, this.leanY * Y.x * Y.up.plate);
    const g = gear.s2d, k = gear.was[K], c = Math.cos(gear.was[R]) * L.tooth.r * k, n = Math.sin(gear.was[R]) * L.tooth.r * k;
    tooth.visible = g.visible;
    tooth.position.set(g.x + c, g.y + n);
    tooth.rotation = gear.was[R];
    tooth.scale.set(L.tooth.k * k);
  }
  /** the key's barrel looks at the middle; the nearer the key, the more of it is in the clock */
  private barrel(): void {
    const { shank: s, key } = this, k = key.was[K], x = key.was[X], tilt = key.was[R] - key.goal[R], long = clamp01(x / L.key.shank.x);
    s.visible = this.mood === "storm" && !this.turned && long > 0.02; // not-look: as good as in
    if (!s.visible) return;
    s.position.set(key.s2d.x + Math.sin(tilt) * L.key.shank.from * k, key.s2d.y - Math.cos(tilt) * L.key.shank.from * k);
    s.rotation = tilt;
    s.scale.set(k, k * long);
  }
  /** four lamps lie on the rim of each quarter and go with it */
  private carry(q: number, px: number, py: number, r: number, k: number): void {
    const n = T.all / this.quarters.length, c = Math.cos(r) * k, z = Math.sin(r) * k;
    for (let j = 0; j < n; j++) {
      // the first of them stands to the right of the top one's middle: they go round as a clock does
      const i = (q * n + j + T.all - n / 2) % T.all, da = ((j + 0.5) / n - 0.5) * (TAU / 4), lx = Math.sin(da) * P.r, ly = U.x - Math.cos(da) * P.r, s = this.lamps[i], g = this.glows[i];
      s.position.set(px + c * lx - z * ly, py + z * lx + c * ly);
      s.rotation = r;
      s.scale.set((this.dead[i] ? P.glass : 1) * P.k * k * (1 + P.pop * bell(this.popT[i])));
      g.position.copyFrom(s.position);
    }
  }
  /** a lamp a tap, from the top round; the last one flickers before it goes out */
  private light(dt: number, on: number): void {
    const winds = this.mood === "wind" && !this.shutting, run = winds && this.idle > L.key.slip.at, call = winds && on >= P.call.from ? P.call.a * (0.5 + 0.5 * Math.sin(this.clock * P.call.w)) : 0; // not-look: from nothing to all of it
    const head = this.begs && !on ? this.clock * P.call.chase : -1, half = T.all / 2;
    for (let i = 0; i < T.all; i++) {
      const lit = i < on, chase = head < 0 ? 0 : Math.max(0, 1 - mod(head - i, half) / P.call.tail);
      if (lit && !this.lit[i]) this.popT[i] = 0;
      this.popT[i] = Math.min(1, this.popT[i] + dt / P.popS);
      let v = approach(this.lit[i], lit ? 1 : 0, lit ? 1 / dt : P.rate, dt);
      if (v < 0.01) v = 0; // not-look: as good as out
      this.lit[i] = v;
      const f = Math.fround(run && i === on - 1 ? v * (0.6 + 0.4 * Math.sin(this.clock * P.flicker)) : i === on ? Math.max(v, call, chase) : Math.max(v, chase)), g = this.glows[i]; // not-look: it never goes out while it flickers
      if (f !== this.seen[i]) this.dye(i, f);
      g.visible = f > 0;
      g.alpha = f * (P.a + P.burst * (1 - this.popT[i]));
      g.scale.set(P.glow * (1 + P.pop * (1 - this.popT[i])) * (1 + (P.call.wide - 1) * chase));
    }
  }
  private dye(i: number, f: number): void {
    const s = this.lamps[i], out = f ? 0 : 1;
    this.seen[i] = f;
    s.tint = out ? 0xffffff : mixTint(P.off, P.on, f); // not-look: no tint
    if (this.dead[i] === out) return;
    this.dead[i] = out;
    s.texture = out ? this.dim : this.burning;
  }
  /** where it has just been: fainter and fainter; returns how many of them are in use */
  private trail(p: Part, used: number, x: number, y: number, dx: number, dy: number, r: number, k: number, shutter: number): number {
    const H = L.ghost, { was, s2d } = p;
    // a turn too quick to follow is not drawn as one
    const spun = Math.max(-H.turn, Math.min(H.turn, r - was[R]));
    for (let j = 0; j < H.a.length && used < this.ghosts.length; j++, used++) {
      const g = this.ghosts[used], u = (j + 1) * H.gap * shutter;
      g.texture = s2d.texture;
      g.anchor.copyFrom(s2d.anchor);
      g.tint = s2d.tint;
      g.position.set(x - dx * u, y - dy * u);
      g.rotation = r - spun * u;
      g.scale.set(k - (k - was[K]) * u);
      g.alpha = H.a[j];
      g.visible = true;
    }
    return used;
  }
  /** the light that runs round the rim, the glint on a part */
  private gleam(dt: number, heat: number): void {
    const S = L.glint, H = L.sheen, { glint } = this;
    this.sheenT += dt / H.s;
    if (this.sheenT * H.s > H.every && this.mood !== "breath") this.sheenT = 0;
    for (let i = 0; i < this.sheens.length; i++) {
      const s = this.sheens[i], u = this.sheenT - i * H.lag, a = UP + smooth(0, 1, u) * TAU - i * H.lag, r = H.r + this.open;
      s.visible = u > 0 && u < 1;
      if (!s.visible) continue;
      s.position.set(Math.cos(a) * r, Math.sin(a) * r);
      s.rotation = a + TAU / 4;
      s.scale.set(H.long, H.wide);
      s.alpha = H.a * bell(u) * (i ? 0.5 : 1);
    }
    this.glintT += dt;
    const u = this.glintT / S.s;
    if (this.glintT > S.s + lerp(S.every[0], S.every[1], heat)) {
      this.glintT = 0;
      this.glintOn = this.parts[Math.floor(Math.random() * this.parts.length)];
    }
    glint.visible = u < 1 && this.glintOn.s2d.visible;
    if (!glint.visible) return;
    const { was } = this.glintOn;
    glint.position.set(Math.cos(was[A]) * was[X], Math.sin(was[A]) * was[X]);
    glint.scale.set(S.k * bell(u));
    glint.rotation = S.turn * u;
  }
}
