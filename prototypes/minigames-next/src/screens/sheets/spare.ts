// A window kept ready: the whole sheet with its lines on it, made while the home rests (core/ahead.ts) and given to the tap that opens it,
// so the tap has nothing to build. A sheet is shown once: after it closes, and each time what it says has changed, the next one is made.
// A tap that comes before it is ready builds the sheet itself, as any other window does.
import { aheadAtRest, type Step } from "../../core/ahead";
import { layout } from "../../core/viewport";
import { onWallet } from "../../services/game";
import { currentLang } from "../../services/i18n";
import { aheadOf, Sheet, type SheetOpts } from "./base";

/** what a kind of window is made of */
interface Kind<L extends { s: Sheet }> {
  opts(): SheetOpts;
  /** everything its lines depend on: a sheet made for other words is not shown */
  says(): string;
  /** the window with nothing on it yet */
  begin(s: Sheet): L;
  /** what may be baked before the lines are laid, a step each: only the making ahead runs it */
  warm?(l: L): Step[];
  /** its lines put on the sheet, a step each */
  lay(l: L): Step[];
}

export class Spare<L extends { s: Sheet }> {
  private it: { is: string; laid: L } | null = null;
  private asked = false;
  private shown = 0;
  constructor(private kind: Kind<L>) {}

  private is(): string {
    const l = layout();
    return `${l.width}x${l.height}:${l.safe.bottom}:${currentLang()}:${this.kind.says()}`;
  }
  /** the sheet made ahead is the one a tap would open now */
  get made(): boolean {
    return this.it?.is === this.is();
  }

  /** The sheet of now, its lines on it, not shown yet (`present`). */
  async open(): Promise<L> {
    const ready = this.made ? this.it : null;
    if (ready) this.it = null;
    const laid = ready ? ready.laid : this.kind.begin(await Sheet.open(this.kind.opts()));
    if (ready) await laid.s.wake();
    else for (const step of this.kind.lay(laid)) step();
    this.shown++;
    void laid.s.done.then(() => {
      this.shown--;
      this.again();
    });
    return laid;
  }

  /** From now on it is kept ready: the first one is made with the steps of `q`. */
  keep(q: Step[]): void {
    q.push(() => this.make(q));
    onWallet(() => this.again());
  }
  /** several changes before the next rest are one work; nothing is made under the window itself */
  private again(): void {
    if (this.asked || this.shown || this.made) return;
    this.asked = true;
    aheadAtRest((q) => q.push(() => this.make(q)));
  }
  private make(q: Step[]): void {
    this.asked = false;
    if (this.made || this.shown) return;
    this.it?.laid.s.drop();
    this.it = null;
    const is = this.is(), s = Sheet.dry(this.kind.opts()), laid = this.kind.begin(s);
    let whole = true;
    // a step that failed leaves lines out: such a sheet is not kept, the tap builds its own
    const sure = (step: Step): Step => () => {
      try {
        step();
      } catch (e) {
        whole = false;
        throw e;
      }
    };
    q.unshift(...[...(this.kind.warm?.(laid) ?? []), ...this.kind.lay(laid), ...aheadOf(s)].map(sure), () => {
      if (whole) this.it = { is, laid };
      else s.drop();
    });
  }
}
