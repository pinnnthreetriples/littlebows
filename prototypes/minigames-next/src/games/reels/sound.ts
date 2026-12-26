import { rehearsing } from "../../core/telegram";
import { earliestHit, musicUnder, reelBed, sfx } from "../../core/sound";
import { reelsLook } from "../../design/parts/reels";
import { studio } from "../../design/parts/studio";
import { reelMix as K } from "../../design/parts/reelsSound";

type Cue = keyof typeof K.cues;
const due: Partial<Record<Cue, number>> = {};

export function accent(cue: Cue): void {
  if (rehearsing()) return;
  const now = performance.now();
  if (now < (due[cue] ?? 0)) return;
  const [name, gain, rate, interval] = K.cues[cue];
  due[cue] = now + interval;
  sfx(name, 0, gain, rate);
}

export class ReelSound {
  private bed: ReturnType<typeof reelBed>;
  private level = 1;
  private startIndex = 0;
  private contact = 0;
  private lastPace = 0;
  private lastGain = -1;

  start(quick: boolean, next: boolean): void {
    this.stop();
    this.startIndex = (this.startIndex + 1) % studio.reels.gems.length;
    this.level = (quick ? K.quick : 1) * (next ? K.repeat : 1);
    musicUnder("spin");
    sfx("clutch", 0, this.level, quick ? K.tap.low + K.tap.lift : 1);
    this.lastGain = -1;
    this.bed = reelBed();
  }

  turn(speed: number, remaining: number, held: boolean, back: boolean): void {
    if (!this.bed) return;
    const R = K.roll, W = reelsLook.wind;
    const pace = speed <= W.base ? Math.max(R.low, speed / W.base)
      : 1 + (R.high - 1) * Math.min(1, (speed - W.base) / (W.peak - W.base));
    const level = held ? R.held : R.left + (1 - R.left) * remaining;
    const load = Math.min(1, Math.max(0, speed / reelsLook.wind.base));
    const gain = back ? 0 : R.level * level * this.level * Math.sqrt(load);
    if (gain === this.lastGain && Math.abs(pace - this.lastPace) < R.change) return;
    this.lastGain = gain;
    this.lastPace = pace;
    this.bed.set(gain, pace, held ? R.dark : R.bright * pace, 0);
  }

  touch(): void {
    const R = studio.reels;
    sfx(R.gems[this.contact], 0, R.click, K.tap.low);
    this.contact = (this.contact + 1) % R.gems.length;
  }

  tap(lamp: number): void {
    const T = K.tap;
    const gems = studio.reels.gems;
    sfx(gems[(lamp + this.startIndex) % gems.length], 0, this.level * studio.reels.click, T.low + T.lift * lamp / reelsLook.wind.full, lamp % 2 ? T.side : -T.side);
  }

  strike(i: number, common: boolean | null): void {
    const S = K.stop, last = i === S.side.length - 1;
    if (common !== false) {
      const M = studio.reels, level = this.level * S.gain[i], pan = common ? 0 : S.side[i];
      sfx(last || common ? "frame" : "brake", 0, level * M.weight, common ? 1 : S.rate[i], pan);
      sfx(last || common ? "latch2" : M.catches[(i + this.startIndex) % M.catches.length], earliestHit() + (last || common ? M.finish : M.return), level * M.impact, S.rate[i], pan);
    }
    if (last) this.stop();
  }

  stop(): void {
    this.bed?.stop();
    this.bed = undefined;
  }
}
