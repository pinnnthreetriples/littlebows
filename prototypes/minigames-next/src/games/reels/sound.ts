import { rehearsing } from "../../core/telegram";
import { musicUnder, reelBed, sfx } from "../../core/sound";
import { reelsLook } from "../../design/parts/reels";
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
  private lastPace = 0;
  private lastGain = -1;

  start(quick: boolean, next: boolean): void {
    this.stop();
    this.level = (quick ? K.quick : 1) * (next ? K.repeat : 1);
    musicUnder("spin");
    sfx("clutch", 0, this.level, quick ? K.tap.low + K.tap.lift : 1);
    this.lastGain = -1;
    this.bed = reelBed();
  }

  turn(speed: number, remaining: number, held: boolean, back: boolean): void {
    if (!this.bed) return;
    const R = K.roll, pace = Math.max(R.low, Math.min(R.high, speed / reelsLook.wind.base));
    const level = held ? R.held : R.left + (1 - R.left) * remaining;
    const gain = back ? 0 : R.level * level * this.level;
    if (gain === this.lastGain && Math.abs(pace - this.lastPace) < R.change) return;
    this.lastGain = gain;
    this.lastPace = pace;
    this.bed.set(gain, pace, held ? R.dark : R.bright * pace, 0);
  }

  tap(lamp: number): void {
    const T = K.tap;
    sfx("tooth", 0, this.level, T.low + T.lift * lamp / reelsLook.wind.full, lamp % 2 ? T.side : -T.side);
  }

  strike(i: number, common: boolean | null): void {
    const S = K.stop, last = i === S.side.length - 1;
    if (common !== false) {
      sfx(last || common ? "frame" : "brake", 0, this.level * S.gain[i], common ? 1 : S.rate[i], common ? 0 : S.side[i]);
    }
    if (last) this.stop();
  }

  stop(): void {
    this.bed?.stop();
    this.bed = undefined;
  }
}
