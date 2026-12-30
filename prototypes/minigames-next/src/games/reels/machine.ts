// How «Барабаны» is played: the emerald, rows of spins, the quick and the automatic ones, what a spin gave and how it is shown. The
// result is known before the reels start; everything here only shows it.
import { lock } from "../../core/quality";
import { award, clearAward, musicUnder, sfx } from "../../core/sound";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook, type Sym } from "../../design/parts/reels";
import { endingsLook } from "../../design/parts/reelsEndings";
import { galaLook } from "../../design/parts/reelsGala";
import { quakeLook } from "../../design/parts/reelsQuake";
import { seamsLook } from "../../design/parts/reelsSeams";
import { spinLook } from "../../design/parts/reelsSpin";
import { statesLook } from "../../design/parts/reelsStates";
import { ticketsLook } from "../../design/parts/reelsTickets";
import { tallyLook } from "../../design/parts/reelsTally";
import { winLook } from "../../design/parts/reelsWin";
import { bell, clamp01, lerp, mixTint, smooth } from "../../fx/curves";
import { asks, type Fate, type Fated, type ReelsLine, type ReelsPlay, type SaleTerms } from "../../services/reels";
import type { Acts } from "./acts";
import { demoGrid, demoPlay, PATHS } from "./demoGrid";
import type { ButtonName } from "./desk";
import type { PressGuard } from "./knobs";
import type { Cell } from "./reel";
import { type Gala, grand } from "./gala/gala";
import { greet } from "./greet";
import { pokes } from "./poke";
import { Stage } from "./stage";
import { pairDelay } from "./stops";
import type { Face } from "./states/board";
import { chestsLine, words } from "../../i18n/reels/ru";
import { theme } from "./theme";
import { Visit } from "./visit";
import { onward } from "./wish";

const R = reelsLook, F = R.flow, W = R.win, B = R.bulbs, MID = R.stage.w / 2;
const SURE = 100; // not-look: per cent
/** Gift/prize symbols whose landing flips like a card and builds anticipation (priority: video orb > discount cards > jackpot seven). */
const TEASE_RANK: Partial<Record<Sym, number>> = { orb: 3, cards: 2, seven: 1 };

/** What the player chose, what his last spin stands on and the stars it brought if he did not wait for them: it is all there when he comes back to
 *  the reels. (The chance the gears gave for the next spin is the host's: it outlives the page.) */
const kept: { pack: number; quick: boolean; grid: ReelsPlay["grid"] | null; stars: number; dry: boolean; zeroEpoch: number } = { pack: 0, quick: false, grid: null, stars: 0, dry: false, zeroEpoch: -1 };

export type Note = "late" | "saleOver" | "slow" | "found" | "other";
export type SpinMode = "none" | "real" | "demo";
export type ResultMode = "none" | "real" | "demo";

export interface MachineHost {
  acts: Acts;
  start: ReelsPlay["grid"];
  wallet: () => { stars: number; tries: number };
  /** the tickets that a video can be paid with */
  play: () => Promise<ReelsPlay>;
  failed: (e: unknown) => void;
  paid: (stars: number) => void;
  /** the reels stand on what came, or he has gone from them: the numbers may say the rest of it (tries, a coupon) */
  seen: () => void;
  /** a video, a discount or the gears he left before he saw them: what waits for him, and what is to wait */
  waits: () => ReelsPlay | null; keep: (show: ReelsPlay | null) => void;
  /** how many gears were caught; the chance they add to the next spin, per cent (0: none wait for it) */
  caught: (n: number) => void; chance: () => number;
  /** how many spins until they may jump out (1: after the next one; null: nobody knows, or never) */
  gearsNext: () => number | null;
  /** what came of his choice; the words for a choice that came too late are the host's */
  fate: (f: Fate) => Promise<Fated>;
  /** the prize the reels stand on is out of time */
  over: () => boolean;
  /** a short message over the reels; `missed`: he has gone before he saw what this spin brought */
  note: (n: Note) => void; missed: (show: ReelsPlay) => void;
  /** the reels run to a discount or to one video: the pieces of its chests and its page come */
  comes: (show: ReelsPlay) => void;
  /** the way home */
  away: () => void;
  /** the discount's prices by the server's own count and the chests bought of it already; the red page of a discount or of one video over the
   *  reels (`covered`: they are hidden now), which resolves with the chests that are his */
  sale: (percent: number) => SaleTerms; page: (show: ReelsPlay, covered: () => void) => Promise<{ taken: number; sold: boolean }>;
  /** `pressed`: a press on the emerald opens it, and may not be the last one */ shop: (pressed?: boolean) => Promise<void>; /** the shop of the stars */ topup: () => void;
  /** nothing stands over the reels: no window, the page is on the screen */
  free: () => boolean;
  /** the pictures of the rare shows: nothing if they are here, else when they will be; `show`: when those it needs are on the graphics card too (nothing: it needs none) */
  scenery: (show?: ReelsPlay) => Promise<void> | null;
  /** the way back is not offered while the discount comes */
  arrow: (on: boolean) => void;
  /** a won coupon has flown into the way back: it waits on the main screen */
  home: () => void;
  /** spin, result or availability state changed: scene updates overlays such as the top pill */
  state?: () => void;
  /** app-wide counter bumped whenever shared tries hit or leave 0, even while outside this scene */
  zeroEpoch?: () => number;
}

export class Machine {
  readonly stage: Stage;
  private readonly acts: Acts;
  private pack = 0;
  private total = 1;
  /** spins left in the row */
  private left = 0;
  private quick = false;
  private auto = false;
  private runs = false;
  /** neutral 0-attempts demo spin under way: no near-miss teases, no loss sigh/shrug, never auto-chains into a paid spin */
  private demo = false;
  /** incremented whenever balance transitions 0 -> >0 so any gesture armed in demo/dry mode is invalidated */
  private spendEpoch = 0;
  /** last observed app-wide tries zero-transition epoch */
  private zeroEpoch = -1;
  /** what the reels currently display (separate from current spin and next available action) */
  private result: ResultMode = "none";
  private unlock: (() => void) | null = null;
  get spinMode(): SpinMode {
    return this.demo ? "demo" : this.busy ? "real" : "none";
  }
  get resultMode(): ResultMode {
    return this.result;
  }
  get sleeping(): boolean {
    return this.asleep;
  }
  /** from the press until the last of what it brought has been shown: the picture does not change its sharpness meanwhile (core/quality.ts) */
  get busy(): boolean {
    return this.runs;
  }
  set busy(on: boolean) {
    this.runs = on;
    if (on) this.unlock ??= lock(true);
    else this.loose();
  }
  private loose(): void {
    this.unlock?.();
    this.unlock = null;
  }
  /** what is counted for the owner */
  private readonly visit = new Visit();
  demoBuy(): void {
    this.visit.demoBuy();
  }
  private skip: (() => void) | null = null;
  /** the emerald was pressed while a win still stood: the next spin starts at once */
  private again = false;
  /** a press came while the last reel still rang and there was nothing to hurry yet: the win is hurried from its first moment */
  private early = false;
  /** the player has ended the row: this spin is its last */
  private ended = false;
  /** the win stands: a press starts the next spin */
  private stands = false;
  /** won in this spin and not in the wallet yet */
  private owed = 0;
  /** what this spin brought besides stars, until it is before the player's eyes */
  private due: ReelsPlay | null = null;
  /** the scene has gone: what comes from the server later is nobody's */
  private dead = false;
  /** the won stars are in the air: the wallet waits for them */
  private flying = false;
  /** how many big wins he has seen in this visit in the quick mode */
  private seen = 0;
  /** the chance the caught gears gave stands in the counter */
  private get promised(): boolean {
    return this.stage.counter.vows;
  }
  /** a chance waits for the next spin: the light on the arch and round the ruby lives until it is thrown */
  private set promised(on: boolean) {
    this.stage.counter.vows = this.stage.gears.vow.kept = on;
  }
  private readonly won = new Set<Cell>();
  private dark = 0;
  /** it is a big win or a discount: the night round it is warm, as its show is; an ordinary win: the losers stay jewels, the drums take the winners' light */
  private big = false;
  private bright = false;
  /** when the counter may begin, s after the beam has set off; 0: it has not */
  private laid = 0;
  /** it sets off in the next frame */
  private sets = false;
  private ground = 0;
  /** how far each cell is from the heart of the win, 0..1: the dark goes in to it from the edges, the light comes back out of it */
  private readonly far = new Float32Array(R.cols.length * 8); // not-look: room for the cells of every reel
  private readonly tense = { on: false, tick: 0 };
  /** the pictures of what comes are on their way to the graphics card */
  private late: Promise<void> | null = null;
  /** what this spin gives, as soon as it is known */
  private shown: ReelsPlay | null = null;
  private pace: number = B.calm;
  /** the lamps blaze at a blow and go out softly */
  private blaze = 0;
  /** what is won stands in the counter: how much of the joy of it is left on the arch's word */
  private glad = 0;
  /** s since the last star of a great win: they go out and blaze, twice */
  private wink = Infinity;
  private clock = 0;
  /** s since nothing came: the lamps' sigh */
  private sigh = Infinity;
  private stars = 0;
  private tries = 0;
  /** what the reels stand on came by itself, not after a press: it starts nothing before a tap */
  private waited = false;
  /** no prize can be given now: the emerald sleeps until he is back */
  private asleep = false;
  /** the reels have not stood on it yet: who goes now is told at the home what it brought */
  private unseen: ReelsPlay | null = null;
  /** the tickets the console says there are: won ones are his at once, it counts them as they strike it (`held`: till then it waits for them) */
  private told = 0;
  private held = false;
  constructor(private readonly h: MachineHost) {
    this.acts = h.acts;
    // A settled win must not reappear under the demo label. Keep the field for a real result still due.
    if (kept.grid && h.wallet().tries < 1 && !kept.stars && !h.chance() && !h.waits()) kept.grid = null;
    this.stage = new Stage(h.acts, kept.grid ?? h.start, {
      press: () => this.press(), button: (b) => this.button(b), guard: (who) => this.pressGuard(who), rowGoes: () => this.rowGoes(), hit: (i) => this.struck(i), tense: () => this.strain(), pairTense: () => this.strainPair(), lamps: (k) => void (this.blaze = Math.max(this.blaze, k)), hurry: () => this.nudge(),
      coupon: { blown: () => this.struckWhole(), sealed: (n) => this.stamped(n), goes: () => {
        this.stage.gala.close();
        this.fade(0, F.dawn);
      }, taken: () => h.home() },
      gala: { come: (n) => this.counts(n), home: () => this.stage.counter.punch() },
      touch: () => {
        const { wind } = this.stage, G = R.console;
        if (!wind.on || (this.rowGoes() && !wind.brisk)) wind.sound.touch();
        // the last reel still rings after nothing: this press is for the next spin, which starts as soon as it stands
        if (wind.struckAll && !this.rowGoes()) {
          if (!this.demo && this.tries >= 1) this.wish();
          return false;
        }
        return wind.on && (wind.brisk || !this.rowGoes()) && wind.tap(MID, this.stage.deskY + G.gem.hitY * G.k);
      },
    });
  }
  private pressGuard(who: "gem" | ButtonName): PressGuard {
    return () => {
      const dry = this.tries < 1;
      if (who === "auto" && (this.asleep || (!this.auto && (dry || this.demo)))) return null;
      const epoch = this.spendEpoch, demo = this.demo, chosen = this.chosen(), auto = this.auto, asleep = this.asleep, board = this.stage.board.says;
      return () => {
        if (epoch !== this.spendEpoch) return false;
        const dryNow = this.tries < 1;
        if (who === "gem") {
          if (dry !== dryNow || demo !== this.demo || asleep !== this.asleep || board !== this.stage.board.says) return false;
          if (!dry && chosen !== this.chosen()) return false;
          return true;
        }
        if (who === "auto") return dry === dryNow && !demo && !this.demo && auto === this.auto && asleep === this.asleep;
        if (who === "minus" || who === "plusB") return dry === dryNow && !demo && !this.demo && chosen === this.chosen();
        return true;
      };
    };
  }
  private hasReward(show: ReelsPlay): boolean {
    return Boolean(show.lines.length || show.stars || show.tries || show.coupon || show.video || show.videos || show.sale || show.catch || show.other);
  }
  /** The theatre is put together a part at a time (`Stage.parts`), then it takes what he left there the last time. */
  *parts(): Generator<void, void> {
    const { h } = this;
    yield* this.stage.parts();
    this.stage.field.addChild(pokes(this.stage, () => !this.busy && !this.left && this.stage.landed && this.dark === 0));
    const w = h.wallet();
    const epoch = h.zeroEpoch?.() ?? kept.zeroEpoch;
    this.stars = w.stars;
    this.tries = this.told = w.tries;
    this.zeroEpoch = epoch;
    if (w.tries < 1) {
      kept.dry = true;
      kept.pack = 0;
      kept.zeroEpoch = epoch;
    } else if (kept.dry || (kept.zeroEpoch !== -1 && kept.zeroEpoch !== epoch)) {
      kept.dry = false;
      kept.pack = 0;
      kept.zeroEpoch = epoch;
    } else if (kept.zeroEpoch === -1) {
      kept.zeroEpoch = epoch;
    }
    this.stage.desk.show("stars", w.stars, true);
    this.stage.desk.show("tickets", w.tries, true);
    this.pack = kept.pack;
    if (kept.quick) this.stage.desk.toggle("fast", (this.quick = true));
    const chance = h.chance();
    if (chance) {
      this.promised = true;
      this.result = "real";
      this.stage.counter.say([...(chance < SURE ? ["+"] : []), ...String(chance), "%"]);
    } else if (kept.stars) {
      this.result = "real";
      this.stage.counter.set(kept.stars);
    } else if (h.waits()) {
      this.result = "real";
    }
    kept.stars = 0;
    this.stage.desk.show("bet", this.chosen(), true);
    this.showPack();
  }
  /** the wallet has changed */
  sync(): void {
    const w = this.h.wallet(), { desk } = this.stage;
    const epoch = this.h.zeroEpoch?.() ?? this.zeroEpoch;
    const crossedZero = epoch !== this.zeroEpoch;
    const refilled = (this.tries < 1 || kept.dry || crossedZero) && w.tries > 0;
    if (w.stars !== this.stars && !this.flying) {
      // won ones: it runs until the last of them has come
      desk.show("stars", w.stars, false, this.stage.flock.left || undefined);
      if (w.stars > this.stars) desk.hopIcon("star");
    }
    if (w.tries !== this.told && !this.held) {
      desk.show("tickets", (this.told = w.tries));
      desk.hopIcon("ticket");
    }
    if (!this.flying) this.stars = w.stars;
    this.tries = w.tries;
    this.zeroEpoch = epoch;
    if (w.tries < 1) {
      kept.dry = true;
      kept.zeroEpoch = epoch;
      this.pack = kept.pack = 0;
    } else if (refilled) {
      kept.dry = false;
      kept.zeroEpoch = epoch;
      this.spendEpoch++;
      this.pack = kept.pack = 0;
      this.setAuto(false);
      this.left = 0;
      this.again = false;
      this.early = false;
      this.ended = false;
      desk.cancelPresses();
    }
    if (!this.busy && !this.left) {
      const chance = this.h.chance();
      if (chance > 0 && !this.promised) {
        this.promised = true;
        this.result = "real";
        this.stage.counter.say([...(chance < SURE ? ["+"] : []), ...String(chance), "%"]);
      } else if (chance === 0 && this.promised) {
        this.promised = false;
        this.stage.counter.set(0);
        if (!this.shown || !this.hasReward(this.shown)) this.result = "none";
      }
      this.showPack();
    } else this.mark();
  }

  // ---- the row ----
  /** how many spins of the row come after this one */
  private get more(): number {
    return this.busy && !this.shown ? Math.max(0, this.left - 1) : this.left;
  }
  private rowGoes(): boolean {
    return this.more > 0 || this.auto;
  }
  /** the emerald and the row's buttons show what they do now */
  private mark(): void {
    const { desk, wind, late } = this.stage, idle = !this.busy && !this.left, dry = this.demo || this.told < 1, auto = this.auto && !dry, row = auto || this.more > 0;
    desk.mode(this.asleep || this.stage.board.calls ? "rest" : row ? (auto ? "auto" : "row") : idle || (this.stands && !dry) ? "rest" : !wind.on ? "show" : this.ended ? "last" : late ? "wait" : "run", this.more);
    desk.invite(!this.busy && this.told < 1);
    desk.able("minus", idle && this.chosen(0) < this.chosen());
    desk.able("auto", !dry || this.auto);
    desk.able("plusB", idle && this.chosen(R.packs.length - 1) > this.chosen());
    this.h.state?.();
  }
  /** how many spins the emerald starts: never more than there are tickets */
  private chosen(at = this.pack): number {
    return Math.max(1, Math.min(R.packs[at], this.tries));
  }
  private showPack(): void {
    const n = this.chosen(), { desk } = this.stage;
    if (desk.bet !== n) {
      desk.show("bet", n);
      desk.hopIcon("bet");
    }
    if (!this.left) desk.row(n, this.tries ? n : 0);
    this.mark();
  }
  private setPack(d: 1 | -1): void {
    if (this.busy || this.left) return this.stage.desk.jam(0);
    const was = this.chosen();
    let n = this.pack + d;
    while (R.packs[n] !== undefined && this.chosen(n) === was) n += d;
    if (R.packs[n] === undefined) {
      this.stage.desk.jam(d);
      // a longer row there would be, but for the tickets
      if (d > 0 && R.packs[this.pack + d]) this.wanting();
      return;
    }
    this.pack = kept.pack = n;
    kept.zeroEpoch = this.zeroEpoch;
    this.showPack();
  }
  private button(b: ButtonName): void {
    this.stage.wind.meant();
    this.stage.win.together();
    if (this.asleep && b === "auto") return this.stage.desk.refuse();
    accent(b === "minus" || (b === "fast" && this.quick) || (b === "auto" && this.auto) ? "off" : "switch");
    if (b === "minus") this.setPack(-1);
    else if (b === "plusB") this.setPack(1);
    else if (b === "plusS") this.h.topup();
    else if (b === "plusT") void this.h.shop();
    else if (b === "fast") this.stage.desk.toggle("fast", (this.quick = kept.quick = !this.quick));
    else if (this.auto) this.endRow();
    else if (this.tries < 1) return;
    else {
      this.setAuto(true);
      // now a press ends the row: nothing may call for one
      this.stage.wind.silence();
      // a row that runs goes on by itself
      if (!this.busy && !this.left) this.begin();
      else this.mark();
    }
  }
  private setAuto(on: boolean): void {
    if (on !== this.auto) this.stage.desk.toggle("auto", (this.auto = on));
  }
  /** The emerald starts the row. While the reels run it ends the row after this spin (a single spin it winds), while a win is shown it hurries it. */
  press(): void {
    const { wind, gears, board, desk } = this.stage;
    if (this.asleep) return desk.refuse();
    if (board.calls) return board.press();
    if (gears.on || board.says === "many") return;
    if (wind.on) return void (this.rowGoes() && !wind.slipped && this.endRow());
    if (wind.drumming) return;
    if (this.skip) {
      this.wish();
      clearAward();
      return this.skip();
    }
    if (this.rowGoes()) return this.endRow();
    if (!this.busy) this.begin();
    // the reels stand, and what they stand on has not begun yet
    else this.wish();
  }
  private begin(): void {
    if (this.owes()) return;
    this.left = this.total = this.chosen();
    void this.spin();
  }
  /** The one way to end a row: no other spin of it comes, automatic or not, and it is seen at once. */
  private endRow(): void {
    this.stage.wind.meant();
    this.stage.wind.silence();
    this.left = 0;
    this.setAuto(false);
    this.ended = this.busy;
    if (this.busy) {
      this.stage.desk.row(this.total, 0);
      return this.mark();
    }
    this.stage.wind.reset();
    this.showPack();
    this.rests();
  }
  /** nobody spins on: once the last star is home the light comes back by itself; several lines are shown one by one before that */
  private rests(): void {
    const { shown } = this, { win, flock } = this.stage;
    if (this.dark > 0) this.acts.call(Math.max(this.shown?.lines.length ? flock.left + F.savour.s : F.glowS, win.tour(flock.left)), () => void (this.busy || this.left || this.shown !== shown || this.afterglow()));
  }
  /** A press while the last reel still rings, or before what it stands on begins. With nothing to show the next spin starts at once; a win on the line is struck at once, and one that
   *  is shown whole is not waited for either. Not one of the many taps that wound the reels, nor one before a prize or the gears. `calls`: it was the emerald, the reels start no spin */
  private wish(calls = true): void {
    const { shown } = this, { wind, win } = this.stage;
    if (!shown || wind.winding) return;
    if (shown.stars || shown.tries) {
      // the beam runs already: its line stands now
      if (this.laid > 0 && !this.early) win.hurry();
      this.early = true;
    }
    if (calls && !this.demo && this.tries >= 1 && onward(shown, this.quick)) this.again = true;
  }
  /** a tap on the reels hurries the win on them, but starts no spin; one that the emerald has asked for still comes */
  private nudge(): void {
    const was = this.again, { win, wind } = this.stage;
    win.together();
    if (this.busy && !this.skip) this.wish(false);
    if (wind.drumming) return;
    if (this.skip) {
      clearAward();
      this.skip();
    }
    this.again = was;
  }
  /** `greeted`: the reels have just greeted him after a prize's own scene */
  private next(greeted = false): void {
    const { acts } = this, { wind } = this.stage, out = this.tries < 1 && (this.auto || this.again || this.left > 0);
    if (this.tries < 1) this.setAuto(false);
    if (this.auto && !this.left) this.left = this.total = this.chosen();
    if (this.again && !this.left) this.left = this.total = this.chosen();
    if (this.tries < 1) this.left = 0;
    const at = this.again;
    this.again = false;
    this.mark();
    if (!this.left) {
      wind.reset();
      // the tickets are gone before the player wanted it: the console says so
      if (out) {
        haptic("press");
        this.wanting();
      }
      acts.call(F.rest, () => void (this.busy || this.left || this.showPack()));
      this.rests();
      return;
    }
    const go = (): void => {
      if (!this.left || this.busy) return;
      if (this.h.free()) void this.spin();
      else acts.call(F.rest, go);
    };
    acts.call(at ? 0 : greeted ? seamsLook.next : this.quick ? F.nextQuick : wind.wound ? R.wind.rowPause : F.next, go);
  }
  /** more tickets are wanted: the plus beside them calls for attention */
  private wanting(): void {
    const { desk } = this.stage;
    desk.hopIcon("ticket");
    desk.call("plusT");
  }
  /** nothing that waits for the finger, and no prize, may begin under a window */
  private async clearView(): Promise<void> {
    if (this.h.free()) return;
    while (!this.h.free()) await this.acts.wait(F.clear.look);
    await this.acts.wait(F.clear.s);
  }

  // ---- what he left before he saw it ----
  /** It comes before any other spin, and for no ticket. It says whether there was something. */
  private owes(): boolean {
    const show = this.h.waits();
    if (!show || this.busy || this.asleep) return false;
    this.h.keep(null);
    if (show.lapsed) {
      this.tooLate(show);
      return true;
    }
    this.waited = true;
    // the reels stand on it, unless he was back before the answer came: then they run to it
    if (this.stage.reels.every((r, c) => show.grid.every((g, row) => r.row(row).id === g[c]))) void this.resume(show);
    else {
      this.left = this.total = 1;
      if (show.found) this.h.note("found");
      void this.spin(show);
    }
    return true;
  }
  private async resume(show: ReelsPlay): Promise<void> {
    this.busy = true;
    this.result = "real";
    this.shown = this.due = show;
    this.clear();
    this.mark();
    this.h.comes(show);
    this.ahead(show);
    this.h.seen();
    while (!this.stage.landed) await this.acts.wait(F.rest);
    this.late = this.h.scenery(show);
    if (!this.h.scenery()) await this.onCard();
    await this.give(show);
  }
  /** he goes before he has seen what the spin brought; its stars are paid, the rest waits for him */
  private leave(show: ReelsPlay): void {
    if (!asks(show) && !show.catch) return;
    kept.grid = show.grid;
    this.h.keep(show.stars || show.tries || show.coupon ? { ...show, stars: 0, tries: 0, coupon: 0, lines: [] } : show);
  }

  /** Neutral endless demo spin at 0 attempts: full smooth reel animation, zero prizes, zero network calls, gears chance preserved. */
  private async demoSpin(): Promise<void> {
    this.visit.demoSpin();
    this.demo = true;
    this.busy = true;
    this.result = "demo";
    this.ended = this.stands = this.early = this.warned = false;
    this.waited = false;
    const { desk, counter, reels, wind } = this.stage, quick = this.quick, gap = quick ? spinLook.gap.quick : spinLook.gap.normal;
    this.pace = B.spin;
    this.clear();
    if (!this.promised && counter.speaks) counter.set(0);
    else if (!this.promised && counter.value > 0) counter.clear(R.arch.counter.wipe.hold);
    haptic("spinStart");
    desk.go();
    this.stage.launch(quick, quick, gap, false);
    this.shown = null;
    this.asking = Infinity;
    const over = wind.start(quick, false, false);
    this.mark();
    reels.forEach((r, i) => r.start(i * gap));
    await this.acts.wait(quick ? spinLook.demoSpinS.quick : spinLook.demoSpinS.normal);
    if (this.dead) return;
    const grid = demoGrid(), show = demoPlay(grid);
    reels.forEach((r, i) => r.aim(grid.map((g) => g[i])));
    this.shown = show;
    kept.grid = show.grid;
    this.waits = [];
    this.pairWait = null;
    this.stage.pairWait = false;
    this.stage.peekTease.clear();
    this.left = 0;
    desk.row(1, 0);
    this.mark();
    wind.aim(0, 0);
    await over;
    this.pace = B.calm;
    this.demo = false;
    if (this.dead) return;
    this.busy = this.stands = this.waited = false;
    this.left = 0;
    this.again = false;
    this.setAuto(false);
    desk.cancelPresses();
    wind.reset();
    this.showPack();
  }

  // ---- one spin ----
  /** `ready`: what it brings is known already, and paid for */
  private async spin(ready: ReelsPlay | null = null): Promise<void> {
    if (this.busy) return;
    if (this.tries < 1 && !ready) return this.demoSpin();
    this.busy = true;
    this.ended = this.stands = this.early = this.warned = false;
    if (!ready) this.waited = false;
    const { desk, counter, reels, wind } = this.stage, quick = this.quick, next = this.left < this.total, gap = quick ? spinLook.gap.quick : spinLook.gap.normal;
    // known before the spin is asked for, which counts it
    const gears = ready ? !!ready.catch : this.h.gearsNext() === 1;
    // the reels start under the finger; what they will stand on comes while they run
    const asked = ready ?? this.h.play(), was = reels.map((r) => R.cols.map((_, row) => r.row(row).id)), charged = this.promised;
    this.pace = B.spin;
    this.clear();
    this.promised = false;
    if (!charged && counter.speaks) counter.set(0);
    else if (counter.value > 0) counter.clear(R.arch.counter.wipe.hold);
    haptic("spinStart");
    desk.go();
    this.stage.launch(quick, quick || next, gap, charged);
    counter.burns = charged ? spinLook.charged.heat : 0;
    this.shown = null;
    this.asking = 0;
    const over = wind.start(quick, next, gears);
    this.mark();
    reels.forEach((r, i) => r.start(i * gap));
    let show: ReelsPlay | null = null, wrong: unknown = null;
    try {
      show = await asked;
      if (!this.dead) {
        this.h.comes(show);
        this.ahead(show);
      }
      // on a slow net the rare show's pictures may still be on their way: the reels run until they are here
      this.late = this.h.scenery(show);
      if (this.late) await Promise.race([this.late, this.acts.wait(F.patience)]);
    } catch (e) {
      wrong = e;
    }
    // gone before it was known what came: it is the player's all the same
    if (this.dead) {
      if (show?.stars) this.h.paid(show.stars);
      this.h.seen();
      if (show) this.h.missed(show);
      return void (show && this.leave(show));
    }
    reels.forEach((r, i) => r.aim(show ? show.grid.map((g) => g[i]) : was[i]));
    this.shown = show;
    this.asking = Infinity;
    this.pairWait = null;
    this.stage.pairWait = false;
    this.stage.peekTease.clear();
    if (show) {
      kept.grid = show.grid;
      // what waited for him was counted in the visit that brought it
      if (!ready) this.visit.spin(show, !next, quick, next || this.auto);
      this.waits = show.lines.filter((l) => l.n >= R.cols.length - 1);
      this.pairWait = this.findPairWait(show);
      // Near-miss tape teaser: when reel 2 or reel 3 misses a teased gift symbol, flash that symbol right next to the stopped window
      if (this.pairWait) reels[2].tease(this.pairWait.sym, this.pairWait.path[2]);
      const miss4 = this.waits.find((l) => l.n === R.cols.length - 1);
      if (miss4) reels[3].tease(show.grid[miss4.path[0]][0], miss4.path[3]);
      this.owed = show.stars;
      this.due = this.unseen = show;
      // the row may have been ended before the answer came
      this.left = Math.max(0, this.left - 1);
      // one by one without an end: there is nothing to count
      if (this.auto && this.total === 1) desk.row(0, 0);
      else desk.row(this.total, this.left);
      this.mark();
    }
    wind.aim(show ? this.strainS(show, quick) : 0, show ? this.pairStrainS(show, quick) : 0);
    await over;
    this.pace = B.calm;
    counter.burns = 0;
    if (!show) {
      // it was not spent: it is for the next one, unless the server knows nothing of it any more
      this.promised = charged && this.h.chance() > 0;
      if (charged && !this.promised) counter.set(0);
      this.result = this.promised ? "real" : "none";
      this.busy = false;
      this.left = 0;
      this.setAuto(false);
      this.showPack();
      return this.h.failed(wrong);
    }
    this.held = !!show.tries;
    this.h.seen();
    this.visit.tapped(wind.taps);
    this.mark();
    if (charged && !show.stars) counter.set(0);
    await this.give(show);
  }
  /** what it gave is shown, one thing after another, and the next spin comes */
  private async give(show: ReelsPlay): Promise<void> {
    // no win plays under a window: the winners glow in their places until it has gone
    if (show.lines.length) await this.clearView();
    this.unseen = null;
    if (show.late) this.tooLate(show);
    if (show.other) this.h.note("other");
    if (show.video && this.h.scenery()) await this.coming(show);
    if (!asks(show) || await this.called(show, show.sale ? "sale" : null)) {
      if (show.lines.length) await this.celebrate(show);
      if (show.videos) await this.many(show, show.videos);
      if (show.sale || show.video) await this.page(show);
    } else {
      // it is the player's all the same, in the chat, or it is gone
      this.due = null;
      this.laid = 0;
      this.clear();
      this.tooLate(show);
    }
    if (show.catch) {
      await this.savour();
      await this.called(show, "gears");
      await this.gears();
    }
    this.result = this.hasReward(show) || this.promised || this.h.chance() > 0 ? "real" : "none";
    this.busy = this.stands = this.waited = false;
    this.next(show.video || !!show.sale);
  }

  // ---- what the machine says for itself (states/board.ts) ----
  private tooLate(show: ReelsPlay): void {
    this.h.note(show.kind === "discount" || show.sale ? "saleOver" : "late");
  }
  /** The words with a number in them are made while the reels still run, not in the frame their board opens. */
  private ahead(show: ReelsPlay): void {
    const { board } = this.stage, { many } = words.boards, { one } = words;
    if (show.sale) board.write("sale", "line", chestsLine(R.sale.n - this.h.sale(show.sale).taken.length));
    if (show.videos) {
      // one comes so only from an archive too small for three chests
      const { title, line, btns } = show.videos === 1 ? one : many;
      board.write("many", "title", title.replace("5", String(show.videos)));
      board.write("many", "line", line);
      board.write("many", "main", btns[0]);
      board.write("many", "other", btns[1]);
    }
  }
  /** A prize that came by itself, and one whose pictures are still on their way, wait for one tap; null: nothing is waited for. False: its time was over meanwhile. */
  private async called(show: ReelsPlay, face: Face | null): Promise<boolean> {
    const { board, wind, win } = this.stage, { acts, h, laid } = this;
    if (!face || !(this.waited || h.scenery())) return true;
    if (this.auto) this.stopRow();
    const rows = show.lines.flatMap((l) => l.path.slice(0, l.n));
    // they have just stood: the beam strikes every winner first, no board comes over one that still turns
    if (laid) await acts.wait(Math.max(0, F.say - win.since));
    // the finger last: a board never opens under one that has begun to tap meanwhile
    await wind.handsOff();
    await this.clearView();
    if (!laid) this.under(show);
    this.again = false;
    // asked only now: the pictures may have come while it waited
    if (h.scenery()) await this.fetched(rows);
    await this.onCard();
    const tap = board.open(face, rows);
    this.mark();
    await tap;
    this.mark();
    return !asks(show) || !h.over();
  }
  /** its pictures are still on their way: a board says so till they are here */
  private async fetched(rows: readonly number[]): Promise<void> {
    void this.stage.board.open("coming", rows);
    this.mark();
    while (this.h.scenery()) await this.acts.wait(F.clear.look);
  }
  /** the same for a won video, which no board calls: its winners are struck first, and then it goes on by itself */
  private async coming(show: ReelsPlay): Promise<void> {
    if (this.laid) await this.acts.wait(Math.max(0, F.say - this.stage.win.since));
    await this.fetched(show.lines.flatMap((l) => l.path.slice(0, l.n)));
    await this.onCard();
    this.stage.board.close();
  }
  /** before a board opens, not under it: the pictures of what comes are on the graphics card (he may be gone by then: `acts` waits for ever) */
  private async onCard(): Promise<void> {
    await this.late;
    await this.acts.wait(0);
  }
  /** the reels in the dusk under a board, what has won in the light */
  private under(show: ReelsPlay): void {
    this.won.clear();
    for (const l of show.lines) for (let c = 0; c < l.n; c++) this.won.add(this.stage.reels[c].row(l.path[c]));
    this.bright = this.big = false;
    this.fade(statesLook.dusk, F.offS);
  }
  /** no more spins of this row come */
  private stopRow(): void {
    this.left = 0;
    this.again = false;
    this.setAuto(false);
    this.stage.desk.row(this.total, 0);
    this.mark();
  }
  /** Several videos at once: one choice for all of them, and no clock. Who does not choose gets them in the chat. */
  private async many(show: ReelsPlay, n: number): Promise<void> {
    const { board, counter, desk, wind } = this.stage;
    await wind.handsOff();
    await this.clearView();
    desk.sleep(true);
    const { gala } = this;
    if (gala) {
      // each of them is seen, and is his, before anything is asked
      this.settle();
      this.skip = () => gala.hurry();
      await gala.pour([...new Set(show.lines.flatMap((l) => l.path.slice(0, l.n).map((r, c) => this.stage.reels[c].row(r))))], n, this.quick);
      this.skip = null;
    }
    counter.say(["video", "×", ...String(n)]);
    this.cheer(1);
    const sell = (await board.open("many", show.lines.flatMap((l) => l.path.slice(0, l.n)))) === "other";
    this.due = null;
    this.visit.fate(sell ? "sell" : "keep", n);
    if (sell) void this.sells(n);
    else void this.h.fate("keep");
    desk.sleep(false);
    this.clear();
    this.revive();
  }
  /** so many videos have come out of the ball */
  private counts(n: number): void {
    this.stage.counter.say(["video", "×", ...String(n)]);
    this.stage.counter.punch();
  }
  /** The hall of the great gifts: not before its pictures are here. */
  private get gala(): Gala | null {
    return this.h.scenery() ? null : this.stage.gala;
  }
  /** The key is his when the server says so: until then the counter does not. */
  private async sells(n: number): Promise<void> {
    const { shown } = this, { counter } = this.stage, sold = (await this.h.fate("sell")) === "sold";
    if (this.dead || this.shown !== shown) return;
    if (!sold) return counter.set(0);
    counter.say(["key", "×", ...String(n)]);
    counter.punch();
  }
  /** No prize can be given now: nothing was spent, what the gears gave stays. The emerald sleeps until he comes in, or back to the app. */
  sleep(): void {
    const { board, desk } = this.stage;
    if (this.asleep) return;
    this.asleep = true;
    desk.doze(1);
    this.won.clear();
    this.fade(statesLook.dusk, F.offS);
    this.mark();
    sfx("deny");
    haptic("error");
    void board.open(this.h.chance() ? "saved" : "over").then((a) => a && this.h.away());
  }
  wake(): void {
    const { board, desk } = this.stage;
    if (!this.asleep) return;
    this.asleep = false;
    board.close();
    desk.wake();
    this.clear();
    this.mark();
  }

  // ---- three alike, and the fourth reel still runs (plus two gift symbols waiting for the third reel) ----
  private waits: readonly ReelsLine[] = [];
  /** 2 matching gift symbols on reels 0–1 along a valid payline that miss on reel 2 (near-miss anticipation + video preview flip & fly-away) */
  private pairWait: { readonly path: readonly [number, number, number, number]; readonly sym: Sym } | null = null;
  /** how long the wait lasts */
  private strained = 0;
  private findPairWait(show: ReelsPlay): { readonly path: readonly [number, number, number, number]; readonly sym: Sym } | null {
    // Only tease reel 2 on spins that do not already have a 3-in-a-row line forming
    if (this.waits.length) return null;
    let best: { readonly path: readonly [number, number, number, number]; readonly sym: Sym } | null = null;
    let bestRank = 0;
    for (const path of PATHS) {
      const a = show.grid[path[0]][0], b = show.grid[path[1]][1], c = show.grid[path[2]][2];
      const rank = a === b && c !== a ? (TEASE_RANK[a] ?? 0) : 0;
      if (rank > bestRank) {
        bestRank = rank;
        best = { path, sym: a };
      }
    }
    return best;
  }
  private pairStrainS(show: ReelsPlay, quick: boolean): number {
    return pairDelay(quick, !!this.pairWait, this.waits.some((l) => show.grid[l.path[0]][0] === "orb"));
  }
  private strainPair(): void {
    if (this.stage.wind.brisk) return;
    const { reels } = this.stage, PT = spinLook.peekTease, PB = spinLook.hope.pairBeat;
    const show = this.shown, orbWin = show ? this.waits.find((l) => show.grid[l.path[0]][0] === "orb") : null;
    const target = this.pairWait ? this.pairWait : orbWin ? { path: orbWin.path, sym: "orb" as Sym } : null;
    if (!target) return;
    this.stage.pairWait = true;
    // Spotlight the 2 matched gift symbols AND the creeping 3rd reel while dimming the background into focus
    this.won.clear();
    this.won.add(reels[0].row(target.path[0]));
    this.won.add(reels[1].row(target.path[1]));
    for (const c of reels[2].cells) this.won.add(c);
    this.bright = false;
    this.fade(target.sym === "orb" ? PT.dim2 : PB.dim, target.sym === "orb" ? PT.dimS : PB.dimS);
    this.stage.pulse();
    accent("breath");
    haptic("tick");
  }
  private strainS(show: ReelsPlay, quick: boolean): number {
    const T = R.wind.tense;
    if (!this.waits.length) return 0;
    // the more is at stake, the longer
    let s: number = quick ? T.quick : T.horse;
    if (!quick) for (const l of this.waits) {
      const id = show.grid[l.path[0]][0];
      s = Math.max(s, id === "seven" ? T.seven : id === "horse" ? T.horse : T.s);
    }
    return this.strained = s;
  }
  /** The reel `i` has struck: when 2+ video orbs align they flip into live video preview plates in a dimmed spotlight; on a miss they fold and fly away. */
  private struck(i: number): void {
    const { reels, spin, peekTease } = this.stage, show = this.shown, last = R.cols.length - 1;
    const { wind } = this.stage;
    wind.sound.strike(i, wind.stops.common(i));
    // light, light, light, then heavier; the heaviest is for a line that is whole
    haptic(i < last ? "press" : this.waits.some((l) => l.n > last) ? "big" : "spinStart");
    this.stage.desk.moves.struck(i, this.stage.wind.brisk ? 0.6 : 1); // not-look: the quick mode strikes more softly
    if (i === last) {
      this.stage.pairWait = false;
      musicUnder("rest");
      this.stage.lamps.chasing = false;
      this.stage.counter.burns = 0;
      this.relax();
      // the beam does not wait for the reel to come to rest: it sets off with its blow, as soon as its cells stand where they belong
      this.sets = !!show?.lines.length && this.h.free();
      // nothing came, but the gears: the loss is seen first, then the glove calls the velvet
      if (show?.catch && !show.lines.length && this.h.free()) {
        const S = spinLook.reel.shrug;
        this.sigh = -S.at;
        this.stage.reels.forEach((r, i) => r.take(endingsLook.manners.shrug, S.at + i * S.reel));
        // not over a board that waits for his tap: they come after it
        if (!this.waited && !this.h.scenery()) this.stage.gears.summon(true);
      }
      if (show && !show.lines.length && !show.catch && !this.demo) {
        if (!wind.brisk && !this.rowGoes()) accent("miss");
        this.stage.desk.moves.lose();
        this.sigh = -endingsLook.sigh;
        this.stage.endings.begin(show.grid, this.stage.wind.brisk, !this.rowGoes());
      }
      return;
    }
    if (this.demo) return;
    if (i === last - 1 && this.stage.wind.stops.lags) this.stage.pulse();
    if (!show || this.stage.wind.brisk) return;
    const up = (c: number, r: number, more: number, held: boolean, wait: number): void => spin.hope(reels[c].row(r), reels[c].rest(r), more, held, wait);
    const BL = spinLook.hope.build, PT = spinLook.peekTease;
    if (i === 0) {
      // Stage 1: if reel 0 lands a video orb, spin-flip it into a live preview WITHOUT dimming or slowing down (light hook!)
      const orbWin = this.waits.find((l) => show.grid[l.path[0]][0] === "orb");
      const row = orbWin ? orbWin.path[0] : this.pairWait?.sym === "orb" ? this.pairWait.path[0] : show.grid.findIndex((r) => r[0] === "orb");
      if (row >= 0) peekTease.flip(0, reels[0].row(row), reels[0].rest(row), 0);
      return;
    }
    if (i === 1) {
      // Stage 2: if 2 video orbs align on reels 0–1, reel 1 also flips into a live preview while background dims and reel 2 slows down
      const orbWin = this.waits.find((l) => show.grid[l.path[0]][0] === "orb");
      if (orbWin) {
        peekTease.flip(0, reels[0].row(orbWin.path[0]), reels[0].rest(orbWin.path[0]), 0);
        peekTease.flip(1, reels[1].row(orbWin.path[1]), reels[1].rest(orbWin.path[1]), 0);
        this.won.clear();
        this.won.add(reels[0].row(orbWin.path[0]));
        this.won.add(reels[1].row(orbWin.path[1]));
        for (const c of reels[2].cells) this.won.add(c);
        this.bright = false;
        this.fade(PT.dim2, PT.dimS);
        return;
      }
      if (this.pairWait?.sym === "orb") {
        const { path } = this.pairWait;
        peekTease.flip(0, reels[0].row(path[0]), reels[0].rest(path[0]), 0);
        peekTease.flip(1, reels[1].row(path[1]), reels[1].rest(path[1]), 0);
        return;
      }
      // Reel 1 did not extend a Stage-1 single video orb: fold & fly away quietly without dimming or miss audio
      if (peekTease.active) peekTease.miss();
      if (this.waits.length) {
        for (const l of this.waits) {
          up(0, l.path[0], BL.plain, false, 0);
          up(1, l.path[1], BL.plain, false, spinLook.hope.leap.lag);
        }
        return;
      }
      if (this.pairWait) {
        const { path } = this.pairWait;
        up(0, path[0], BL.two, true, 0);
        up(1, path[1], BL.two, true, spinLook.hope.leap.lag);
        return;
      }
      const near = (r: number, q: number): boolean => show.grid[r][0] === show.grid[q][1] && Math.abs(r - q) < 2;
      let r = 0, q = 0;
      while (r < R.cols.length && !near(r, q)) if (++q === R.cols.length) (q = 0), r++;
      if (r === R.cols.length) return;
      up(0, r, 0, false, 0);
      up(1, q, 0, false, spinLook.hope.leap.lag);
      return;
    }
    if (i === 2) {
      // Reel 2 hit a 3rd video orb: keep deep dimmed focus, flip reel 2 into a 3rd live video preview plate, and let all 3 tremble + zoom in as reel 3 enters full fire-frame anticipation!
      const orbWin = this.waits.find((l) => show.grid[l.path[0]][0] === "orb");
      if (orbWin) {
        this.stage.pairWait = false;
        peekTease.flip(2, reels[2].row(orbWin.path[2]), reels[2].rest(orbWin.path[2]), 0);
        this.won.clear();
        for (let c = 0; c < 3; c++) this.won.add(reels[c].row(orbWin.path[c]));
        this.bright = false;
        this.fade(PT.dim3, PT.dimS);
        return;
      }
      if (this.stage.pairWait) {
        this.stage.pairWait = false;
        this.won.clear();
        this.fade(0, PT.clearS);
      }
      // Reel 2 missed our 2-reel anticipation: video preview plates shudder, fold shut, and fly away while crystal orbs flip cleanly back in!
      if (this.pairWait) {
        if (peekTease.miss()) {
          accent("miss");
          haptic("tick");
        } else spin.fadeHopes();
      }
    }
  }
  /** what stands on a line burns and beats, the rest sinks into the night, the last reel is framed in fire */
  private strain(): void {
    const { reels, spin, tense, wind } = this.stage, last = reels.length - 1, L = spinLook.tense, quick = wind.brisk || wind.stops.thrown;
    if (wind.stops.thrown) this.strained = R.wind.tense.quick;
    this.tense.on = true;
    this.tense.tick = 0;
    this.pace = B.win;
    this.won.clear();
    for (const l of this.waits) {
      const orbTease = this.shown?.grid[l.path[0]][0] === "orb" && !quick;
      for (let c = 0; c < last; c++) {
        const cell = reels[c].row(l.path[c]);
        if (this.won.has(cell)) continue;
        this.won.add(cell);
        if (!orbTease) spin.hope(cell, reels[c].rest(l.path[c]), 1, true, c * spinLook.hope.leap.lag);
      }
    }
    this.stage.spot = 1;
    this.bright = false;
    this.fade(L.others, L.dimS);
    // the glove keeps clear of what stands beside the last reel
    const [first] = this.waits;
    musicUnder("still");
    accent("breath");
    tense.begin(this.strained + (quick ? L.lead.quick : L.lead.s), quick, reels[last].rest(first.path[last]), first.path[last - 1] < reels.length / 2, first.path.map((r, c) => reels[c].rest(r)), spinLook.jewel[reels[0].row(first.path[0]).id]);
    this.stage.lamps.chasing = false;
    this.acts.call(quick ? L.after.quick : L.after.s, () => void (this.tense.on && haptic("spinStart")));
  }
  private relax(): void {
    const { tense, reels, spin } = this.stage, last = reels.length - 1;
    if (!this.tense.on) return;
    this.tense.on = false;
    spin.release();
    const full = this.waits.filter((l) => l.n > last);
    // Cleanly flip any active video preview cards back into their winning orbs right as the celebration takes over
    if (this.stage.peekTease.active) this.stage.peekTease.restore();
    // their light stays until the beam of the win takes each of them
    for (const l of full) {
      this.won.add(reels[last].row(l.path[last]));
      // a leap runs along the line from the blow
      for (let c = 0; c <= last; c++) spin.hope(reels[c].row(l.path[c]), reels[c].rest(l.path[c]), 1, true, (last - c) * spinLook.hope.leap.lag);
    }
    // what everybody waited for has come: the picture holds its breath, and the whole theatre feels the blow
    if (full.length) this.stage.quake.hit(quakeLook.at.tense * (this.stage.wind.brisk ? quakeLook.quick : 1));
    if (full.length) this.stage.lamps.flare(1);
    // the middle of all that has come
    tense.finish(full.length > 0, full.reduce((y, l) => y + reels[last].rest(l.path[last]) / full.length, 0), Math.min(1, (this.shown?.stars ?? 0) / F.big));
  }
  /** every frame of the wait: a tick for every symbol that goes by */
  private hush(): void {
    if (this.stage.spot > 0) this.lastReel();
    const T = this.tense, n = this.stage.reels[R.cols.length - 1].gone;
    if (!T.on || n === T.tick) return;
    T.tick = n;
    accent("wait");
    haptic("tick");
  }

  // ---- what it gave ----
  /** what has not won goes dark, 0 to 1 */
  private get night(): { readonly dusk: number; readonly dim: number } {
    if (this.stage.peekTease.count >= 2) return spinLook.peekTease.night;
    return this.big && theme.grand ? theme.grand : theme;
  }
  get shade(): number {
    return this.dark;
  }
  set shade(v: number) {
    this.dark = v;
    const { reels } = this.stage, D = winLook.dusk, dim = this.bright ? D.dim : this.night.dim, spread = this.bright ? D.spread : 0;
    let n = 0;
    for (const r of reels) for (const c of r.cells) c.mute(this.won.has(c) ? 0xffffff : mixTint(0xffffff, dim, smooth(0, 1, v * (1 + spread) - spread * (1 - this.far[n++ % this.far.length])))); // not-look: no tint
    if (this.stage.spot > 0) this.lastReel();
    this.stage.ground = mixTint(0xffffff, this.bright ? this.ground : this.night.dusk, v); // not-look: from no tint
  }
  /** the reel everything waited for goes dark a little later than the rest */
  private lastReel(): void {
    const { reels, spot } = this.stage, all = reels[reels.length - 1].cells, tint = mixTint(mixTint(0xffffff, this.bright ? winLook.dusk.dim : this.night.dim, this.dark), 0xffffff, spot); // not-look: no tint
    for (let i = 0; i < all.length; i++) all[i].mute(this.won.has(all[i]) ? 0xffffff : tint); // not-look: no tint
  }
  private fade(to: number, s: number): void {
    this.acts.to(this, { shade: to, duration: s, overwrite: "auto" });
  }
  /** nobody spins on: the winners step back into their places, the light comes back, the theatre lives again */
  private afterglow(): void {
    const { win, tally, wind } = this.stage;
    wind.watched = false;
    tally.stop();
    win.leave(true);
    // the light comes back to a clear field
    this.stage.coins.hurry(winLook.air.go);
    this.fade(0, winLook.rest.dawn);
  }
  /** the lines and what stood on them are gone */
  private clear(): void {
    const { stage } = this;
    stage.peekTease.clear();
    stage.life.hush();
    stage.board.close();
    stage.tally.stop();
    stage.tickets.stop();
    stage.gala.close();
    stage.win.leave();
    this.fade(0, F.offS);
    for (const r of stage.reels)
      for (const c of r.cells) {
        c.calm();
      }
  }
  /** The beam sets off along the lines, what has not won goes into the dark. */
  private lay(show: ReelsPlay): void {
    const { stage } = this;
    stage.peekTease.clear();
    this.sets = false;
    this.laid = stage.win.begin(show.lines, show.tries ? ticketsLook.worth[show.tries > 1 ? 1 : 0] : show.stars, show.video || show.videos ? "video" : show.sale ? "sale" : show.tries ? "tries" : show.coupon ? "coupon" : "stars", stage.cell, this.quick);
    stage.desk.moves.win(stage.win.strength);
    this.won.clear();
    if (show.coupon && !this.h.scenery()) stage.coupon.begin(show.coupon, this.quick);
    this.big = show.stars >= F.big || !!show.sale;
    this.bright = !asks(show);
    this.ground = mixTint(winLook.dusk.ground, stage.win.hue, stage.win.dye);
    this.measure(stage.win.middle);
    for (const l of show.lines) for (let c = 0; c < l.n; c++) this.won.add(stage.reels[c].row(l.path[c]));
    this.fade(1, this.bright ? winLook.dusk.s : W.duskS);
    award(show.stars, show.tries || show.video || show.videos ? 1 : 0, show.videos ?? 0, this.quick || this.rowGoes());
    haptic(show.stars >= F.big ? "big" : "win");
  }
  /** how far every cell is from the heart of the win */
  private measure(at: { readonly x: number; readonly y: number }): void {
    const { far } = this, cells = this.stage.reels.flatMap((r) => r.cells).filter((c) => !this.won.has(c)), most = Math.max(...cells.map((c) => Math.hypot(c.x - at.x, c.y - at.y)));
    cells.forEach((c, i) => (far[i] = Math.hypot(c.x - at.x, c.y - at.y) / most));
  }
  private async celebrate(show: ReelsPlay): Promise<void> {
    // without the pictures of the great win its sum stands on the reels as any other
    const { acts, stage } = this, { counter, win } = stage, whole = this.quick || show.stars < tallyLook.from, free = this.room(show), big = show.stars >= F.big && !this.h.scenery(), paid = show.stars > 0 || !!show.tries, going = this.laid > 0;
    if (!going) this.lay(show);
    if (show.coupon && stage.coupon.on) return this.coupon(show);
    // its pictures have not come: the counter and a word tell of it
    if (show.coupon) {
      this.stamped(show.coupon);
      this.h.missed(show);
    }
    // the beam may be on its way already: the count begins that much sooner
    const ready = Math.max(0, this.laid - win.since), said = big ? ready + win.finale : paid ? ready : Math.max(0, F.say - win.since);
    this.laid = 0;
    this.pace = B.win;
    // a tap while the beam runs: all is struck at once, and the whole sum comes with it
    stage.wind.watched = paid;
    const hasty = paid && (this.early || await this.tapped(said));
    if (hasty && !(this.early && going)) win.hurry();
    // all of them are seen to be struck before a big win takes them away
    if (!paid || (hasty && big)) await acts.wait(hasty ? winLook.beat.big : said);
    if (show.sale || show.video) {
      // what has won leaves for the page, which will say it: the counter folds
      counter.say([]);
      this.h.arrow(false);
      this.due = null;
      const brisk = this.quick || this.rowGoes(), gala = show.video ? this.gala : null;
      if (gala) {
        // The clappers leave the reels once. The curtain takes them from the bursting ball.
        const cells = [...this.won];
        this.settle();
        this.skip = () => gala.hurry();
        const born = await gala.birth(cells, brisk);
        this.skip = null;
        stage.way.begin("video", null, brisk, born);
      } else {
        stage.way.begin(show.sale ? "sale" : "video", win, brisk);
        win.hand();
      }
      return stage.way.shut();
    }
    if (show.videos) {
      // it is said once it is his: until he has chosen the counter is folded
      counter.say([]);
      return acts.wait(F.video);
    }
    if (show.tries) await this.admit(show, show.tries, hasty);
    else if (big) {
      // one sum at a time: until it runs on the field the counter is empty, then it repeats it dimly
      counter.say([]);
      // the winners step back into their places: the light takes them with all the others
      win.leave();
      for (const c of this.won) c.calm();
      const sum = stage.big.show(show.stars, this.quick && this.seen++ > 0);
      stage.desk.doze();
      this.skip = () => {
        // it stood already: the emerald asked for the next spin
        if (stage.big.hurry() && !this.demo && this.tries >= 1) this.again = true;
      };
      await sum;
      this.cheer(1);
      stage.desk.wake();
      await stage.big.away();
      this.skip = null;
      win.recall();
      this.pay(show.stars, R.arch.counter);
      if (!this.again) await this.hold(F.bigHold);
    } else if (free > 0 && !whole) await this.grow(show, free, hasty);
    else await this.pop(show, free);
    // while its lines are shown one by one a touch puts them together
    stage.wind.watched = show.lines.length > 1;
    this.pace = B.calm;
  }
  /** Where the sum of a win may stand: in the free rows between its lines, else under them, else over them; a small one close to its winners, so that what they do is seen, the great one of a good win in the middle of those rows; 0 if none is. */
  private room(show: ReelsPlay): number {
    if (!show.stars || show.stars >= F.big) return 0;
    const reel = this.stage.reels[0], last = R.cols.length - 1, S = tallyLook, small = show.stars < S.from, taken = (r: number): boolean => show.lines.some((l) => l.path.some((p, c) => c < l.n && p === r));
    let high = 0, low = last;
    while (high < last && !taken(high)) high++;
    while (low > high && !taken(low)) low--;
    let from = high + 1;
    while (from < low && taken(from)) from++;
    if (from < low) {
      let to = from;
      while (!taken(to + 1)) to++;
      return (reel.rest(from) + reel.rest(to)) / 2; // not-look: between them
    }
    if (low === last && !high) return 0;
    const under = low < last, near = reel.rest(under ? low + 1 : high - 1);
    if (small) return near + (under ? -S.small.near : S.small.near);
    return lerp(near, reel.rest(under ? last : 0), show.stars < S.crown.from ? S.far : S.crown.far);
  }
  /** a good win: the sum grows on the field, what the winners give falls into it, its last number falls, and it goes up into the counter */
  private async grow(show: ReelsPlay, y: number, hasty: boolean): Promise<void> {
    const { stage } = this, { stars } = show, { tally, flock, win, counter } = stage, T = tallyLook, L = T.last, P = winLook.pour, k = win.share, row = this.rowGoes() ? T.row : 1, s = hasty ? winLook.count.rush : lerp(T.count[0], T.count[1], k) * row;
    this.skip = () => {
      tally.hurry();
      flock.rush();
    };
    counter.say([]);
    const gala = stars >= galaLook.stars.from ? this.gala : null, big = grand(stars);
    gala?.stars(tally.at.x, y, big);
    const whole = tally.count(stars, y, s, k, win.hue, win.ring);
    if (hasty) tally.hurry();
    else flock.pour(Math.round(Math.min(P.most, s / T.every) * win.strength), s, (n) => win.give(n, y), () => tally.tap(), tally.at, T.pour);
    await whole;
    accent("land");
    haptic("big");
    win.lights(tally.at.x, y, lerp(L.streaks[0], L.streaks[1], k), tally.half);
    win.coins(tally.at.x, y, lerp(L.coins[0], L.coins[1], k), tally.half);
    gala?.paid(stars, big);
    const crowned = stars >= T.crown.from;
    stage.quake.hit(crowned ? T.crown.first : lerp(L.quake[0], L.quake[1], k));
    this.blaze = Math.max(this.blaze, winLook.lamps.all);
    if (crowned) {
      tally.crown(this.wordAt(show, y));
      win.crown(stage.deskY, T.crown.strike);
      stage.lamps.rise(T.crown.strike);
      stage.lamps.run(T.crown.strike + T.crown.lamps);
    }
    await this.hold((crowned ? T.crown.stand : lerp(T.stand[0], T.stand[1], k)) * row);
    await this.worded();
    gala?.close();
    await this.bank(stars, T.hold * row);
  }
  /** Attempts are won: each watch throws its ticket, they clap together into the ones that are his, their sum is struck in beside them with its word, and one after another they strike the console. */
  private async admit(show: ReelsPlay, n: number, hasty: boolean): Promise<void> {
    const { stage } = this, { tickets, tally, win, counter, lamps, quake } = stage, G = ticketsLook, C = G.clap, i = n > 1 ? 1 : 0, whole = this.quick || hasty, pace = this.quick ? G.quick : hasty ? G.hasty : this.rowGoes() ? G.row : 1, gala = whole ? null : this.gala, at = gala ? tally.asks(gala.tries(galaLook.watch.power[i])) : this.nook(show), y = tally.level(at), row = this.quick ? tallyLook.small.quick[1] : this.rowGoes() ? tallyLook.row : 1;
    counter.say([]);
    tickets.solemn = gala ? galaLook.watch.wheel : 1;
    tickets.spins = gala && (() => {
      // the winners have given their tickets: they step back into the dark
      win.leave();
      for (const c of this.won) c.calm();
      gala.circle();
    });
    const met = tickets.gather(n, win.winners, y, stage.reels[0].rest(0), pace);
    this.skip = () => {
      win.spill();
      tickets.hurry();
    };
    if (whole) win.spill();
    // light climbs to the crown of the arch while the watches race
    else if (i) lamps.rise(0);
    await met;
    // a tap while the sum is struck in: it is only seen, and goes home
    let brief = false;
    this.skip = () => (brief = true);
    accent("boom");
    haptic("big");
    gala?.strike(galaLook.watch.power[i]);
    quake.hit(C.quake[i] * (this.quick ? quakeLook.quick : 1));
    win.lights(MID, y, C.streaks[i], 0);
    win.coins(MID, y, C.gears[i], 0);
    this.blaze = Math.max(this.blaze, C.lamps);
    await this.acts.wait((gala ? galaLook.watch.after[i] : G.ram.after[i]) / pace);
    gala?.sum();
    const strikes = tally.tries(n, at, G.sum.share[i], win.hue, win.ring, G.ram.room[i]), word = at - tallyLook.crown.y;
    // the quick mode has time for one blow: the word strikes with the number
    if (this.quick) tally.crown(word, G.ram.s);
    await strikes;
    tickets.ram();
    accent("land");
    haptic("big");
    win.lights(MID, y, lerp(tallyLook.last.streaks[0], tallyLook.last.streaks[1], G.sum.share[i]), tally.half);
    quake.hit(tallyLook.crown.first);
    this.blaze = Math.max(this.blaze, winLook.lamps.all);
    if (!this.quick) tally.crown(word);
    win.crown(stage.deskY, this.quick ? 0 : tallyLook.crown.strike, !i || this.quick, word);
    if (i) lamps.run(tallyLook.crown.strike + tallyLook.crown.lamps);
    await this.hold(brief ? F.glance : G.sum.stand[i] * row);
    await this.worded();
    gala?.close();
    if (gala) win.recall();
    await this.home(n);
  }
  /** A finger was quicker than the word over the sum: it strikes at once and is seen, a blow never comes of nothing. */
  private async worded(): Promise<void> {
    const s = this.stage.win.hasten(tallyLook.crown.hasty);
    if (!s) return;
    this.stage.tally.hasten();
    await this.acts.wait(s + F.glance);
  }
  /** The tickets go home: the sum goes up into the counter, they fall into the console one after another, and its number goes on by each. The next spin waits for the last of them: a press only hurries them. */
  private async home(n: number): Promise<void> {
    if (this.dead) return this.acts.wait(0); // the scene went in the very frame this was waited for: it never goes on
    const { stage } = this, { tickets, tally, counter, win, pocket } = stage;
    tickets.landed = (got, last) => this.took(got, last);
    this.skip = () => {
      if (!this.demo && this.tries >= 1) this.again = true;
      tally.stop();
      tickets.hurry();
    };
    win.aside();
    stage.coins.hurry(winLook.air.go);
    const down = tickets.fly(pocket.x, pocket.y), up = tally.fly(this.quick).then(() => {
      counter.say(["+", ...String(n)]);
      accent("catch");
      haptic("land");
      this.cheer(win.strength);
      stage.coins.hurry(winLook.air.last);
    });
    if (this.quick) tickets.hurry();
    if (this.again) this.skip();
    await Promise.all([up, down]);
    this.skip = null;
    // whatever became of them, the number is the true one now
    this.held = false;
    this.sync();
  }
  /** a ticket has struck the console: `got` attempts more */
  private took(got: number, last: boolean): void {
    const { desk, quake, lamps } = this.stage, H = ticketsLook.home;
    desk.show("tickets", (this.told += got));
    desk.take();
    quake.hit(H.quake[last ? 1 : 0]);
    if (last) lamps.flare(1);
    accent(last ? "catch" : "tick");
    haptic(last ? "spinStart" : "tick");
    this.mark();
  }
  /** Where won attempts and their sum stand: in the middle of the free rows over the winners, or under them, where there are more; with room over the sum for its word. */
  private nook(show: ReelsPlay): number {
    const { stage } = this, [reel] = stage.reels, S = ticketsLook.sum, k = stage.tally.fit, last = R.cols.length - 1;
    let high = last, low = 0;
    for (const l of show.lines) for (let c = 0; c < l.n; c++) {
      high = Math.min(high, l.path[c]);
      low = Math.max(low, l.path[c]);
    }
    const over = high >= last - low, mid = over ? (reel.rest(0) + reel.rest(Math.max(0, high - 1))) / 2 : (reel.rest(low + 1) + reel.rest(last)) / 2; // not-look: halfway
    return Math.min(stage.deskY - S.down * k, Math.max(reel.rest(0) - stage.cell / 2 + S.up * k, stage.tally.asks(winLook.jump.in.cap + S.clear * k), mid + S.low * k));
  }
  /** Where the word of a good win stands: over the sum where that is free, else in a free row of its own over the winners, else over their feet. */
  private wordAt(show: ReelsPlay, y: number): number {
    let low = -1;
    for (const l of show.lines) for (let c = 0; c < l.n; c++) low = Math.max(low, l.path[c]);
    const { stage } = this, reel = stage.reels[0], up = y - tallyLook.crown.y, high = reel.rest(0);
    if (y > reel.rest(low) && up - tallyLook.crown.half < reel.rest(low) + stage.cell / 2 && show.lines.every((l) => l.path.every((p, c) => c >= l.n || p > 0))) return high;
    return Math.max(high, up);
  }
  /** A small win, one whose lines leave no row free, or any of the quick mode: the eye is on the winners, so the whole sum springs up at once, in the free row (`free`: its height), a small one
   *  beside the middle of its winners, or on that middle if no row is free, and goes up into the counter. */
  private async pop(show: ReelsPlay, free: number): Promise<void> {
    const { stage } = this, { stars } = show, { tally, win, counter } = stage, P = tallyLook.small, small = stars < tallyLook.from, row = this.quick ? P.quick[small ? 0 : 1] : this.rowGoes() ? tallyLook.row : 1, x = free && !small ? MID : win.middle.x, y = free || win.middle.y + P.dy;
    counter.say([]);
    // its blow comes with its last place, not before it is there
    const late = tally.pop(stars, x, y, win.hue, win.ring);
    this.skip = () => {
      if (!this.demo && this.tries >= 1) this.again = true;
    };
    await this.acts.wait(late);
    accent("gleam");
    haptic("land");
    win.lights(x, y, P.streaks, tally.half);
    this.stage.gala.hall.wink("stars", x, y, small ? galaLook.wink.power : 1);
    // a sum that found no free row is no small one: it strikes as hard as when it has run up
    const L = tallyLook.last, k = win.share;
    if (!small) win.coins(x, y, lerp(L.coins[0], L.coins[1], k), tally.half);
    stage.quake.hit((small ? P.quake : lerp(L.quake[0], L.quake[1], k)) * (this.quick ? quakeLook.quick : 1));
    this.blaze = Math.max(this.blaze, winLook.lamps.all);
    await this.hold(Math.max(P.least, P.stand[small ? 0 : 1] * row - late));
    await this.bank(stars, P.hold * row);
  }
  /** the sum that stands on the field goes up into the counter and is his; the counter has it for `rest` s */
  private async bank(stars: number, rest: number): Promise<void> {
    if (this.dead) return this.acts.wait(0); // as in `home`
    const { stage } = this, { tally, win, counter } = stage;
    // the next spin is asked for, or it is on the way up: nobody waits for it; no spin comes to sweep it away before the gears
    if (!this.again || this.tries < 1 || this.shown?.catch) {
      this.skip = () => {
        if (!this.demo && this.tries >= 1) this.again = true;
        if (!this.shown?.catch) tally.stop();
      };
      stage.coins.hurry(winLook.air.go);
      await tally.fly();
    }
    // also what the sum left there as it was struck: a press must not end in it once all is over
    this.skip = null;
    counter.set(stars);
    accent("catch");
    haptic("land");
    this.pay(stars, R.arch.counter);
    this.cheer(win.strength);
    stage.coins.hurry(winLook.air.last);
    stage.quake.hit(winLook.counter.last.quake);
    if (!this.again) await this.hold(rest);
  }
  /** the sum, or the prize, stands in the counter: its last blow, coins, all the lamps */
  private cheer(k: number): void {
    const { stage } = this, C = winLook.counter.last, A = R.arch.counter;
    stage.counter.finish(k);
    stage.desk.moves.win(k);
    stage.win.lights(A.x, A.y, C.streaks * k, C.side);
    stage.win.coins(A.x, A.y, C.coins * k, C.side);
    this.blaze = Math.max(this.blaze, winLook.lamps.last * k);
    this.glad = 1;
  }
  /** waits `s` seconds, or for a tap; says whether it was one */
  private async tapped(s: number): Promise<boolean> {
    let was = false;
    await new Promise<void>((done) => {
      const end = this.acts.call(s, done);
      this.skip = () => {
        end.kill();
        was = true;
        done();
      };
    });
    this.skip = null;
    return was;
  }
  /** the win stands for `s` seconds, or until the emerald asks for the next spin; has it done so already, the sum is only seen */
  private async hold(s: number): Promise<void> {
    this.stands = true;
    this.mark();
    await new Promise<void>((done) => {
      const end = this.acts.call(this.again ? Math.min(s, F.glance) : s, done);
      this.skip = () => {
        end.kill();
        if (!this.demo && this.tries >= 1) this.again = true;
        done();
      };
    });
    this.skip = null;
  }
  /** the stars are the player's at once; the wallet shows them when the first one has flown there */
  private pay(stars: number, from: { x: number; y: number }): void {
    // no star would fly, and none would ever land: the gears after it would wait for ever
    if (!stars) return;
    const { flock, wallet, coins } = this.stage;
    coins.hurry(winLook.air.pay);
    this.flying = true;
    this.owed = 0;
    this.h.paid(stars);
    flock.landed = (last) => this.arrive(last);
    // the eye follows them
    this.stage.win.aside();
    flock.fly(from.x, from.y, wallet.x, wallet.y, () => {
      this.flying = false;
      this.sync();
    }, stars, this.quick);
  }
  /** what was won is in the wallet and seen there before the next thing begins */
  private async savour(): Promise<void> {
    const { flock } = this.stage;
    if (!this.flying && flock.left <= 0 && !this.shown?.tries) return;
    // the last of them has struck; a tap brings them home quicker
    this.skip = () => flock.hasten();
    while (this.flying || flock.left > 0) await this.acts.wait(F.savour.look);
    this.skip = null;
    if (this.rowGoes()) return this.acts.wait(F.savour.s);
    // its echo has the stage: the win goes out by itself, it is not swept away; nothing of it falls through the next scene
    this.afterglow();
    this.stage.coins.hurry(winLook.air.go);
    // the glove is called as that light goes: it does not wait for the finger to rest, the gears do; not over a board that waits for his tap
    if (this.h.free() && !this.waited && !this.h.scenery()) this.stage.gears.summon(true);
    await this.acts.wait(this.quick ? F.savour.quick : F.savour.gears);
  }
  /** a volley is in the wallet: its number leaps, a light over it; the last one is a blow */
  private arrive(last: boolean): void {
    const { desk, sparks, wallet, quake, lamps } = this.stage, Q = winLook.wallet, { glow: G } = last ? Q.last : Q.hit;
    desk.leap(last);
    if (last) {
      quake.hit(Q.last.quake);
      // the lamps answer it, a great sum twice
      lamps.flare(1);
      if ((this.shown?.stars ?? 0) >= F.big) this.wink = 0;
    }
    accent(last ? "coins" : "tick");
    haptic(last ? "spinStart" : "tick");
    sparks.add({ art: "rl_glow", x: wallet.x, y: wallet.y, vx: 0, vy: 0, g: 0, size: G.size, grow: G.grow, life: G.life, fade: G.fade, alpha: G.alpha, tint: winLook.colors.gold });
  }
  /** the line goes and all the symbols step back a little: the video is alone in the light */
  private settle(): void {
    this.stage.win.hand();
    this.won.clear();
    this.bright = false;
    this.fade(F.behind, F.offS);
  }
  /** A coupon: nothing is chosen and nobody waits for a finger; a tap hurries it. It is in the player's hands since the reels stood. */
  private async coupon(show: ReelsPlay): Promise<void> {
    const { coupon, counter, win, wind } = this.stage;
    this.laid = 0;
    this.pace = B.win;
    counter.say([]);
    wind.watched = true;
    this.skip = () => {
      win.hurry();
      coupon.hurry();
    };
    await coupon.shown();
    this.skip = null;
    wind.watched = false;
    // he has seen it: only the gears still wait for him if he goes now
    if (this.due) this.due = { ...show, lines: [], coupon: 0 };
    this.pace = B.calm;
    this.clear();
    if (!show.catch) this.revive();
  }
  /** its pieces are one: the masks step back into their places, into the dark behind it */
  private struckWhole(): void {
    // their light lies over the coupon: it goes at once
    this.stage.win.over.visible = false;
    this.stage.win.leave();
    for (const c of this.won) c.calm();
    this.won.clear();
    this.fade(1, F.offS);
    this.gala?.voucher(this.stage.coupon.mid);
    this.stage.desk.moves.win(1);
    this.glad = 1;
  }
  /** its percent stands in the counter too */
  private stamped(percent: number): void {
    const { counter, lamps } = this.stage;
    counter.say(["−", ...String(percent), "%"]);
    counter.punch();
    this.gala?.sealed(this.stage.coupon.roof, this.quick);
    lamps.flare(1);
    lamps.run(0);
    this.glad = 1;
  }
  /** The red page: three chests of a discount, or those of one won video, whose first is free. */
  private async page(show: ReelsPlay): Promise<void> {
    const { way, desk, wind, counter, reels } = this.stage;
    await wind.handsOff();
    await this.clearView();
    desk.sleep(true);
    // one slip on the arrow would lose it
    this.h.arrow(false);
    this.due = null;
    // it waited for him, and nothing stands on the reels
    if (!way.on) way.begin(show.sale ? "sale" : "video", null, this.quick);
    const free = show.video ? 1 : this.h.sale(show.sale).taken.length, { taken, sold } = await this.h.page(show, () => this.clear());
    // a part of the row's tickets went into the chests: he starts the next row himself
    if (taken > free && this.rowGoes()) this.stopRow();
    counter.set(0);
    this.h.arrow(true);
    desk.sleep(false);
    this.revive();
    greet(reels, "sale");
    if (show.video && (taken || sold)) {
      this.visit.fate(sold ? "sell" : "keep");
      counter.say(sold ? ["key", "×", "1"] : ["video", "×", ...String(taken)]);
      counter.punch();
    }
    this.pace = B.calm;
  }
  /** the player has gone from the reels */
  quit(): void {
    this.dead = true;
    this.demo = false;
    this.stage.desk.cancelPresses();
    if (this.tries < 1) {
      kept.dry = true;
      kept.pack = 0;
    }
    this.stage.wind.sound.stop();
    musicUnder("rest");
    this.loose();
    if (this.owed) this.h.paid((kept.stars = this.owed));
    this.h.seen();
    if (this.unseen) this.h.missed(this.unseen);
    if (this.due) this.leave(this.due);
    this.visit.end();
  }
  /** «Лови шестерёнки»: what was caught stands in the counter until the next spin's reels stop */
  private async gears(): Promise<void> {
    const { gears, desk, counter, wind } = this.stage;
    await wind.handsOff();
    await this.clearView();
    this.again = false;
    this.clear();
    desk.interactiveChildren = false;
    this.h.arrow(false);
    this.due = null;
    this.visit.offered();
    const n = await gears.open();
    this.visit.played(n);
    this.h.arrow(true);
    desk.sleep(false);
    this.promised = n > 0;
    this.h.caught(n);
    if (!n) counter.set(0);
    this.revive();
  }
  /** a prize's scene has gone and nobody spins on: the reels are alive at once */
  private revive(): void {
    if (!this.rowGoes()) this.stage.life.back();
  }

  /** s what this spin gives has been waited for */
  private asking = Infinity;
  /** he was told of it */
  private warned = false;
  /** it is slow to come: the arch and the emerald say so */
  private patience(dt: number): void {
    this.asking += dt;
    if (!this.warned && this.asking > statesLook.slowS && this.asking < Infinity) {
      this.warned = true;
      this.h.note("slow");
    }
    const late = this.asking > R.slow.at && this.asking < Infinity;
    if (late === this.stage.late) return;
    this.stage.late = late;
    this.mark();
  }

  // ---- every frame ----
  step(ms: number): void {
    const s = this.stage;
    // the beam sets off in the frame after the blow: the blow alone fills its own
    if (this.sets && this.shown) {
      this.lay(this.shown);
      if (this.early) s.win.hurry();
    }
    const dt = s.quake.step(Math.min(ms, 100) / 1000);
    this.acts.hold(s.quake.holds);
    if (s.quake.holds) return;
    this.patience(dt);
    this.lamps(dt);
    s.wind.step(dt);
    s.counter.step(dt);
    s.win.step(dt);
    s.step(dt);
    this.hush();
    s.flock.step(dt);
    s.tally.step(dt);
    s.tickets.step(dt);
    s.big.step(dt);
    s.gears.step(dt);
    s.board.step(dt);
    s.coupon.step(dt);
    s.way.step(dt);
    s.gala.step(dt);
    s.sparks.step(ms);
    s.coins.step(ms);
    if (!this.busy && !this.left && this.h.waits() && this.h.free()) this.owes(); // frame-ok: once, when he is back
    // the theatre's own acts throw sparks: they do not end the rest; it begins as the way in has ended
    const calm = s.landed && (this.quiet || (s.life.revue.on && !this.busy && !this.left)) && this.dark === 0;
    s.drums.rest(dt, calm);
    s.life.step(dt, calm);
    // after the emerald's call: an arrow on its way home is not pulled upright by it
    s.desk.step(dt);
  }
  private lamps(dt: number): void {
    this.clock += dt * this.pace;
    this.stage.marquee.step(dt * this.pace);
    this.blaze = Math.max(this.stage.counter.burns ? spinLook.charged.lamps : 0, this.blaze - dt * winLook.lamps.fade);
    const b = this.stage.bulbs;
    this.sigh += dt;
    // a win that stands lights them all, and light runs through them; in the breath of its trick they are out
    const { win, marquee } = this.stage, more = this.blaze + winLook.room.lamps * win.glory, W = winLook.lamps.wink, wink = (this.wink += dt) / W.s, low = (1 - win.hush) * (wink < W.n ? 1 - W.dark * bell(wink % 1) : 1);
    for (let i = 0; i < b.length; i++) {
      const L = i < R.arch.bulbs.length ? B.arch : B;
      b[i].alpha = low * Math.min(1, L.base + more + this.sighs(i) + L.amp * marquee.at(i));
    }
    // the arch's word burns with a win alone; at rest and after a loss it is only gold
    this.glad = Math.max(0, this.glad - dt / R.arch.sign.gladS);
    this.stage.arch.burn(dt, this.stage.big.visible ? 1 : clamp01(Math.max(win.glory * R.arch.sign.glory, this.glad)) * low);
  }
  /** the lamp `i`: the breath comes to it down the arch from its crown, then along the console to the emerald */
  private sighs(i: number): number {
    const S = spinLook.sigh, arch = R.arch.bulbs.length, n = this.stage.bulbs.length - arch, far = i < arch ? Math.abs((2 * i + 1) / arch - 1) : 2 - Math.abs((2 * (i - arch) + 1) / n - 1);
    return S.a * bell(clamp01((this.sigh - far * S.way) / S.s));
  }
  /** nothing decisive moves (the pace may fall to 30 frames a second) */
  get quiet(): boolean {
    return !this.busy && !this.left && !this.stage.sparks.count && !this.stage.coins.count && !this.stage.life.revue.on;
  }
}
