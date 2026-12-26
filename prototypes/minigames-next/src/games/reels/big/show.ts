// A big win, three shows one after another, each greater than the last (which of them come: by the sum). The magician's hat falls, swallows the symbols and bursts: «ОТЛИЧНО!» rides on
// a fountain of coins. The curtain shuts over it and is torn apart: «ВОТ ЭТО ДА!», word by word, in fireworks. The lamps die, a white glove gives the sign, white: «СУПЕРПРИЗ!», the circus.
// Then the hat swallows it all and spits the number into the arch's counter, and the symbols turn over again. This is the director: what comes when. Everything is built ahead.
import { Container, Rectangle, type Sprite } from "pixi.js";
import { accent } from "../sound";
import { haptic } from "../../../core/telegram";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { quakeLook } from "../../../design/parts/reelsQuake";
import { bell, clamp01, inCubic, inQuad, lerp, mixTint, outBack, smooth } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { spr } from "../parts";
import type { Cell } from "../reel";
import { pillared } from "../wings";
import { Air } from "./air";
import { Crown, Drapes, Glove, Horses, Ribbon } from "./circus";
import { Coins } from "./coins";
import { Count } from "./count";
import { Curtain } from "./fan";
import { Cards, Close, rnd } from "./flying";
import { Hat } from "./hat";
import { Light } from "./light";
import { Sum } from "./sum";
import { Word } from "./title";

const B = bigLook, K = B.course, H = B.blow, Q = B.pulse, J = B.coins.jet, S = B.swallow, Y = B.fly, T2 = K.two, L3 = B.light.magic, SHAKE = quakeLook.at, TOP = B.tiers.length - 1, W = reelsLook.stage.w, WHITE = 0xffffff; // not-look: no tint
type Act = "none" | "in" | "one" | "two" | "three" | "out";
export interface BigHost {
  sparks: Emitter; /** paper: it lies under the lights */ flakes: Emitter; tap: () => void;
  /** the sum runs: the counter says it too, dimly; it has flown into the counter */
  follow: (v: number, now?: boolean) => void; value: (v: number) => void;
  /** the reels under it: all of them, their symbols, how near the eye is */
  field: Container; cells: () => readonly Cell[]; camera: (k: number, x: number, y: number) => void;
  /** the theatre round it: a blow it feels, its lamps blaze, its lamps themselves, the light on the arch and on the console */
  quake: (a: number) => void; lamps: (k: number) => void; bulbs: () => readonly Sprite[]; room: (tint: number) => void;
}

export class Big extends Container {
  /** the lights over it, in the layer of all the lights; what flies over the whole machine */
  readonly over = new Container({ label: "bigOver" });
  readonly near = new Container({ label: "bigNear" });
  private light!: Light;
  private sum!: Sum;
  private hat!: Hat;
  private curtain!: Curtain;
  private glove!: Glove;
  private horses!: Horses;
  private drapes!: Drapes;
  private crown!: Crown;
  private ribbon!: Ribbon;
  private cards!: Cards;
  private close!: Close;
  private readonly coins = new Coins();
  private readonly air: Air;
  private readonly count = new Count();
  private readonly titles: Word[][] = B.titles.map(() => []);
  /** what jolts under a blow, from the back to the front: the far horses; the first title; the later ones, the number, the circus; the lights of it all */
  private readonly far = new Container({ label: "bigFar" });
  private readonly first = new Container({ label: "bigFirst" });
  private readonly heart = new Container({ label: "bigHeart" });
  private readonly shine = new Container({ label: "bigShine" });
  /** the light that falls on the glove: from behind the arch, over all that is on the field */
  private readonly spot = new Container({ label: "bigSpots" });
  /** the lights of the words' blows, among the lights behind everything */
  private readonly blaze = new Container({ label: "bigBlaze" });
  /** the number on its way up: over the arch, as near as the heart of it all */
  private readonly lift = new Container({ label: "bigLift" });
  private readonly hearts = [this.far, this.first, this.heart, this.shine, this.spot, this.blaze, this.lift] as const;
  private readonly bits = [new Container({ label: "bigBits" }), new Container({ label: "bigBits" })] as const;
  /** what the number leaves behind it on its way up into the counter */
  private readonly tail = spr("rl_fm_streak");
  private act: Act = "none";
  private cells: readonly Cell[] = [];
  private total = 0;
  private last = 0;
  /** s in this act, a frame ago; how many times quicker it goes after a tap */
  private t = 0;
  private was = 0;
  private brisk = 1;
  private hasty = false;
  /** the title that is here (-1: none yet); s since its first word was thrown, how many have struck */
  private tier = -1;
  private thrown = 0;
  private struck = 0;
  /** the whole sum stands; s since */
  private landed = false;
  private stood = 0;
  /** s it takes till all its places have locked */
  private full = 0;
  /** s since the last blow, how strong it was */
  private jolt = Infinity;
  private power = 0;
  /** the pulse: where in a beat it is, what is left of the last one, the same as the title and the number show it */
  private beat = 0;
  private thump = 0;
  private felt = 0;
  /** how much of the light is out, 0..1; how many of the lamps are, a share: they go first */
  private gloom = 0;
  private outs = 0;
  /** how far it holds its breath before its last blow, 0..1 */
  private held = 0;
  /** the fountain: which handful is next (then, which beat of a sum that stands), s since the hat gathered itself for the last one */
  private pulse = 0;
  private spout = Infinity;
  /** s since the lamps set off on their laps; how many rockets have been heard; how much nearer it all has come */
  private laps = -1;
  private heard = 0;
  private grown = 0;
  /** s since the horses reared */
  private reared = -1;
  private gush = 0;
  /** how far a field as high as this draws everything apart; half its height; how big each show is in it, and the show now */
  private ky = 1;
  private half = 1;
  private readonly fits: number[] = B.tiers.map(() => 1);
  private readonly ups: number[] = B.tiers.map(() => 0);
  private k = 1;
  private spat = false;
  private done: (() => void) | null = null;
  constructor(private readonly h: BigHost) {
    super({ label: "big" });
    this.air = new Air(h.sparks, h.flakes);
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.rotation = -Math.PI / 2;
    this.tail.blendMode = "add";
    this.tail.visible = false;
    this.over.eventMode = this.near.eventMode = "none";
    this.eventMode = "static";
    this.on("pointertap", h.tap);
    this.visible = this.over.visible = this.near.visible = false;
  }
  /** what it is made of, a piece a step */
  steps(): (() => void)[] {
    return [
      () => void (this.light = new Light()),
      () => {
        this.hat = new Hat();
        this.curtain = new Curtain();
      },
      () => {
        this.glove = new Glove();
        this.drapes = new Drapes();
        this.horses = new Horses();
        this.crown = new Crown();
        this.ribbon = new Ribbon();
      },
      () => {
        this.cards = new Cards();
        this.close = new Close();
      },
      () => void (this.sum = new Sum()),
      ...B.titles.flatMap((words, i) => words.map((look) => () => void this.titles[i].push(new Word(look)))),
      () => this.build(),
    ];
  }
  /** from the back to the front */
  private build(): void {
    const { light, hat, curtain, glove, horses, drapes, crown, ribbon, cards, close, sum, coins, titles, far, first, heart, shine, bits, blaze } = this;
    titles.forEach((words, i) => {
      for (const w of words) {
        bits[i ? 1 : 0].addChild(w.under);
        shine.addChild(w.shine);
        blaze.addChild(w.blaze);
      }
    });
    far.addChild(horses.far);
    first.addChild(bits[0], ...titles[0].map((w) => w.body));
    heart.addChild(bits[1], ...titles[1].map((w) => w.body), glove.body, sum.body, ribbon.body, ...titles[TOP].map((w) => w.body), sum.seat, crown.body, horses.near);
    light.rays.addChild(hat.column, blaze);
    this.spot.addChild(glove.shine);
    this.addChild(light.ground, light.rays, this.air.fires, drapes.body, hat.body, coins.back, hat.lips[0], far, first, curtain.body, this.air.papers, cards.body, heart, hat.lips[1], coins.front, this.spot);
    this.near.addChild(close.body, this.lift);
    shine.addChild(sum.shine, sum.glow);
    this.over.addChild(curtain.slit, hat.shine, shine, light.over, this.tail);
  }
  /** from `top` to `bottom`; it fills the screen `wide`, between the pillars where there are any */
  place(top: number, bottom: number, wide: number = W): void {
    const tall = bottom - top, side = (pillared(wide) ? W : Math.max(W, wide)) / 2;
    this.half = tall / 2;
    this.position.set(W / 2, (top + bottom) / 2);
    this.over.position.copyFrom(this.position);
    this.near.position.copyFrom(this.position);
    // what goes by before the eye goes by at a phone's edge; between pillars it is cut by them, not left hanging on them
    const { body } = this.close, home = pillared(wide) ? this : this.near;
    if (body.parent !== home) home.addChildAt(body, home === this ? this.getChildIndex(this.spot) : 0);
    this.hitArea = new Rectangle(-W / 2, -tall / 2, W, tall);
    const ky = (this.ky = Math.min(B.fit.most, tall / B.fit.tall));
    B.tiers.forEach((_, i) => {
      const k = (this.fits[i] = lerp(1, Math.min(1, ky), B.fit.small[i]));
      // in a low field the first show moves up and the hat stands lower behind the console: the coins are seen between them
      const up = (this.ups[i] = Math.max(0, 1 - ky) * B.fit.up[i]);
      this.sum.stretch[i] = ky / k;
      this.sum.up[i] = up / k;
      for (const w of this.titles[i]) w.lift = w.look.y * (ky / k - 1) - up / k;
    });
    this.hat.place(this.half + B.coins.floor.y - B.hat.over + Math.max(0, 1 - ky) * B.hat.sink);
    this.curtain.place(tall + 2 * B.curtain.over, side);
    this.light.place(this.half, side, Math.max(W, wide) / 2);
    this.drapes.place(this.half, side);
    this.light.size(1, ky);
    this.coins.half = this.air.half = this.half;
    this.air.x = this.x;
    this.air.y = this.y;
  }
  /** where the sum is at its end: in the counter; the stage's units */
  get at(): { x: number; y: number } {
    return reelsLook.arch.counter;
  }
  /** the middle of the number in the show `i`, from the field's middle */
  private sumY(i: number): number {
    return B.sum.y[i] * this.ky - this.ups[i];
  }
  /** which show it is: its light, its number */
  private get level(): number {
    return this.act === "three" ? 2 : this.act === "two" ? 1 : this.act === "out" ? this.last : 0; // not-look: the numbers of the shows
  }
  /** Counts to `sum`, show by show; `swift`: he plays the quick mode and has seen it all, the way to the last show is shorter. Resolves when it has flown into the counter; then `away`. */
  show(sum: number, swift = false): Promise<void> {
    this.total = sum;
    this.sum.unit = sum > B.hundred.big ? 1000 : 100; // not-look: whole hundreds or thousands
    this.last = 0;
    while (B.tiers[this.last + 1] <= sum) this.last++;
    this.cells = this.h.cells();
    this.clean();
    if (swift) this.brisk = K.swift;
    this.light.open();
    this.k = this.fits[0];
    this.visible = this.over.visible = this.near.visible = true;
    this.go("in", 0);
    this.step(0);
    accent("breath");
    haptic("win");
    return new Promise((done) => (this.done = done));
  }
  private clean(): void {
    this.tier = this.reared = -1;
    this.struck = this.stood = this.power = this.beat = this.thump = this.felt = this.gloom = this.gush = this.outs = this.pulse = this.heard = this.grown = this.held = this.air.opened = 0;
    this.laps = -1;
    this.jolt = this.spout = Infinity;
    this.brisk = 1;
    this.landed = this.hasty = this.spat = false;
    // a tap may have cut the second show between its curtain and the tear that brings them back
    this.coins.back.visible = true;
    this.count.set(0);
    for (const words of this.titles) for (const w of words) w.hide();
    for (const p of [this.sum, this.hat, this.curtain, this.glove, this.horses, this.ribbon, this.light]) p.hide();
    for (const p of [this.coins, this.cards, this.close, this.air]) p.clear();
    this.setChildIndex(this.coins.front, this.getChildIndex(this.heart) + 2); // not-look: over the hat's near lip
    this.crown.body.visible = this.drapes.body.visible = this.tail.visible = false;
  }
  /** A tap: the last title at once, the sum with it; when the whole sum stands already, on. Says whether it stood, or is on its way out. */
  hurry(): boolean {
    if (this.act === "none" || this.act === "out") return this.act === "out";
    if (this.landed) {
      this.leave();
      return true;
    }
    this.hasty = true;
    this.brisk = K.brisk;
    if (this.act === "in") return false;
    if (this.last === TOP) {
      if (this.act !== "three" || this.t < K.three.snap) this.third(K.three.snap);
    } else if (this.act === "one") this.second();
    else if (this.struck === this.titles[1].length) this.count.go(this.total - 1, K.rush, 1);
    return false;
  }
  /** resolves when the reels are back in their places */
  away(): Promise<void> {
    return this.act === "none" ? Promise.resolve() : new Promise((done) => (this.done = done));
  }
  private go(act: Act, t: number): void {
    this.act = act;
    this.t = this.was = t;
  }
  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }
  /** the moment `at` of this act has just come */
  private cue(at: number): boolean {
    return this.was < at && this.t >= at;
  }

  // ---- blows ----
  /** the words of the show `i` are thrown */
  private raise(i: number): void {
    this.tier = i;
    this.thrown = this.struck = 0;
    for (let n = 0; n < this.titles[i].length; n++) this.titles[i][n].throwIn(this.sets(i, n)); // frame-ok: once a show
  }
  /** s after the first one that the word `n` of the show `i` sets off: in a hurry sooner, but not before the last one has struck (its blow holds the picture: a word half in sight would hang there) */
  private sets(i: number, n: number): number {
    const words = this.titles[i], at = words[n].look.at / this.brisk;
    return n ? Math.max(at, this.sets(i, n - 1) + words[n - 1].look.hit + B.title.apart) : at;
  }
  /** they strike one after another */
  private fall(dt: number): void {
    if (this.tier < 0) return;
    const words = this.titles[this.tier];
    if (this.struck >= words.length) return;
    this.thrown += dt;
    while (this.struck < words.length && this.thrown >= this.sets(this.tier, this.struck) + words[this.struck].look.hit) this.strike(words[this.struck]);
  }
  private strike(word: Word): void {
    const { tier, sum, light, coins, air, k: size } = this, { x, y, k } = word.look, words = this.titles[tier], whole = ++this.struck === words.length, at = y * this.ky - this.ups[tier], side = Math.sign(x);
    light.bang(x * size, at, k, B.blow.words[tier]);
    word.wave(k);
    // each blow throws the words that stand already
    for (let i = 0; i < this.struck - 1; i++) words[i].nudge(1, word);
    sum.press();
    this.shock(k);
    this.h.quake(SHAKE.titles[tier] * Math.min(1, k));
    this.h.lamps(k);
    this.thump = 0;
    air.spray(x * size, at, H.streaks[tier] * k, words.length > 1 && !whole ? 1 / 2 : 1, tier > 0); // not-look: a short word is half as wide
    this.close.blow(at, whole ? B.close.blow[tier] : 1, tier > 0);
    accent(whole ? "boom" : "lock");
    haptic(whole ? "big" : "land");
    if (!tier) return;
    coins.burst(side * B.cards.from, at, H.coins[tier] * k, true);
    this.cards.blow(side * B.cards.from, at, whole ? B.cards.blow[tier] : B.cards.blow[tier] / 2);
    air.fire(whole ? B.fire.salvo[tier] : 1);
    if (!whole) return;
    if (tier === 1) air.paper(B.paper.n[1]);
    if (tier === TOP || this.hasty || this.total === B.tiers[1]) this.settle(false);
    else if (this.last === TOP) this.count.go(this.total - K.three.clicks, K.two.onward[1] + K.two.more * Math.log10(this.total / B.tiers[TOP]), K.two.rise);
    else this.count.go(this.total * K.two.held, lerp(K.two.onward[0], K.two.onward[1], (this.total - B.tiers[1]) / (B.tiers[TOP] - B.tiers[1])), K.two.rise);
  }
  /** the whole sum stands: its digits strike; `alone`: no word has struck with it, the blow is its own */
  private settle(alone: boolean): void {
    if (this.landed) return;
    const { coins, sum, light, air } = this, i = this.level;
    this.landed = true;
    this.stood = this.gush = 0;
    this.count.set(this.total);
    this.h.follow(this.total, true);
    this.full = sum.land(this.total);
    coins.jump(B.coins.cannon[i]);
    if (!alone) return;
    light.bang(0, this.sumY(i), H.land);
    air.spray(0, this.sumY(i), H.streaks[i], 1, true); // not-look: as wide as a title
    air.fire(B.fire.salvo[i]);
    this.shock(H.land);
    this.h.quake(SHAKE.win);
    this.h.lamps(1);
    accent("land");
    haptic("big");
  }
  /** the last of its places has locked: the blow that makes it whole, out of the number itself */
  private whole(): void {
    const { sum, light, coins, air } = this, i = this.level, y = this.sumY(i), Z = B.sum.whole, half = sum.half * this.k;
    sum.strike(i);
    light.bang(0, y, Z.power[i], Z.soft[i]);
    light.ring(y, 1);
    light.flood(B.white.echo);
    air.spray(0, y, Z.streaks[i], 1, true); // not-look: as wide as a title
    air.edge(y, H.streaks[i]);
    for (let d = -1; d < 2; d++) coins.burst((d * half) / 2, y, Z.coins[i] / 3, true); // not-look: from its two halves and its middle
    this.shock(H.land);
    this.h.quake(SHAKE.win);
    this.h.lamps(1);
    accent("crown");
    haptic("big");
  }
  private shock(k: number): void {
    this.jolt = 0;
    this.power = k;
  }

  // ---- the course ----
  /** the hat falls, stands, draws the symbols in, gulps, bursts */
  private enter(dt: number): void {
    const I = K.in, { hat, air, t } = this;
    if (this.cue(I.land)) {
      hat.press(B.hat.squash);
      this.h.quake(SHAKE.titles[0] * H.land);
      air.edge(hat.mouth - B.hat.mouth, H.streaks[0]);
      accent("gear");
      haptic("land");
    }
    if (t > I.suck[0] && t < I.gulp) {
      air.draught(dt, hat.mouth, B.draught.rate);
      hat.blaze(clamp01((t - I.suck[0]) / (I.suck[1] - I.suck[0])));
    }
    this.bend(clamp01((t - I.suck[0]) / (I.suck[1] - I.suck[0])));
    if (t >= I.suck[0]) hat.load(I.burst - t);
    if (this.cue(I.gulp)) haptic("press");
    if (t < I.burst) return;
    this.h.camera(0, 0, 0);
    hat.press(-B.hat.burst);
    hat.blaze(1);
    if (this.hasty) {
      this.light.blind(1, this.last === TOP ? TOP : 1); // not-look: whole
      if (this.last === TOP) this.third(K.three.snap);
      else this.second();
      return;
    }
    this.go("one", 0);
    this.light.begin(0);
    this.light.bang(0, hat.mouth, 1);
    this.light.flood(B.white.burst);
    this.guard(0);
    this.coins.mouth = hat.mouth;
    this.coins.jet(hat.mouth, J.burst, J.high, J.ahead);
    this.coins.hue = B.coins.back.tints[0];
    this.shock(1);
    this.h.lamps(1);
    this.raise(0);
    accent("reveal");
    haptic("big");
  }
  /** «ОТЛИЧНО!»: the fountain, the first part of the way */
  private one(dt: number): void {
    const O = K.one, { hat, t } = this;
    // the blow holds the picture still for a moment: in the show's colour, not in the white
    if (this.cue(B.white.hold)) this.h.quake(SHAKE.titles[0]);
    if (this.cue(O.sum)) this.sum.open(0);
    if (this.cue(O.count[0])) this.count.go(this.total === B.tiers[1] ? this.total * O.share : B.tiers[1], O.count[1] - O.count[0], K.pow);
    if (this.pulse < J.pulses.length && t >= J.pulses[this.pulse]) {
      this.pulse++;
      this.spout = 0;
      hat.pump(this.hard);
    }
    this.gushing(dt);
    if (t >= O.count[1]) this.second();
  }
  /** how hard the hat throws now: harder and harder */
  private get hard(): number {
    return lerp(J.hard[0], J.hard[1], this.pulse / J.pulses.length);
  }
  /** the hat gathers itself, and a handful shoots out of it: the title is thrown up by it, the light in the column with it */
  private gushing(dt: number): void {
    const { hat, light, coins, hard } = this, was = this.spout, now = (this.spout += dt), on = now > J.lag && was < J.lag + J.gush;
    coins.stream(dt, hat.mouth, on ? (J.n * hard) / J.gush : J.rate, on ? hard : J.low);
    if (was >= J.lag || now < J.lag) return;
    hat.blaze(J.hot);
    if (this.struck) for (const w of this.titles[0]) w.nudge(J.toss * hard); // frame-ok: once a handful
    this.thump = hard;
    light.swell(J.swell * hard);
    light.ring(hat.mouth, hard);
    this.h.quake(J.quake * hard);
    this.h.lamps(hard / 2); // not-look: half of what a blow gives them
  }
  private second(): void {
    this.go("two", 0);
    this.guard(1);
    if (!this.sum.on) this.sum.open(1);
    this.sum.move(1, false);
    this.sum.charge(K.two.tear / this.brisk);
    this.count.go(this.hasty || this.total === B.tiers[1] ? this.total - 1 : lerp(Math.max(this.count.v, B.tiers[1]), this.total, K.two.share), this.wordsS(1) + K.two.words, 1);
    accent("throw");
    haptic("press");
  }
  /** s from the first word's throw to the last one's blow */
  private wordsS(i: number): number {
    const { look } = this.titles[i][this.titles[i].length - 1];
    return look.at + look.hit;
  }
  /** «ВОТ ЭТО ДА!»: the curtain, the explosion, the climb */
  private two(): void {
    const T = K.two, { light, coins, air, hat } = this, mid = light.heart(1);
    if (this.cue(T.shut)) {
      // behind it the next show takes its place
      for (const w of this.titles[0]) w.hide();
      hat.hide();
      coins.back.visible = false;
      coins.mouth = Infinity;
      light.begin(1);
      this.shock(1 / 2); // not-look: half of a blow
      this.h.quake(SHAKE.win / 2); // not-look: as above
      accent("lock");
      haptic("land");
    }
    if (this.cue(T.tear)) {
      coins.back.visible = true;
      coins.hue = B.coins.back.tints[1];
      light.bang(0, mid, 1);
      air.spray(0, mid, H.streaks[1], 1, true); // not-look: as wide as a title
      coins.burst(0, mid, H.coins[1], true);
      // the number is made anew by the same blow
      this.sum.strike(1);
      air.edge(this.sumY(1), H.streaks[1]);
      this.close.blow(mid, B.close.blow[1], true);
      this.shock(1);
      this.h.quake(SHAKE.win);
      this.h.lamps(1);
      accent("scatter");
      haptic("big");
    }
    if (this.cue(T.words)) this.raise(1);
    if (this.landed) {
      if (this.stood > T.stand) this.leave();
      return;
    }
    if (this.struck < this.titles[1].length || this.tier !== 1 || this.count.runs) return;
    // so near the sum it holds its breath, or, in the greatest win, the lamps begin to die
    if (this.last === TOP) this.third(0);
    else if (this.sum.shiver) this.settle(true);
    else {
      this.sum.shiver = 1;
      this.count.go(this.total - 1, T.breath, 1 / K.pow);
    }
  }
  /** from the hush, or (after a tap) from the sign itself */
  private third(t: number): void {
    this.go("three", t - bigLook.few);
    if (!this.hasty) this.brisk = 1;
    this.coins.back.visible = true;
    if (t) this.gloom = this.outs = 1;
    // in a hurry the words strike sooner than the sign would be given: all of the way is run by then, else the number would leap over half of it
    this.count.go(this.total - 1, this.hasty ? (K.three.words - this.t) / this.brisk + this.lastHit(TOP) : K.three.snap, 1 / K.pow);
    accent("breath");
    haptic("press");
  }
  /** s from the throw of the first word of the show `i` to the blow of its last one, as quickly as it all goes now */
  private lastHit(i: number): number {
    const n = this.titles[i].length - 1;
    return this.sets(i, n) + this.titles[i][n].look.hit;
  }
  /** «СУПЕРПРИЗ!» */
  private three(dt: number): void {
    const T = K.three, { t, light, coins, air, sum, ky } = this, glove = B.glove.y * ky, title = B.titles[TOP][0].y * ky;
    if (t < T.white) {
      // the lamps go out one after another; with the last of them the room is dark
      this.outs = Math.max(this.outs, clamp01(t / T.die));
      this.gloom = Math.max(this.gloom, smooth(T.dark[0], T.dark[1], t));
      sum.shiver = this.outs;
      coins.hush(dt, this.gloom > 0);
      if (this.cue(T.dark[0]) && !this.hasty) {
        this.h.quake(SHAKE.sum / 2); // not-look: half of a blow
        accent("lock");
        haptic("land");
      }
    }
    this.glove.step(t < T.white && !this.hasty ? t - T.spot : -1, T.snap - T.spot, -this.half / this.k, glove / this.k);
    if (this.cue(T.spot)) haptic("press");
    if (this.cue(T.snap) && !this.hasty) {
      const [x, y] = B.glove.snap;
      air.spray(B.glove.x + x * this.k, glove + y * this.k, B.glove.streaks, 0);
      this.h.sparks.add({ art: "fx_glint", x: this.x + (B.glove.x + x) * this.k, y: this.y + glove + y * this.k, g: 0, size: B.glove.star, life: B.glove.starS, fade: 1 / B.glove.starS, vr: B.twinkle.turn }); // frame-ok: once
      this.h.quake(SHAKE.sum);
      accent("gear");
      haptic("land");
    }
    if (this.cue(T.words)) this.raise(TOP);
    if (this.cue(T.white)) {
      this.gloom = this.outs = 0;
      for (let i = 0; i < TOP; i++) for (const w of this.titles[i]) w.hide(); // frame-ok: once, under the white
      this.hat.hide();
      this.curtain.hide();
      this.cards.clear();
      coins.hush(0, false);
      coins.hue = B.coins.back.tints[TOP];
      light.begin(TOP);
      this.drapes.open();
      coins.mouth = Infinity;
      // the horses run before all the gold
      this.setChildIndex(coins.front, this.getChildIndex(coins.back)); // frame-ok: once, under the white
      light.blind(1); // not-look: whole
      if (!sum.on) sum.open(TOP);
      sum.move(TOP, true);
      this.k = this.fits[TOP];
      this.guard(TOP);
      this.h.lamps(1);
    }
    if (this.cue(T.horses)) haptic("tick");
    this.wave(0, T.wave);
    this.wave(1, T.wave + T.waveLag);
    if (this.cue(T.laps)) {
      this.laps = 0;
      sum.beat();
      accent("gleam");
      haptic("tick");
    }
    if (this.cue(T.crown + Crown.whole)) {
      light.bang(0, title - B.crown.up * this.k, B.crown.power);
      air.spray(0, title - B.crown.up * this.k, H.streaks[1], B.crown.power / 2, true); // not-look: it is half as wide as a title
      light.flood(B.crown.blaze[0], B.crown.blaze[1]);
      light.ring(B.horses.y * ky, 1);
      // the horses rear with it: they stand again before the next time
      this.reared = 0;
      for (const w of this.titles[TOP]) w.nudge(-B.crown.press); // frame-ok: once, as the crown lands
      this.titles[TOP][0].wave(B.crown.power);
      sum.beat();
      this.shock(B.crown.power);
      this.h.quake(SHAKE.crown);
      this.h.lamps(1);
      air.fire(B.fire.salvo[TOP]);
      coins.jump(B.coins.cannon[TOP] / 2); // not-look: half of the sum's
      this.gush = 1;
      accent("boom");
      haptic("big");
    }
    if (this.cue(T.ribbon)) {
      light.swell(1);
      sum.beat();
      this.h.quake(SHAKE.sum);
      accent("lock");
      haptic("land");
    }
    if (this.cue(T.rear)) {
      this.reared = 0;
      sum.beat();
      this.h.quake(SHAKE.win);
      light.swell(1);
      light.ring(B.horses.y * ky, 1);
      air.fire(B.fire.salvo[TOP] / 2); // not-look: half of a salvo
      accent("land");
      haptic("land");
    }
    if (this.cue(T.turn)) {
      sum.turn();
      light.flood(B.white.echo);
      light.bang(0, this.sumY(TOP), H.land);
      air.edge(this.sumY(TOP), H.streaks[0]);
      this.shock(H.land);
      this.h.quake(T.quake[0]);
      this.h.lamps(1);
      accent("scatter");
      haptic("big");
    }
    // a breath: the light sinks, all that flies nearly stands, the number trembles
    if (this.cue(T.held.at)) sum.shiver = 1;
    // the greatest of them is the last: both cannons, the light, the paper, the whole theatre
    if (this.cue(T.cannon)) {
      sum.shiver = 0;
      sum.lap();
      light.blind(B.white.whole, TOP, B.white.summit[0], B.white.summit[1]);
      light.ring(this.sumY(TOP), 1);
      light.bang(0, light.heart(TOP), 1);
      for (const w of this.titles[TOP]) { // frame-ok: once, at the last blow
        w.nudge(B.crown.press);
        w.wave(1);
      }
      air.spray(0, title, H.streaks[TOP], 1, true); // not-look: as wide as a title
      air.paper(B.paper.n[TOP]);
      air.fire(B.fire.salvo[TOP]);
      this.close.blow(title, B.close.blow[TOP], true);
      coins.jump(B.coins.cannon[TOP]);
      this.gush = 1;
      this.shock(1);
      this.h.quake(T.quake[1]);
      this.h.lamps(1);
      accent("crown");
      haptic("big");
    }
    if (this.cue(T.bow)) {
      this.reared = 0;
      sum.beat();
      for (const w of this.titles[TOP]) w.wave(T.hop); // frame-ok: once
      light.flood(B.white.echo);
      light.ring(B.horses.y * ky, 1);
      coins.jump(B.coins.cannon[TOP] / 2); // not-look: half of a cannon
      this.h.quake(SHAKE.win);
      this.h.lamps(1);
      accent("coins");
      haptic("land");
    }
    if (t > T.end) this.leave();
  }
  /** a wave of light runs through the letters of the word `i` of the last title */
  private wave(i: number, at: number): void {
    const T = K.three, word = this.titles[TOP][i];
    if (!word || !this.cue(at)) return;
    word.wave(T.hop, true);
    this.light.swell(1);
    this.sum.beat();
    this.h.quake(SHAKE.sum * (i ? 1 : 1 / 2)); // not-look: the second one is harder
    accent("flash");
    haptic("tick");
  }
  /** the hat comes once more, for all of it */
  private leave(): void {
    this.go("out", 0);
    this.brisk = 1;
    this.sum.shiver = 0;
    // it is seen to come: its mouth glows, a column of magic stands over it
    this.hat.blaze(1);
    this.h.quake(K.out.quake);
    this.h.lamps(1);
    this.light.swell(1);
    this.light.ring(this.hat.mouth, 1);
    this.air.hold();
    for (const c of this.cells) {
      c.pivot.set(0);
      c.rotation = 0;
      c.scale.set(0, ONE.x);
    }
    this.h.camera(0, 0, 0);
    this.h.field.visible = true;
    accent("throw");
    haptic("press");
  }
  /** what goes in at `lag`, 0..1 */
  private gone(lag: number): number {
    if (this.act !== "out") return 0;
    const [from, to] = K.out.suck, most = S.lag[S.lag.length - 1];
    return inQuad(clamp01(((this.t - from) / (to - from) - lag) / (1 - most)));
  }
  private out(dt: number): boolean {
    const O = K.out, { hat, t, sum, air } = this;
    if (t > O.suck[0] && t < O.gulp) {
      air.draught(dt, hat.mouth, B.draught.rate);
      hat.blaze(clamp01((t - O.suck[0]) / (O.suck[1] - O.suck[0])));
    }
    hat.called = 1 - smooth(O.gulp, O.spit, t);
    if (this.cue(O.suck[0])) this.coins.lure = hat.mouth;
    if (this.cue(O.gulp)) {
      this.coins.lure = Infinity;
      hat.press(B.hat.gulp);
      // the counter is empty when the number comes: its drums run back to nought
      this.h.follow(0, true);
      for (const words of this.titles) for (const w of words) w.hide(); // frame-ok: once, when all is in
      this.crown.body.visible = false;
      this.horses.hide();
      this.drapes.body.visible = false;
      this.ribbon.hide();
      accent("seal");
      haptic("land");
    }
    if (this.cue(O.spit)) {
      hat.press(-B.hat.burst);
      hat.blaze(1);
      sum.leave(this.lift);
      this.light.bang(0, B.sum.out.y * this.k, 1 / 2); // not-look: half of a blow
      this.coins.jet(hat.mouth, J.burst / 4, 1); // not-look: a few of them
      accent("vanish");
      haptic("press");
    }
    const u = clamp01((t - O.spit) / O.fly), { tail } = this;
    if (t > O.spit && !this.spat) {
      const go = Math.pow(u, Y.pow);
      tail.visible = true;
      tail.position.set((this.at.x - this.x) * go, lerp(B.sum.out.y * this.k, this.at.y - this.y, go) + Y.under * (1 - go));
      tail.scale.set(Y.tail[0] * bell(u * 0.8), Y.tail[1]); // not-look: it is longest near the end of the way
      tail.alpha = Y.tailA;
      if (u >= 1) {
        this.spat = true;
        tail.visible = false;
        sum.hide();
        this.h.quake(Y.quake[this.last]);
        this.h.value(this.total);
        this.finish();
      }
    }
    this.turn(t - O.cells);
    if (t < O.end || !this.spat) return false;
    for (const c of this.cells) c.scale.set(ONE.x);
    this.clean();
    this.light.hide();
    this.visible = this.over.visible = this.near.visible = false;
    this.act = "none";
    this.h.room(WHITE);
    this.finish();
    return true;
  }
  /** the symbols are back: they turn over one after another, from the hat upwards */
  private turn(t: number): void {
    const { cells, hat } = this, O = K.out, all = 2 * this.half;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], far = Math.hypot(c.x - this.x, c.y - this.y - hat.mouth) / all, u = clamp01((t - far * O.cellLag * cells.length) / O.cellS);
      c.scale.x = ONE.x * (u <= 0 ? 0 : outBack(u));
    }
  }
  /** `u`: how far the symbols have gone into the hat's mouth, 0..1 */
  private bend(u: number): void {
    const { cells, h } = this, I = K.in, px = this.x, py = this.y + this.hat.mouth;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], dx = px - c.x, dy = py - c.y, far = Math.min(1, Math.hypot(dx, dy) / (2 * this.half)), own = Math.pow(clamp01(u * (1 + I.late) - I.late * far), I.pow);
      const a = I.whirl * own * (dx < 0 ? -1 : 1), s = Math.sin(a), q = Math.cos(a), sx = dx * own, sy = dy * own;
      c.scale.set(ONE.x * (1 - own));
      c.rotation = a;
      if (own < 1) c.pivot.set(-(q * sx + s * sy) / (1 - own), -(q * sy - s * sx) / (1 - own));
    }
    h.camera(I.camera * u * u, px, py);
  }
  /** nothing flies before the title and the number */
  private guard(i: number): void {
    let top = 0;
    for (const { look } of this.titles[i]) top = Math.min(top, look.y - B.fit.word); // frame-ok: once a show
    this.coins.keep(top * this.ky - this.ups[i], this.sumY(i) + B.twinkle.sumH * this.k, this.k);
    this.coins.dusk = this.titles[i][0].look.y * this.ky - this.ups[i];
    this.coins.deep = i ? 0 : B.fit.dusk * this.k;
  }
  /** the pulse (of the fountain: `gushing`): a beat throws the light out, the title with it, and coins jump up */
  private throb(dt: number, heat: number): void {
    const i = this.level;
    this.thump *= Math.exp(-dt * Q.damp);
    if (this.act === "in" || this.act === "out" || !i || this.gloom || this.tier !== i || this.struck < this.titles[i].length) return;
    this.beat += dt * lerp(Q.hz[i], Q.fast[i], heat);
    if (this.beat < 1) return;
    this.beat -= 1;
    this.thump = this.landed ? Q.stand : lerp(Q.throws[i][0], Q.throws[i][1], heat);
    const hot = this.landed ? Q.after[i] : heat;
    this.light.swell(lerp(Q.light[0], Q.light[1], hot));
    this.light.ring(this.sumY(i), hot);
    // a sum that ends here leaps at every other beat (the last show has blows of its own)
    if (this.landed && i < TOP && this.pulse++ % 2) this.sum.beat();
    this.coins.jump(lerp(Q.coins[i][0], Q.coins[i][1], hot));
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.act === "none") return;
    const quick = dt * this.brisk;
    this.was = this.t;
    this.t += quick;
    this.count.step(this.act === "three" ? dt : quick);
    if (this.landed) {
      const was = this.stood;
      this.stood += dt;
      if (was < this.full && this.stood >= this.full && this.act !== "out") this.whole();
    }
    if (this.reared >= 0) this.reared += dt;
    if (this.act === "in") this.enter(dt);
    else if (this.act === "one") this.one(dt);
    else if (this.act === "two") this.two();
    else if (this.act === "three") this.three(dt);
    else if (this.out(dt)) return;
    this.fall(dt);
    const E = K.three;
    this.held = this.act === "three" && this.t >= E.held.at && this.t < E.cannon ? clamp01((this.t - E.held.at) / E.held.s) : 0;
    this.write();
    const heat = this.landed || this.act === "in" ? 0 : inQuad(this.count.share) * (this.count.runs ? 1 : 0);
    this.throb(dt, heat);
    this.felt = lerp(this.felt, this.thump, 1 - Math.exp(-dt * Q.soft));
    // before the drawing: a blow holds the picture on this very frame, and the number must fit into it
    this.lens(dt);
    this.draw(dt, heat);
    this.alive(dt, heat);
    this.house(dt);
  }
  /** the number, on the field and in the counter */
  private write(): void {
    const { count, sum } = this;
    if (!sum.on || this.act === "out" || this.landed) return;
    const { v } = count;
    if (sum.write(v)) {
      accent("tick");
      haptic("tick");
      if (!this.gloom) this.air.hundred(this.sumY(this.level));
      // the words feel every hundred
      if (this.act === "two" && this.struck === this.titles[1].length) {
        for (const w of this.titles[1]) w.pop(); // frame-ok: once a hundred
        this.light.swell(1);
        this.h.quake(T2.quake * (1 + inQuad(count.share)));
      }
    }
    this.h.follow(v);
  }
  /** where everything stands now */
  private draw(dt: number, heat: number): void {
    const { act, t, hat, light, sum, titles, felt, gloom, k } = this, O = K.out, I = K.in, i = this.level, out = act === "out", mouth = hat.mouth / k, words = this.gone(S.lag[0]);
    if (act === "in") hat.step(dt, (t - I.fall) / (I.land - I.fall), 1, 0, 0, 0);
    else if (act === "one") hat.step(dt, 1, 1, felt, K.one.burn, 0);
    else if (out) hat.step(dt, 1, t < O.drop ? t / O.up : 1 - (t - O.drop) / O.dropS, 0, 0, this.gone(S.lag[2]) > S.sinks ? 1 : 0);
    else if (hat.body.visible) hat.step(dt, 1, 1, 0, K.one.burn, 0);
    if (act === "two") this.curtain.step(dt, t, K.two.shut, K.two.tear, K.two.torn, 0);
    else if (this.curtain.body.visible) this.curtain.step(dt, K.two.tear + K.two.torn + t, K.two.shut, K.two.tear, K.two.torn, act === "three" ? 0 : words);
    // (it stays as bright until the lamps die)
    light.heat = act === "one" || act === "two" ? heat : act === "three" && this.t < K.three.white ? 1 : 0;
    light.magic = act === "three" && this.t < K.three.cannon ? smooth(K.three.ribbon, K.three.ribbon + L3.s, this.t) : 0;
    light.step(dt, act === "two" && !this.landed && sum.shiver > 0 ? T2.dim : Math.max(gloom, this.held * K.three.held.dim), this.gone(S.lag[1]), hat.mouth, felt);
    const night = mixTint(WHITE, B.title.night, Math.max(gloom, this.held * K.three.held.night));
    for (let a = 0; a < titles.length; a++) for (let b = 0; b < titles[a].length; b++) {
      const w = titles[a][b];
      w.dark(night, 1 - gloom);
      w.step(dt, a === i ? heat : 0, felt, words, mouth, S.thin, S.tall);
    }
    if (gloom) this.curtain.body.tint = night;
    sum.hush = gloom * K.three.left;
    sum.step(dt, heat, felt, out ? clamp01((t - B.sum.out.s[0]) / (B.sum.out.s[1] - B.sum.out.s[0])) : 0, out && t > O.spit ? clamp01((t - O.spit) / O.fly) : -1, (this.at.x - this.x) / k, (this.at.y - this.y) / k);
    if (this.last < TOP || (act !== "three" && !out)) return;
    this.circus(dt, out ? words : 0, mouth);
  }
  private circus(dt: number, out: number, mouth: number): void {
    const T = K.three, { t, k, ky, horses, crown, ribbon, drapes } = this, on = this.act === "three" ? t : T.end + t, { word } = this.titles[TOP][0], left = 1 - out;
    drapes.step(dt, this.felt, out);
    horses.step(dt * this.pace, on - T.horses, this.reared, (B.horses.y * ky) / k, this.act === "out" ? smooth(0, K.out.up, t) : 0);
    crown.step(on - T.crown, word.x, word.y, word.rotation, word.scale.x);
    const flies = ribbon.step(on - T.ribbon);
    if (flies && Math.random() < B.ribbon.often) this.air.fires.add({ art: "fx_glint", x: ribbon.at.x * k + rnd(-1, 1) * B.ribbon.dust, y: ribbon.at.y * k + rnd(-1, 1) * B.ribbon.dust, vx: rnd(-1, 1) * B.dust.up, vy: 0, g: B.dust.up, size: B.twinkle.sizeMax, life: B.twinkle.life, fade: B.twinkle.fade, vr: B.twinkle.turn }); // frame-ok: a glint is born
    // (every frame: the next great win finds them whole again)
    horses.near.y = horses.far.y = ribbon.body.y = mouth * out;
    horses.near.scale.set(left);
    horses.far.scale.set(left);
    ribbon.body.scale.set(left);
  }
  /** how quickly what flies goes now: in the held breath it nearly stands */
  private get pace(): number {
    return lerp(1, K.three.held.slow, this.held);
  }
  /** what never stops while it lasts */
  private alive(time: number, heat: number): void {
    const dt = time * this.pace;
    const { act, coins, cards, close, air, landed, half, ky } = this, i = this.level, live = act === "one" || act === "two" || act === "three", bright = live && !this.gloom, shown = bright && this.struck > 0;
    this.gush = Math.max(0, this.gush - dt / B.coins.gushS);
    air.k = this.k;
    if (bright && !this.held && (act !== "two" || this.t > K.two.tear)) coins.rain(dt, B.coins.rain.rate[i] * (landed ? 1 + this.gush : act === "two" ? 1 + B.coins.rain.climb * heat : 1));
    if (shown && i) close.rain(dt, B.close.every[i], half, true);
    air.step(dt, bright ? B.dust.rate[i] : 0, B.titles[i][0].y * ky - this.ups[i], this.sumY(i), landed && live ? B.fire.every[i] : shown && act === "two" && this.struck === this.titles[1].length ? lerp(B.fire.climb[0], B.fire.climb[1], heat) : 0);
    if (shown && !this.held) air.burn(dt, i, this.sumY(i), this.sum.half * this.k);
    // a rocket has burst: what is left of the torn curtain flaps, the room lights up
    if (air.opened !== this.heard) {
      this.heard = air.opened;
      this.curtain.flap();
      if (live) this.light.swell(B.fire.swell);
    }
    coins.step(dt);
    cards.step(dt, half);
    close.step(dt, half + B.coins.foot, 1 - Math.max(this.gloom, this.gone(0)), half + B.coins.floor.y);
  }
  /** the jolt of a blow; how near the eye is */
  private lens(dt: number): void {
    const i = this.level, { hearts } = this, Z = H.zoom;
    this.jolt += dt;
    this.k = lerp(this.k, this.fits[i], 1 - Math.exp(-dt * Z.damp));
    const T = K.three;
    this.grown = this.act === "three" ? smooth(T.ribbon, T.cannon, this.t) : this.grown * Math.exp(-dt * Z.damp);
    const k = this.k * (1 + T.grow * this.grown) * (1 - T.held.back * this.held) * (1 + Z.k[i] * this.power * Math.exp(-this.jolt * Z.damp) * (this.act === "out" ? 0 : 1));
    this.sum.near = k;
    for (let n = 0; n < hearts.length; n++) hearts[n].scale.set(k);
  }
  /** the theatre round it: the lamps die one after another, the arch and the console go dark with them */
  private house(dt: number): void {
    const { h, gloom, outs, act } = this, bulbs = h.bulbs(), n = bulbs.length;
    if (outs > 0) for (let i = 0; i < n; i++) bulbs[i].alpha *= 1 - smooth(0, 1, outs * (n / K.three.at + 1) - i / K.three.at);
    this.round(dt, bulbs);
    h.room(mixTint(WHITE, B.fan.dark, Math.max(inCubic(gloom) * K.three.left, this.held * K.three.held.room)));
    // the reels rest while nothing of them is seen
    h.field.visible = act === "in" || act === "out";
  }
  /** the light runs round the whole theatre: along the arch from its left end, back along the console; the stones of the frame go with it */
  private round(dt: number, bulbs: readonly Sprite[]): void {
    const R = K.three.round, arch = reelsLook.arch.bulbs.length, n = bulbs.length;
    if (this.laps < 0) return;
    const u = (this.laps += dt) / R.s, at = (u * R.n) % 1;
    if (u >= 1 || this.act !== "three") {
      this.laps = this.sum.runs = -1;
      this.h.lamps(1);
      return;
    }
    this.sum.runs = at;
    for (let i = 0; i < n; i++) {
      // where the lamp is on the round: the arch's half, then the console's from its right end
      const p = i < arch ? (i + 0.5) / arch / 2 - 0.25 : 0.25 + (n - i - 0.5) / (n - arch) / 2, d = Math.abs(at - (p < 0 ? p + 1 : p)); // not-look: the round begins at the arch's crown
      bulbs[i].alpha = lerp(R.low, 1, clamp01(1 - Math.min(d, 1 - d) / R.near));
    }
  }
  override destroy(): void {
    super.destroy({ children: true });
  }
}
