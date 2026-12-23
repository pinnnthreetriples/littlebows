// How «Барабаны» is played: the emerald, rows of spins, the quick and the automatic ones, what a spin gave and how it is shown. The
// result is known before the reels start; everything here only shows it.
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { clamp01, flash, lerp, mixTint, outQuad, smooth } from "../../fx/curves";
import type { ReelsLine, ReelsPlay } from "../../services/reels";
import type { Acts } from "./acts";
import type { ButtonName } from "./desk";
import type { Fate } from "./film";
import { MID as MIDDLE } from "./video/show";
import { burst } from "./parts";
import type { Cell } from "./reel";
import { Stage } from "./stage";
import { Visit } from "./visit";

const R = reelsLook, F = R.flow, W = R.win, B = R.bulbs, MID = R.stage.w / 2;
const even = (u: number): number => smooth(0, 1, u);

export interface MachineHost {
  acts: Acts;
  start: ReelsPlay["grid"];
  wallet: () => { stars: number; tries: number };
  play: () => Promise<ReelsPlay>;
  failed: (e: unknown) => void;
  paid: (stars: number) => void;
  /** how many gears were caught: the next spin's chance */
  caught: (n: number) => void;
  fate: (f: Fate) => void;
  /** a video's price without the discount, a purchase */
  price: () => number; buy: (price: number) => Promise<boolean>;
  shop: () => void; topup: () => void;
  /** nothing stands over the reels: no window, the page is on the screen */
  free: () => boolean;
  /** the discount's stage came up or went */
  staged: (on: boolean) => void;
}
interface Shine { t: number; on: boolean; cell: Cell | null; dances: boolean }

export class Machine {
  readonly stage: Stage;
  private readonly acts: Acts;
  private pack = 0;
  private total = 1;
  /** spins left in the row */
  private left = 0;
  private quick = false;
  private auto = false;
  busy = false;
  /** what is counted for the owner */
  private readonly visit = new Visit();
  private skip: (() => void) | null = null;
  /** the emerald was pressed while a win still stood: the next spin starts at once */
  private again = false;
  /** the scene has gone: what comes from the server later is nobody's */
  private dead = false;
  /** the won stars are in the air: the wallet waits for them */
  private flying = false;
  /** the chance the caught gears gave stands in the counter */
  private promised = false;
  private readonly won = new Set<Cell>();
  private dark = 0;
  private readonly tense = { on: false, tick: 0 };
  /** what this spin gives, as soon as it is known */
  private shown: ReelsPlay | null = null;
  private readonly shines: Shine[] = Array.from({ length: W.most }, () => ({ t: 0, on: false, cell: null, dances: false }));
  private pace: number = B.calm;
  private clock = 0;
  private rest = 0;
  private stars = 0;
  private tries = 0;
  constructor(private readonly h: MachineHost) {
    this.acts = h.acts;
    this.stage = new Stage(h.acts, h.start, {
      press: () => this.press(), button: (b) => this.button(b), rowGoes: () => this.rowGoes(), landed: (f) => this.landed(f), buy: h.buy, balance: () => h.wallet().stars, hit: (i) => this.struck(i), tense: () => this.strain(), hurry: () => this.nudge(),
      touch: () => {
        const { wind } = this.stage, G = R.console;
        if (wind.on && !this.rowGoes()) wind.tap(MID, this.stage.deskY + G.gem.hitY * G.k);
      },
    });
    const w = h.wallet();
    this.stars = w.stars;
    this.tries = w.tries;
    this.stage.desk.show("stars", w.stars, true);
    this.stage.desk.show("tickets", w.tries, true);
    this.stage.desk.show("bet", 1, true);
    this.stage.desk.row(1, 1);
  }
  /** the wallet has changed */
  sync(): void {
    const w = this.h.wallet(), { desk } = this.stage;
    if (w.stars !== this.stars && !this.flying) {
      desk.show("stars", w.stars);
      if (w.stars > this.stars) desk.hop(desk.icons.star);
    }
    if (w.tries !== this.tries) {
      desk.show("tickets", w.tries);
      desk.hop(desk.icons.ticket);
    }
    if (!this.flying) this.stars = w.stars;
    this.tries = w.tries;
    if (!this.busy && !this.left) this.showPack();
  }

  // ---- the row ----
  private rowGoes(): boolean {
    return this.left > 0 || this.auto;
  }
  /** how many spins the emerald starts: never more than there are tickets */
  private chosen(at = this.pack): number {
    return Math.max(1, Math.min(R.packs[at], this.tries));
  }
  private showPack(): void {
    const n = this.chosen(), { desk } = this.stage;
    if (desk.bet !== n) {
      desk.show("bet", n);
      desk.hop(desk.icons.bet, R.console.icons.bet[2]);
    }
    if (!this.left) desk.row(n, n);
  }
  private setPack(d: 1 | -1): void {
    if (this.busy || this.left) return;
    const was = this.chosen();
    let n = this.pack + d;
    while (R.packs[n] !== undefined && this.chosen(n) === was) n += d;
    if (R.packs[n] === undefined) return;
    this.pack = n;
    this.showPack();
  }
  private button(b: ButtonName): void {
    if (b === "minus") this.setPack(-1);
    else if (b === "plusB") this.setPack(1);
    else if (b === "plusS") this.h.topup();
    else if (b === "plusT") this.h.shop();
    else if (b === "fast") this.stage.desk.toggle("fast", (this.quick = !this.quick));
    else {
      this.setAuto(!this.auto);
      if (this.auto && !this.busy) this.press();
    }
  }
  private setAuto(on: boolean): void {
    if (on !== this.auto) this.stage.desk.toggle("auto", (this.auto = on));
  }
  /** The emerald starts the row. Pressed again it hurries the counter, or ends the row after this spin; a single spin it winds. */
  press(): void {
    const { wind, sale, film, gears } = this.stage;
    if (sale.on || film.visible || gears.on) return;
    if (this.busy) {
      if (this.skip) return void (wind.calmFinger && this.skip());
      if (!this.rowGoes() || wind.slipped) return;
      this.left = 0;
      this.setAuto(false);
      return;
    }
    if (wind.drumming) return;
    if (this.left) {
      this.left = 0;
      wind.reset();
      this.showPack();
      return;
    }
    this.left = this.total = this.chosen();
    void this.spin();
  }
  /** a tap on the big win hurries it, but starts no spin */
  private nudge(): void {
    this.skip?.();
    this.again = false;
  }
  private next(): void {
    const { acts } = this, { wind } = this.stage;
    if (this.tries < 1) this.setAuto(false);
    if (this.auto && !this.left) this.left = this.total = this.chosen();
    if (this.again && !this.left) this.left = this.total = this.chosen();
    if (this.tries < 1) this.left = 0;
    const at = this.again;
    this.again = false;
    if (!this.left) {
      wind.reset();
      acts.call(F.rest, () => void (this.busy || this.left || this.showPack()));
      return;
    }
    const go = (): void => {
      if (!this.left || this.busy) return;
      if (this.h.free()) void this.spin();
      else acts.call(F.rest, go);
    };
    acts.call(at ? 0 : this.quick ? F.nextQuick : wind.wound ? R.wind.rowPause : F.next, go);
  }
  /** no tickets: the plus beside them calls for attention */
  private broke(): void {
    const { desk } = this.stage;
    this.left = 0;
    this.setAuto(false);
    haptic("error");
    desk.hop(desk.icons.ticket);
    desk.call("plusT");
    this.showPack();
  }

  // ---- one spin ----
  private async spin(): Promise<void> {
    if (this.busy) return;
    if (this.tries < 1) return this.broke();
    this.busy = true;
    const { desk, counter, reels, wind } = this.stage, quick = this.quick, next = this.left < this.total, gap = quick ? spinLook.gap.quick : spinLook.gap.normal;
    // the reels start under the finger; what they will stand on comes while they run
    const asked = this.h.play(), was = reels.map((r) => R.cols.map((_, row) => r.row(row).id)), kept = this.promised;
    this.pace = B.spin;
    this.clear();
    this.promised = false;
    if (!kept && counter.speaks) counter.set(0);
    else if (counter.value > 0) void counter.to(0, F.clearS, even);
    haptic("spinStart");
    desk.go();
    this.stage.spin.launch(quick, gap);
    this.shown = null;
    const over = wind.start(quick, next);
    reels.forEach((r, i) => r.start(i * gap));
    let show: ReelsPlay | null = null, wrong: unknown = null;
    try {
      show = await asked;
    } catch (e) {
      wrong = e;
    }
    if (this.dead) return;
    reels.forEach((r, i) => r.aim(show ? show.grid.map((g) => g[i]) : was[i]));
    this.shown = show;
    if (show) {
      this.visit.spin(show, !next, quick, next || this.auto);
      this.waits = show.lines.filter((l) => l.n >= R.cols.length - 1);
      desk.row(this.total, --this.left);
    }
    wind.aim(show ? this.strainS(show, quick) : 0);
    await over;
    this.pace = B.calm;
    if (!show) {
      this.busy = false;
      this.left = 0;
      this.setAuto(false);
      this.showPack();
      return this.h.failed(wrong);
    }
    this.visit.tapped(wind.taps);
    if (kept && !show.stars) counter.set(0);
    if (show.lines.length) await this.celebrate(show);
    if (show.video) await this.video(show.lines[0]);
    if (show.sale) await this.discount(show.sale);
    if (show.catch) await this.gears();
    this.busy = false;
    this.rest = 0;
    this.next();
  }

  // ---- three alike, and the fourth reel still runs ----
  private waits: readonly ReelsLine[] = [];
  /** how long the wait lasts */
  private strained = 0;
  private strainS(show: ReelsPlay, quick: boolean): number {
    const T = R.wind.tense;
    if (!this.waits.length) return 0;
    return this.strained = quick ? T.quick : this.waits.some((l) => show.grid[l.path[0]][0] === "seven") ? T.seven : T.s;
  }
  /** The reel `i` has struck: what may still make a line lights up and leaps, the last one ends the wait. */
  private struck(i: number): void {
    const { reels, spin } = this.stage, show = this.shown, last = R.cols.length - 1;
    if (i === last) return this.relax();
    if (!show || !i || this.quick) return;
    const up = (c: number, r: number, more: number, wait: number): void => spin.hope(reels[c].row(r), reels[c].rest(r), more, false, wait);
    if (i === 1) {
      // two alike side by side: the lines that are coming, else any pair
      for (const l of this.waits) {
        up(0, l.path[0], 0, 0);
        up(1, l.path[1], 0, spinLook.hope.leap.lag);
      }
      if (this.waits.length) return;
      const near = (r: number, q: number): boolean => show.grid[r][0] === show.grid[q][1] && Math.abs(r - q) < 2;
      let r = 0, q = 0;
      while (r < R.cols.length && !near(r, q)) if (++q === R.cols.length) (q = 0), r++;
      if (r === R.cols.length) return;
      up(0, r, 0, 0);
      up(1, q, 0, spinLook.hope.leap.lag);
    }
  }
  /** what stands on a line burns and beats, the rest sinks into the night, the last reel is framed in fire */
  private strain(): void {
    const { reels, spin, tense } = this.stage, last = reels.length - 1, L = spinLook.tense;
    this.tense.on = true;
    this.tense.tick = 0;
    this.pace = B.win;
    this.won.clear();
    for (const l of this.waits)
      for (let c = 0; c < last; c++) {
        const cell = reels[c].row(l.path[c]);
        if (this.won.has(cell)) continue;
        this.won.add(cell);
        spin.hope(cell, reels[c].rest(l.path[c]), 1, true, c * spinLook.hope.leap.lag);
      }
    this.stage.spot = 1;
    this.fade(L.others, L.dimS);
    tense.begin(this.strained + (this.quick ? L.lead.quick : L.lead.s), this.quick);
    haptic("spinStart");
  }
  private relax(): void {
    const { tense, reels, spin } = this.stage, last = reels.length - 1;
    if (!this.tense.on) return;
    this.tense.on = false;
    const full = this.waits.filter((l) => l.n > last);
    spin.dim();
    for (const l of full) {
      this.won.add(reels[last].row(l.path[last]));
      // a leap runs along the line from the blow
      for (let c = 0; c <= last; c++) spin.hope(reels[c].row(l.path[c]), reels[c].rest(l.path[c]), 1, false, (last - c) * spinLook.hope.leap.lag);
    }
    // the middle of all that has come
    tense.finish(full.length > 0, full.reduce((y, l) => y + reels[last].rest(l.path[last]) / full.length, 0));
    haptic(full.length ? "big" : "press");
  }
  /** every frame of the wait: a tick for every symbol that goes by */
  private hush(): void {
    if (this.stage.spot > 0) this.lastReel();
    const T = this.tense, n = this.stage.reels[R.cols.length - 1].gone;
    if (!T.on || n === T.tick) return;
    T.tick = n;
    haptic("tick");
  }

  // ---- what it gave ----
  /** what has not won goes dark, 0 to 1 */
  get shade(): number {
    return this.dark;
  }
  set shade(v: number) {
    this.dark = v;
    const tint = mixTint(0xffffff, R.symbol.dim, v), { reels } = this.stage; // not-look: from no tint
    for (const r of reels) for (const c of r.cells) c.mute(this.won.has(c) ? 0xffffff : tint); // not-look: no tint
    if (this.stage.spot > 0) this.lastReel();
    this.stage.ground = mixTint(0xffffff, W.paper, v); // not-look: from no tint
  }
  /** the reel everything waited for goes dark a little later than the rest */
  private lastReel(): void {
    const { reels, spot } = this.stage, all = reels[reels.length - 1].cells, tint = mixTint(mixTint(0xffffff, R.symbol.dim, this.dark), 0xffffff, spot); // not-look: no tint
    for (let i = 0; i < all.length; i++) all[i].mute(this.won.has(all[i]) ? 0xffffff : tint); // not-look: no tint
  }
  private fade(to: number, s: number): void {
    this.acts.to(this, { shade: to, duration: s, overwrite: "auto" });
  }
  /** the lines and what stood on them are gone */
  private clear(): void {
    const { stage } = this;
    for (const l of stage.lines) if (l.visible) this.acts.to(l, { alpha: 0, duration: F.offS, overwrite: true, onComplete: () => l.clear() });
    this.fade(0, F.offS);
    for (const s of this.shines) {
      s.on = false;
      s.cell = null;
    }
    for (const r of stage.reels)
      for (const c of r.cells) {
        c.calm(stage.spare);
      }
  }
  /** Lays the lines; for every winning cell, when the light comes to it (s). */
  private lay(lines: readonly ReelsLine[]): Map<Cell, number> {
    const { stage } = this, hits = new Map<Cell, number>();
    lines.slice(0, W.lines).forEach((l, i) => {
      const at = i * R.line.gap, laid = stage.lines[i], y = stage.reels.map((r, c) => r.row(l.path[c]).y);
      this.acts.to(laid, { alpha: 1, duration: 0, overwrite: true });
      laid.lay(R.cols, y, l.n, at);
      for (let c = 0; c < l.n; c++) {
        const cell = stage.reels[c].row(l.path[c]);
        if (!hits.has(cell)) hits.set(cell, at + laid.when(R.cols[c]));
      }
    });
    this.won.clear();
    for (const c of hits.keys()) this.won.add(c);
    this.fade(1, W.duskS);
    return hits;
  }
  private async celebrate(show: ReelsPlay): Promise<void> {
    const { acts, stage } = this, big = show.stars >= F.big, A = R.arch, hits = this.lay(show.lines), prize = W.prize[show.video ? "video" : show.sale ? "sale" : "stars"];
    this.pace = B.win;
    haptic(big ? "big" : "win");
    for (const s of this.shines) s.on = false;
    let n = 0;
    for (const r of stage.reels)
      for (let row = 0; row < R.cols.length; row++) {
        const c = r.row(row), t = hits.get(c);
        if (t !== undefined) this.light(c, t, n++, prize);
      }
    await acts.wait(big ? F.bigLine : F.say);
    const cheer = (): void => burst(stage.sparks, A.counter.x, A.counter.y, A.doneSparks, A.doneW);
    if (show.sale) {
      stage.counter.say([..."−", ...String(show.sale), "%"]);
      cheer();
      return acts.wait(F.sale);
    }
    if (show.video) {
      stage.counter.say(["video", "×", "1"]);
      return acts.wait(F.video);
    }
    if (big) {
      const sum = stage.big.show(show.stars);
      this.skip = () => stage.big.hurry();
      await sum;
      this.pay(show.stars, stage.big.at);
      cheer();
      await this.hold(F.bigHold);
      await stage.big.away();
    } else {
      this.skip = () => stage.counter.hurry();
      await stage.counter.to(show.stars, F.winS, outQuad);
      haptic("land");
      this.pay(show.stars, A.counter);
      cheer();
      await this.hold(F.hold);
    }
    this.pace = B.calm;
  }
  /** the win stands for `s` seconds, or until the emerald asks for the next spin */
  private async hold(s: number): Promise<void> {
    await new Promise<void>((done) => {
      const end = this.acts.call(s, done);
      this.skip = () => {
        end.kill();
        this.again = true;
        done();
      };
    });
    this.skip = null;
  }
  /** the stars are the player's at once; the wallet shows them when the first one has flown there */
  private pay(stars: number, from: { x: number; y: number }): void {
    const { flock, wallet } = this.stage;
    this.flying = true;
    this.h.paid(stars);
    flock.fly(from.x, from.y, wallet.x, wallet.y, () => {
      this.flying = false;
      this.sync();
    });
  }
  private shine(n: number, c: Cell, wait: number, dances: boolean): void {
    const G = W.glow, g = this.stage.shines[n], s = this.shines[n];
    if (!g) return;
    g.position.set(c.x, c.y);
    this.stage.frames[n].position.copyFrom(g.position);
    g.scale.set((G.w * this.stage.cell) / G.cell, (G.h * this.stage.cell) / G.cell);
    s.t = -wait;
    s.on = true;
    s.cell = c;
    s.dances = dances;
  }
  /** a winning symbol, `t` s from now: the glow and the frame behind it, sparks; it turns over to the prize that was won */
  private light(c: Cell, t: number, n: number, prize: ArtName): void {
    const { acts, stage } = this, F0 = W.flip;
    c.calm(stage.spare);
    c.back(prize);
    this.shine(n, c, t, true);
    acts.call(t, () => burst(stage.sparks, c.x, c.y, W.sparks));
    acts.call(t + F0.s, () => {
      haptic("tick");
      burst(stage.sparks, c.x, c.y, W.shown);
    });
  }
  /** the line goes and all the symbols step back a little: the video is alone in the light */
  private settle(): void {
    for (const l of this.stage.lines) if (l.visible) this.acts.to(l, { alpha: 0, duration: F.offS, overwrite: true, onComplete: () => l.clear() });
    for (const s of this.shines) {
      s.on = false;
      s.cell = null;
    }
    this.won.clear();
    this.fade(F.behind, F.offS);
  }
  /** it has flown into the counter, which says so */
  private landed(f: "keep" | "sell"): void {
    if (f === "sell") this.h.fate(f);
    this.stage.counter.say([f === "sell" ? "key" : "video", "×", "1"]);
    this.stage.counter.punch();
  }
  private async video(line: ReelsLine): Promise<void> {
    const { film, desk, reels, wind } = this.stage;
    await wind.handsOff();
    desk.sleep(true);
    this.settle();
    const beside = [reels[MIDDLE - 1], reels[MIDDLE + 1]].map((r) => r.row(line.path[MIDDLE])), around = reels.flatMap((r) => r.cells);
    this.pace = B.win;
    const fate = await film.show(reels.slice(0, line.n).map((r, i) => r.row(line.path[i])), beside, around, this.stage.deskY + R.field.floor);
    this.visit.fate(fate);
    if (fate !== "sell") this.h.fate(fate);
    if (fate === "gone") this.stage.counter.set(0);
    desk.sleep(false);
    this.clear();
    this.pace = B.calm;
  }
  private async discount(percent: number): Promise<void> {
    const { sale, desk, wind, counter } = this.stage;
    await wind.handsOff();
    desk.sleep(true);
    this.stage.sink(true);
    this.h.staged(true);
    // the sign says the percent: the counter folds, so that it is not said twice
    counter.say([]);
    await sale.open(percent, this.h.price());
    counter.set(0);
    this.h.staged(false);
    desk.sleep(false);
    this.clear();
    this.pace = B.calm;
  }
  /** the player has gone from the reels */
  quit(): void {
    this.dead = true;
    this.visit.end();
  }
  /** «Лови шестерёнки»: what was caught stands in the counter until the next spin's reels stop */
  private async gears(): Promise<void> {
    const { gears, desk, counter, wind } = this.stage;
    await wind.handsOff();
    this.again = false;
    this.clear();
    desk.interactiveChildren = false;
    this.visit.offered();
    const n = await gears.open();
    this.visit.played(n);
    desk.interactiveChildren = true;
    this.promised = n > 0;
    this.h.caught(n);
    if (!n) counter.set(0);
  }

  // ---- every frame ----
  step(ms: number): void {
    const s = this.stage, dt = Math.min(ms, 100) / 1000;
    this.lamps(dt);
    s.wind.step(dt);
    s.counter.step(dt);
    s.desk.step(dt);
    for (const l of s.lines) l.step(dt);
    s.step(dt);
    this.hush();
    this.glow(dt);
    s.flock.step(dt);
    s.big.step(dt);
    s.gears.step(dt);
    for (const b of s.birds) b.step(dt);
    if (s.film.visible) s.film.step(dt);
    s.sale.step(dt);
    s.sparks.step(ms);
    s.coins.step(ms);
    if (!this.busy) this.idle(dt);
  }
  private lamps(dt: number): void {
    this.clock += dt * this.pace;
    const b = this.stage.bulbs, d = this.stage.sale.bulbs;
    for (let i = 0; i < b.length; i++) b[i].alpha = B.base + B.amp * flash(this.clock * B.speed - i * B.step, B.power);
    if (this.stage.sale.on) for (let i = 0; i < d.length; i++) d[i].alpha = B.base + B.amp * flash(this.clock * B.speed - i * B.step, B.power);
  }
  private glow(dt: number): void {
    const G = W.glow, half = (G.high - G.low) / 2;
    for (let i = 0; i < this.shines.length; i++) {
      const s = this.shines[i], g = this.stage.shines[i], f = this.stage.frames[i], Q = W.frame;
      if (!s.on) {
        if (g.visible) f.alpha = g.alpha -= dt / F.offS;
        g.visible &&= g.alpha > 0;
        f.visible &&= g.visible;
        continue;
      }
      s.t += dt;
      if (s.t > 0 && s.dances) s.cell?.flip(s.t);
      g.visible = s.t > 0;
      f.visible = g.visible && s.dances;
      if (f.visible) {
        const k = lerp(Q.from, 1, outQuad(s.t / Q.s)) * (this.stage.cell / G.cell) * Q.k;
        f.scale.set(k);
        f.alpha = clamp01(s.t / Q.s) * (Q.low + Q.high * Math.abs(Math.cos(s.t * Q.w0)));
      }
      g.alpha = s.t < G.inS ? G.high * clamp01(s.t / G.inS) : G.low + half * (1 + Math.cos(((s.t - G.inS) / G.breath) * Math.PI));
    }
  }
  /** at rest: now and then a nightingale looks round and the emerald glints */
  private idle(dt: number): void {
    this.rest += dt;
    if (this.rest < R.bird.twitch.every) return;
    this.rest = 0;
    this.stage.desk.glint();
    const rows = R.cols.length, from = Math.floor(Math.random() * rows * rows);
    for (let k = 0; k < rows * rows; k++) {
      const i = (from + k) % (rows * rows), c = this.stage.reels[i % rows].row(Math.floor(i / rows));
      if (c.id !== "bird" || c.bird?.busy) continue;
      c.wake(this.stage.spare)?.twitch();
      return;
    }
  }
  /** nothing decisive moves (the pace may fall to 30 frames a second) */
  get quiet(): boolean {
    return !this.busy && !this.left;
  }
}
