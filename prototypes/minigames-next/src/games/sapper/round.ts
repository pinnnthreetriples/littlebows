// One game of «Сапёр» as a list: the server has decided what the hats show and in which order (services/game.ts
// `sapperPlay`); the player only says which hat is next. Nothing here draws.
import { samePrize, type Prize } from "../../design/catalog";

/** What the hats show, in order. A bomb is the last of them (its prize is «Пусто»). */
export interface Deal { reveal: readonly Prize[]; bomb: boolean }
/** What a hat shows: its prize, or the bomb; the nest it goes to; the nests that hold the same prize, this one included
 *  (three: the game is won); `last`: nothing comes after it. */
export interface Opening { prize: Prize; bomb: boolean; nest: number; same: number[]; last: boolean }

export class Round {
  private deal: Deal | null = null;
  private out: Prize[] = [];
  /** the answer of the server, for the first hat */
  start(deal: Deal): void {
    this.deal = deal;
  }
  get started(): boolean {
    return !!this.deal;
  }
  get over(): boolean {
    return !!this.deal && this.out.length >= this.deal.reveal.length;
  }
  /** two of one prize are out and the third may come */
  get pair(): boolean {
    return this.out.some((p, i) => this.out.findIndex((q) => samePrize(p, q)) < i);
  }
  /** the next hat opens */
  open(): Opening {
    if (!this.deal || this.over) throw new Error("no hat to open");
    const nest = this.out.length, prize = this.deal.reveal[nest], last = nest === this.deal.reveal.length - 1;
    this.out.push(prize);
    const bomb = last && this.deal.bomb;
    const same = bomb ? [] : this.out.flatMap((p, i) => (samePrize(p, prize) ? [i] : []));
    return { prize, bomb, nest, same, last };
  }
}
