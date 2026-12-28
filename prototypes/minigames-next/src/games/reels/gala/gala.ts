// A won gift comes out solemnly: the hall goes dark, the lights of the theatre find it (hall.ts), and it has an act of its own in that light. Tries: the great watch strikes twelve (watch.ts). A video: the
// crystal ball it is born from (orb.ts); five and ten of them fly out of the ball one after another (cards.ts). A coupon keeps its own act (coupon.ts) and gets the hall's lights, the paper and a name (title.ts).
// Stars: the greater the sum the more of it. The machine says what is won and when it strikes; everything here is a function of the time since then.
import { Container } from "pixi.js";
import type { Step } from "../../../core/ahead";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { abcLook } from "../../../design/parts/reelsAbc";
import { galaLook } from "../../../design/parts/reelsGala";
import { clamp01, lerp } from "../../../fx/curves";
import { fly } from "../../../fx/particles";
import { words } from "../../../i18n/reels/ru";
import { winLook } from "../../../design/parts/reelsWin";
import { Crown } from "../big/circus";
import type { Cell } from "../reel";
import { accent } from "../sound";
import { Cards } from "./cards";
import { Hall, type HallHost } from "./hall";
import { Orb } from "./orb";
import { Title } from "./title";
import { GreatWatch } from "./watch";

const G = galaLook, C = G.cards, O = G.orb, W = G.watch, K = G.coupon, S = G.stars, MID = reelsLook.stage.w / 2, NEVER = Infinity;

export interface GalaHost extends HallHost {
  /** how far the tickets are on their way together, 0..1 */
  wound: () => number;
  /** the videos leave the ball: so many of them are there; they are in the counter: so many */
  come: (n: number) => void; home: (n: number) => void;
  /** a light runs over all the lamps */
  run: () => void;
}

export class Gala {
  /** behind the numbers and the tickets; before them; the light */
  readonly back = new Container({ label: "gala" });
  readonly body = new Container({ label: "galaBody" });
  readonly lights = new Container({ label: "galaShine" });
  readonly hall: Hall;
  private readonly watch = new GreatWatch();
  private readonly orb: Orb;
  private readonly cards: Cards;
  private title!: Title;
  private readonly crown = new Crown();
  private top = 0;
  private low = 0;
  /** what goes on: the ball with one video or with many; the videos stand */
  private many = 0;
  private pace = 1;
  private fast = 1;
  /** s since: the videos' name was struck; the paper flies once more, the hall closes: so many s from now */
  private named = NEVER;
  private again = NEVER;
  private shut = NEVER;
  private share = 1;
  private stood = NEVER;
  private asked = false;
  private done: (() => void) | null = null;
  constructor(private readonly h: GalaHost) {
    this.hall = new Hall(h);
    this.orb = new Orb(h, () => this.burst());
    this.cards = new Cards(h, { threw: () => this.orb.threw(), landed: h.come, last: () => this.slam(), home: h.home, over: () => this.over() });
    this.back.addChild(this.hall.back, this.watch.body, this.watch.shine);
    this.body.addChild(this.orb.body, this.cards.body);
    this.lights.addChild(this.hall.lights, this.orb.shine, this.cards.shine);
    this.back.eventMode = this.body.eventMode = this.lights.eventMode = "none";
  }
  /** its letters are cut ahead, a word a step */
  steps(): Step[] {
    return [() => {
      this.title = new Title((_, y, last) => this.letter(y, last));
      this.body.addChild(this.title.body, this.crown.body);
      this.lights.addChild(this.title.shine);
    }, ...[words.gala.coupon, words.gala.videos, "0123456789"].map((text) => () => this.title.learn(text.replace("{n}", "")))]; // not-look: the figures
  }
  /** the reels are seen from `top` to `low` */
  place(top: number, low: number): void {
    this.top = top;
    this.low = low;
    this.hall.place(top, low);
    this.watch.place(MID, this.middle + W.y * this.fit(W), W.k * this.fit(W));
    this.orb.place(MID, this.ballY, O.k * this.fit(O));
  }
  private get middle(): number {
    return (this.top + this.low) / 2;
  }
  private get ballY(): number {
    return this.middle + O.y;
  }
  /** a low field: all of it is so much smaller */
  private fit(of: { readonly tall: number; readonly least: number }): number {
    return Math.max(of.least, Math.min(1, (this.low - this.top) / of.tall));
  }
  get on(): boolean {
    return this.hall.on || this.orb.on || this.cards.up || this.watch.on;
  }
  /** a tap: what comes is quicker, what stands goes */
  hurry(): void {
    this.fast = G.hurry;
    this.asked = true;
  }
  /** the light comes back, whatever stands in it goes */
  close(): void {
    this.hall.close();
    this.watch.close();
    if (this.whole) this.title.leave();
    this.again = this.shut = NEVER;
  }
  private get whole(): boolean {
    return !!this.title;
  }

  // ---- tries ----
  /** The great watch comes up; where the sum stands before it. */
  tries(power: number): number {
    this.hall.open("tries", MID, this.middle + W.y * this.fit(W), power);
    this.watch.open();
    accent("reveal");
    return this.middle + (W.y + W.sum) * this.fit(W);
  }
  /** the tickets set off round it: the hall is dark, all the lights are on it */
  circle(): void {
    this.hall.deep = G.dusk.deep;
    this.hall.find();
  }
  /** it strikes twelve */
  strike(power: number): void {
    this.circle();
    this.hall.bang(power, power);
    this.watch.strike(this.h.coins);
    accent("crown");
  }
  /** the sum stands before it */
  sum(): void {
    this.watch.behind = true;
  }

  // ---- videos ----
  /** The clappers go into the ball; resolves as it bursts, with the place where the video is born. */
  async birth(cells: readonly Cell[], quick: boolean): Promise<{ x: number; y: number }> {
    await this.ball(cells, 0, quick);
    return { x: MID, y: this.ballY };
  }
  /** `n` videos out of the ball: resolves as the last of them is in the counter */
  pour(cells: readonly Cell[], n: number, quick: boolean): Promise<void> {
    return this.ball(cells, n, quick);
  }
  private ball(cells: readonly Cell[], n: number, quick: boolean): Promise<void> {
    this.many = n;
    this.pace = quick ? C.quick : 1;
    this.fast = 1;
    this.asked = false;
    this.named = this.again = this.shut = this.stood = NEVER;
    this.hall.open("videos", MID, this.ballY);
    this.hall.deep = G.dusk.deep;
    this.orb.begin(cells, n);
    accent("reveal");
    return new Promise((done) => (this.done = done));
  }
  /** the ball is no more */
  private burst(): void {
    this.hall.bang(1, this.many ? 1 : O.paper);
    accent("boom");
    haptic("big");
    if (this.many) return;
    this.orb.give();
    this.hall.dim();
    this.shut = O.shut;
    this.finish();
  }
  /** the last video is in its place: the ball bursts behind them, all of them slam, the name falls, then the crown */
  private slam(): void {
    this.orb.blast();
    accent("crown");
    this.h.run();
    this.named = -C.title.at;
    this.again = C.second;
    this.share = 1;
    if (this.many > C.rows[5].of.length + 3) this.hall.fire(G.rockets.n); // not-look: more than five of them
  }
  private over(): void {
    this.orb.give();
    this.crown.step(-1, 0, 0, 0, 1);
    this.named = NEVER;
    this.close();
    this.finish();
  }
  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }

  // ---- a coupon, stars ----
  /** The voucher is whole: the lights of the hall find it at `y`. */
  voucher(y: number): void {
    this.hall.open("coupon", MID, y, K.power, K.dark);
    this.hall.bare = true;
    this.hall.find();
    this.hall.kick();
  }
  /** its seal has struck: paper flies, the name falls into the room over it, which ends at `roof` */
  sealed(roof: number, quick: boolean): void {
    const room = roof - this.top, k = Math.min(1, room / K.room);
    this.hall.bare = false;
    this.hall.bang(K.bang, quick ? K.quick : 1);
    if (!quick) this.again = K.second;
    this.share = K.quick;
    if (k >= K.least && this.whole) this.title.say(words.gala.coupon, MID, this.top + room / 2 + K.down * k, K.k * k);
  }
  /** a good sum runs up at (x, y); `k`: how big it is, 0..1 */
  stars(x: number, y: number, k: number): void {
    this.hall.open("stars", x, y, lerp(S.power[0], S.power[1], k), S.dark);
  }
  /** its last number has struck */
  paid(stars: number, k: number): void {
    this.hall.bang(S.bang, stars >= S.paper ? lerp(S.shoot, 1, k) : 0);
    this.share = k;
    if (stars < S.rockets) return;
    this.again = S.second;
    this.hall.fire(G.rockets.n);
  }

  // ---- every frame ----
  private letter(y: number, last: boolean): void {
    accent(last ? "seal" : "tick");
    haptic(last ? "big" : "tick");
    this.h.quake(last ? G.title.last : G.title.quake);
    if (!last) return;
    fly(this.h.sparks, winLook.streak, MID, y, G.title.streaks);
    this.h.lamps(1);
    this.h.run();
  }
  step(real: number): void {
    const { hall, watch, orb, cards } = this;
    if (!this.on && !(this.whole && this.title.on)) return;
    const dt = real * this.pace * (orb.on || (cards.up && !cards.stands) ? this.fast : 1);
    if (watch.on) watch.heat = this.h.wound();
    watch.step(real);
    orb.step(dt);
    if (this.many && orb.ready && !cards.up) cards.begin(this.many, MID, this.ballY, this.middle + C.down * this.fit(C), this.fit(C));
    hall.hush = orb.on ? orb.hush * O.dim : 0;
    cards.step(dt);
    this.name(dt, real);
    hall.step(real);
    if ((this.again -= real) <= 0) {
      this.again = NEVER;
      hall.shoot(this.share);
    }
    if ((this.shut -= real) <= 0) {
      this.shut = NEVER;
      hall.close();
    }
  }
  /** the videos' name and its crown; how long all of it stands */
  private name(dt: number, real: number): void {
    if (!this.whole) return;
    const { title, crown, cards } = this, was = this.named, k = this.fit(C), y = this.middle - C.title.up * k;
    this.named += dt;
    if (was < 0 && this.named >= 0) {
      title.say(words.gala.videos.replace("{n}", String(this.many)), MID, y, k);
      this.stood = 0;
      this.asked = false;
    }
    title.step(dt);
    if (this.named >= NEVER || this.stood === NEVER) return;
    const left = cards.stands ? 1 : 0;
    crown.step(left ? this.named - C.crown.at : -1, MID, y - abcLook.mid * C.crown.up * k, 0, C.crown.k * k);
    if (!left) return;
    this.stood += real;
    if (this.stood < (this.asked ? C.seen : C.stand)) return;
    title.leave();
    cards.leave();
    this.hall.close();
  }
}

/** how much of a hall a sum of stars gets, 0..1 */
export const grand = (stars: number): number => clamp01(Math.log(stars / S.from) / Math.log(S.rockets / S.from));
