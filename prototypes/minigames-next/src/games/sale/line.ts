// A line of gold words on the discount's page, in the player's language. The sheet of single letters (games/reels/lettering.ts) writes what it has: Russian and
// digits, so a number that runs is no new picture. Words with other letters are the app's own gold lettering (ui/pixi/sticker.ts), which that sheet is painted after: they look the same.
import { Container, type Sprite } from "pixi.js";
import { abcLook as A } from "../../design/parts/reelsAbc";
import { ease } from "../../design/tokens";
import { typeSet } from "../../design/type-set";
import { currentLang, isRtl } from "../../services/i18n";
import { Sticker } from "../../ui/pixi/sticker";
import type { Acts } from "../reels/acts";
import { Lettering } from "../reels/lettering";
import { type Held, ticket } from "./till";

/** units a px of the app's lettering is, for capitals as high as the sheet's */
const UNIT = A.size / typeSet.win.size;
const caps = (s: string): string => s.toLocaleUpperCase(currentLang()).replace(/\u00a0/g, " ");
const has = (s: string): boolean => [...s].every((c) => c === " " || c in A.glyphs);

/** Words, their middle at 0. `room`: units they may take, `k`: their size where that is enough; `onScreen`: px of the screen a unit is */
export class GoldLine extends Container {
  /** units, as big as it stands */
  wide = 0;
  private readonly letters: Lettering;
  private other: Sticker | null = null;
  constructor(text: string, private readonly k: number, private readonly room: number, private readonly onScreen: number) {
    super({ label: "goldLine" });
    this.eventMode = "none";
    this.letters = new Lettering(A.most);
    this.addChild(this.letters);
    this.text(text);
  }
  text(s: string): void {
    const said = caps(s), own = has(said);
    this.letters.visible = own;
    if (own) this.letters.text(said);
    else this.sticker(said);
    if (this.other) this.other.visible = !own;
    const all = own ? this.letters.wide : this.other!.textWidth * UNIT, k = Math.min(this.k, this.room / all);
    this.scale.set(k);
    this.wide = all * k;
  }
  private sticker(s: string): void {
    if (this.other) return void (this.other.text = s);
    this.other = new Sticker({ text: s, role: "win", bake: UNIT * this.k * this.onScreen });
    this.other.scale.set(UNIT);
    this.addChild(this.other);
  }
}

/** «ОСТАЛОСЬ 12» and the app's ticket: a number that runs after its word, their middle at 0 */
export class Tries extends Container implements Held {
  /** it is what leaps: the line itself has the size that fits its room */
  readonly body = new Container();
  private readonly word: GoldLine;
  private readonly digits = new Lettering(A.ticket.digits);
  readonly mark: Sprite;
  /** units */
  wide = 0;
  constructor(words: string, private readonly k: number, private readonly room: number, onScreen: number) {
    super({ label: "tries" });
    this.word = new GoldLine(words, 1, Infinity, k * onScreen); // not-look: its own size, the line's is `k`
    this.digits.text("");
    this.mark = ticket(A.ticket.px, 0, A.ticket.k / k);
    this.body.addChild(this.word, this.digits, this.mark);
    this.addChild(this.body);
  }
  /** its ticket leaps: from so much bigger back to its size */
  leap(acts: Acts, k: number, duration: number): void {
    const own = A.ticket.k / this.k;
    acts.fromTo(this.mark.scale, { x: own * k, y: own * k }, { x: own, y: own, duration, ease: ease.popStrong, overwrite: true });
  }
  set(v: number): void {
    const T = A.ticket, { word, digits } = this;
    digits.number(v);
    // the clear air round the ticket in its picture is not its width
    const mark = T.gap + (T.wide * T.k) / this.k, said = word.wide + A.space + digits.wide, all = said + mark, k = Math.min(this.k, this.room / all), left = -all / 2;
    // read from the right: the word stands at the right of its number
    word.x = left + (isRtl() ? digits.wide + A.space + word.wide / 2 : word.wide / 2);
    digits.x = left + (isRtl() ? digits.wide / 2 : word.wide + A.space + digits.wide / 2);
    this.mark.position.set((all - mark + T.gap) / 2, T.y);
    this.scale.set(k);
    this.wide = all * k;
  }
}
