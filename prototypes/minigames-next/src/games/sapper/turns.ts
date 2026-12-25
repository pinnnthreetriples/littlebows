// The turns of «Сапёр»: which tap opens a hat, when the server is asked, what waits for what. The field shows (board.ts), the
// scene owns the windows (scenes/sapper.ts); here is only the order of things, so it is checked without a screen
// (tests/unit/sapper-turns.test.ts).
import { lock } from "../../core/quality";
import type { SapperPlay } from "../../services/sapper";
import { Round, type Opening } from "./round";

/** The words over the field. */
export type Line = "start" | "pair" | "last" | "won";
/** a hat as the turns see it */
export interface Spot { state: "closed" | "busy" | "open" }
export interface TurnField<H extends Spot> {
  /** the finger is on the hat; resolves when the wand has touched it */
  pick(h: H): Promise<void>;
  /** it waits for the answer; it goes back to closed without one; it cannot open now */
  tremble(h: H): void;
  putBack(h: H): void;
  nudge(h: H): void;
  /** it opens; resolves when the next one may */
  open(h: H, o: Opening, hush: boolean): Promise<void>;
}
export interface TurnHost<H extends Spot = Spot> {
  /** no window, no sheet, no scene change over the field */
  can(): boolean;
  /** there is something to pay a game with */
  afford(): boolean;
  ask(): Promise<SapperPlay>;
  say(line: Line): void;
  /** nothing to pay with; the server did not give a game */
  broke(): void;
  failed(e: unknown): void;
  /** the hat's prize is decided: it is open from here on, whatever becomes of its somersault */
  opened(h: H): void;
  /** the last hat is open: the windows, then a fresh field; resolves when a new game may start */
  over(play: SapperPlay): Promise<void>;
}

export class Turns<H extends Spot> {
  /** the game under way: paid for, its prize decided */
  play: SapperPlay | null = null;
  busy = false;
  private round = new Round();
  /** one tap made while another hat was opening: it is next */
  private next: H | null = null;
  private unlock: (() => void) | null = null;
  private gone = false;
  constructor(private field: TurnField<H>, private host: TurnHost<H>) {}

  /** A round that waited goes on: `count` of its hats are open already. What they showed, in the order they opened. */
  resume(play: SapperPlay, count: number): Opening[] {
    this.play = play;
    this.round = new Round();
    this.round.start(play);
    return Array.from({ length: count }, () => this.round.open());
  }

  async tap(h: H): Promise<void> {
    if (this.gone || h.state !== "closed" || !this.host.can()) return;
    if (this.busy) {
      // the last hat is open: the game is over, a tap made now is not for the next one
      if (this.round.started && !this.round.over) this.next = h;
      return this.field.nudge(h);
    }
    if (!this.play && !this.host.afford()) {
      this.field.nudge(h);
      return this.host.broke();
    }
    this.busy = true;
    this.unlock = lock(); // the quality does not change in the middle of a somersault
    let failure: unknown = null;
    try {
      await this.turn(h);
    } catch (e) {
      // gone: the field is taken down, and whoever comes back has one of his own
      if (this.gone) return;
      failure = e;
      this.field.putBack(h);
    } finally {
      this.unlock?.();
      this.unlock = null;
      this.busy = false;
    }
    const next = this.next;
    this.next = null;
    if (failure) this.host.failed(failure);
    else if (next) void this.tap(next);
  }

  private async turn(h: H): Promise<void> {
    // the hat answers the finger at once; a new game is asked of the server meanwhile
    const touch = this.field.pick(h);
    if (!this.play) {
      const play = await this.start(h, touch);
      if (this.gone) return;
      this.play = play;
      this.round = new Round();
      this.round.start(play);
    } else await touch;
    if (this.gone) return;
    const hush = this.round.pair;
    if (hush) this.host.say("last");
    const o = this.round.open();
    this.host.opened(h);
    await this.field.open(h, o, hush);
    if (this.gone) return;
    if (!o.last) return this.host.say(this.round.pair ? "pair" : "start");
    // a hat tapped while the wand was still on its way to the last one: it is not the first of a new game (it paid for one by itself)
    this.next = null;
    if (!o.bomb) this.host.say("won");
    await this.host.over(this.play);
    this.play = null;
    this.round = new Round();
  }
  private async start(h: H, touch: Promise<void>): Promise<SapperPlay> {
    let here = false;
    const ask = this.host.ask();
    ask.then(() => void (here = true), () => void (here = true));
    await touch;
    if (!here && !this.gone) this.field.tremble(h);
    return ask;
  }

  /** The player leaves: nothing of this game is shown any more. */
  dispose(): void {
    this.gone = true;
    this.unlock?.();
    this.unlock = null;
  }
}
