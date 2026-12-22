// How «Барабаны» is played: the emerald, rows of spins, the quick and the automatic ones, what a spin gave and how it is shown. The
// result is known before the reels start; everything here only shows it.
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01, flash, outQuad, smooth } from "../../fx/curves";
import type { ReelsLine, ReelsPlay } from "../../services/reels";
import type { Acts } from "./acts";
import type { ButtonName } from "./desk";
import type { Fate } from "./film";
import { burst, rain } from "./parts";
import type { Cell } from "./reel";
import { Stage } from "./stage";

const R = reelsLook, F = R.flow, W = R.win, B = R.bulbs, MID = R.stage.w / 2;
const even = (u: number): number => smooth(0, 1, u);

export interface MachineHost {
  acts: Acts;
  start: ReelsPlay["grid"];
  wallet: () => { stars: number; tries: number };
  play: () => Promise<ReelsPlay>;
  failed: (e: unknown) => void;
  paid: (stars: number) => void;
  fate: (f: Fate) => void;
  /** a video's price without the discount, a purchase */
  price: () => number; buy: (price: number) => Promise<boolean>;
  shop: () => void; topup: () => void;
  /** nothing stands over the reels: no window, the page is on the screen */
  free: () => boolean;
  /** the discount's stage came up or went */
  staged: (on: boolean) => void;
}
interface Shine { t: number; on: boolean }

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
  private skip: (() => void) | null = null;
  private readonly shines: Shine[] = Array.from({ length: W.most }, () => ({ t: 0, on: false }));
  private pace: number = B.calm;
  private clock = 0;
  private rest = 0;
  private stars = 0;
  private tries = 0;
  constructor(private readonly h: MachineHost) {
    this.acts = h.acts;
    this.stage = new Stage(h.acts, h.start, {
      press: () => this.press(), button: (b) => this.button(b), rowGoes: () => this.rowGoes(), key: () => h.fate("sell"), buy: h.buy,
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
    if (w.stars !== this.stars) {
      desk.show("stars", w.stars);
      if (w.stars > this.stars) desk.hop(desk.icons.star);
    }
    if (w.tries !== this.tries) {
      desk.show("tickets", w.tries);
      desk.hop(desk.icons.ticket);
    }
    this.stars = w.stars;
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
    const { wind, sale, film } = this.stage;
    if (sale.on || film.visible) return;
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
  private next(): void {
    const { acts } = this, { wind } = this.stage;
    if (this.tries < 1) this.setAuto(false);
    if (this.auto && !this.left) this.left = this.total = this.chosen();
    if (this.tries < 1) this.left = 0;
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
    acts.call(this.quick ? F.nextQuick : wind.wound ? R.wind.rowPause : F.next, go);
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
    const { desk, counter, reels, wind } = this.stage, quick = this.quick, next = this.left < this.total;
    let show: ReelsPlay;
    try {
      show = await this.h.play();
    } catch (e) {
      this.busy = false;
      this.left = 0;
      this.setAuto(false);
      this.showPack();
      return this.h.failed(e);
    }
    this.left--;
    desk.row(this.total, this.left);
    this.pace = B.spin;
    this.clear();
    if (counter.speaks) counter.set(0);
    else if (counter.value > 0) void counter.to(0, F.clearS, even);
    haptic("spinStart");
    desk.go();
    const over = wind.start(quick, next), gap = quick ? R.reel.gap.quick : R.reel.gap.normal;
    reels.forEach((r, i) => r.start(show.grid.map((g) => g[i]), i * gap));
    await over;
    this.pace = B.calm;
    if (show.lines.length) await this.celebrate(show);
    if (show.video) await this.video(show.lines[0]);
    if (show.sale) await this.discount(show.sale);
    this.busy = false;
    this.rest = 0;
    this.next();
  }
  /** the lines and what stood on them are gone */
  private clear(): void {
    const { stage } = this;
    for (const l of stage.lines) l.clear();
    this.acts.to(stage.dusk, { alpha: 0, duration: 0, overwrite: true });
    stage.dusk.visible = false;
    for (let i = 0; i < this.shines.length; i++) stage.shines[i].visible = this.shines[i].on = false;
    for (const r of stage.reels)
      for (const c of r.cells) {
        this.acts.to([c.scale, c.pic], { duration: 0, overwrite: true });
        c.calm(stage.spare);
      }
  }
  /** Lays the lines; for every winning cell, when the light comes to it (s). */
  private lay(lines: readonly ReelsLine[]): Map<Cell, number> {
    const { stage } = this, hits = new Map<Cell, number>();
    stage.dusk.visible = true;
    this.acts.to(stage.dusk, { alpha: W.duskA, duration: W.duskS, overwrite: true });
    lines.slice(0, W.lines).forEach((l, i) => {
      const at = i * R.line.gap, laid = stage.lines[i], y = stage.reels.map((r, c) => r.row(l.path[c]).y);
      laid.lay(R.cols, y, l.n, at);
      for (let c = 0; c < l.n; c++) {
        const cell = stage.reels[c].row(l.path[c]);
        if (!hits.has(cell)) hits.set(cell, at + laid.when(R.cols[c]));
      }
    });
    return hits;
  }
  private async celebrate(show: ReelsPlay): Promise<void> {
    const { acts, stage } = this, big = show.stars >= F.big, A = R.arch, hits = this.lay(show.lines);
    this.pace = B.win;
    haptic(big ? "big" : "win");
    let n = 0;
    for (const r of stage.reels)
      for (let row = 0; row < R.cols.length; row++) {
        const c = r.row(row), t = hits.get(c);
        if (t === undefined) c.pic.tint = R.symbol.dim;
        else this.light(c, t, n++, row, big);
      }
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
    const time = big ? F.bigS : F.winS;
    if (big) rain(stage.coins, MID, stage.deskY + R.console.gem.y * R.console.k, time);
    this.skip = () => stage.counter.hurry();
    await stage.counter.to(show.stars, time, big ? even : outQuad);
    this.skip = null;
    haptic("land");
    this.h.paid(show.stars);
    cheer();
    await acts.wait(big ? F.bigHold : F.hold);
    this.pace = B.calm;
  }
  /** a winning symbol wakes: the glow behind it, a leap, a rocking (a nightingale sings) */
  private light(c: Cell, t: number, n: number, row: number, big: boolean): void {
    const { acts, stage } = this, g = stage.shines[n], G = W.glow, K = W.rock, bird = c.id === "bird" ? c.wake(stage.spare) : null, k = c.id === "bird" ? W.grow.bird : W.grow.other;
    if (g) {
      g.position.set(c.x, c.y);
      g.scale.set((G.w * stage.cell) / G.cell, (G.h * stage.cell) / G.cell);
      this.shines[n].t = -t;
      this.shines[n].on = true;
    }
    acts.fromTo(c.scale, { ...ONE }, { x: k, y: k, duration: W.grow.s, delay: t, ease: W.grow.ease, overwrite: true });
    if (bird) bird.sing(big ? W.song.big : W.song.n, t + (row % 2) * W.song.lag);
    else if (c.id !== "bird") acts.fromTo(c.pic, { rotation: -K.a }, { rotation: K.a, duration: K.s, delay: t, yoyo: true, repeat: big ? K.big : K.n, ease: ease.wave, immediateRender: false, overwrite: true, onComplete: () => void (c.pic.rotation = 0) });
    acts.call(t, () => burst(stage.sparks, c.x, c.y, W.sparks));
  }
  private async video(line: ReelsLine): Promise<void> {
    const { film, desk, reels, wind } = this.stage;
    await wind.handsOff();
    desk.sleep(true);
    const fate = await film.show(reels[1].row(line.path[1]), this.stage.deskY + R.field.floor);
    if (fate !== "sell") this.h.fate(fate);
    desk.sleep(false);
    this.clear();
    this.pace = B.calm;
  }
  private async discount(percent: number): Promise<void> {
    const { sale, desk, wind } = this.stage;
    await wind.handsOff();
    desk.sleep(true);
    this.h.staged(true);
    await sale.open(percent, this.h.price());
    this.h.staged(false);
    desk.sleep(false);
    this.clear();
    this.pace = B.calm;
  }

  // ---- every frame ----
  step(ms: number): void {
    const s = this.stage, dt = Math.min(ms, 100) / 1000;
    this.lamps(dt);
    s.wind.step(dt);
    s.counter.step(dt);
    s.desk.step(dt);
    for (const l of s.lines) {
      l.step(dt);
    }
    this.glow(dt);
    for (const b of s.birds) b.step(dt);
    if (s.film.visible) s.film.step(dt);
    if (s.sale.on) s.sale.step(dt);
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
      const s = this.shines[i], g = this.stage.shines[i];
      if (!s.on) continue;
      s.t += dt;
      g.visible = s.t > 0;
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
