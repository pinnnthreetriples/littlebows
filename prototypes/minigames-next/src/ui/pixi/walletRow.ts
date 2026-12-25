// The wallet, one look everywhere (owner 2026-12-18: the home's, the wheel's game, «Сапёр» and the secret room's chips the
// same): the stars chip (its star breathes) and the tries chip (the ticket floats, the plus that buys tries), each a
// gold capsule that grows with its number (ui/pixi/chip.ts) with a sheen. WalletRow: the two in the top right corner,
// keeping the row's right end where it is.
import gsap from "gsap";
import { Container, Rectangle, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { homeLook } from "../../design/parts/home";
import { sheenLook } from "../../design/parts/sheen";
import { touch } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { chipIcon, rowRight, ValueChip } from "./chip";
import { Sheen } from "./sheen";
import { pic, pressable } from "./kit";

const H = homeLook, S = H.starsChip, T = H.triesChip;
/** the star and the plus: round, inside the glass, at their largest breath (chipIcon) */
const starD = chipIcon(S.h, S.scaleBase + S.scaleAmp), plusD = chipIcon(S.h, T.plusBase + T.plusAmp);

/** A chip of the wallet: the capsule (`chip`), its sheen, pressable as a whole (its hit area follows its width). */
abstract class WalletChip extends Container {
  readonly sheen: Sheen;
  /** called when the chip's width changes (the row places its chips again) */
  onResize: (() => void) | null = null;
  private zone: Rectangle;
  /** its row is drawn at `k`: the zone stays as high as a finger needs */
  set shownAt(k: number) {
    this.zone.height = Math.max(S.h, touch.min / k);
    this.zone.y = (S.h - this.zone.height) / 2;
  }
  protected constructor(label: string, readonly chip: ValueChip, tap?: () => void) {
    super({ label });
    this.sheen = new Sheen().box(0, 0, chip.w, S.h);
    this.addChild(chip, this.sheen);
    chip.onResize = () => {
      this.zone.width = chip.w;
      this.sheen.box(0, 0, chip.w, S.h);
      this.onResize?.();
    };
    this.hitArea = this.zone = new Rectangle(0, 0, chip.w, S.h);
    if (tap) pressable(this, tap, { surface: label === "triesChip" ? "paper" : "gold" });
  }
  get w(): number {
    return this.chip.w;
  }
  set text(v: string) {
    this.chip.text = v;
  }
  /** the icons' life (`t`: seconds) */
  abstract live(t: number): void;
}

/** The stars: the star in the capsule's left end, breathing. */
export class StarsChip extends WalletChip {
  private star: Sprite;
  constructor(tap?: () => void) {
    const star = pic("rb_star", starD);
    super("starsChip", new ValueChip({ h: S.h, minW: S.w, role: "num", lead: star, leadW: starD }), tap);
    this.star = star;
  }
  /** its star: won ones fly there */
  get mark(): Container {
    return this.star;
  }
  live(t: number): void {
    const u = Math.sin((t / S.starS) * Math.PI * 2);
    this.star.rotation = u * S.starDeg * D2R;
    this.star.scale.set((starD / this.star.texture.width) * (S.scaleBase + S.scaleAmp * u));
  }
}

/** A chip with a still icon at its left end (the room's keys). */
export class IconChip extends WalletChip {
  constructor(label: string, art: ArtName, w: number, tap?: () => void) {
    super(label, new ValueChip({ h: S.h, minW: S.w, role: "num", lead: pic(art, w), leadW: w }), tap);
  }
  live(): void {}
}

/** The tries: the ticket (its star twinkles) floating at the left end, the plus at the right end. */
export class TriesChip extends WalletChip {
  private ticket: Container;
  private tkStar = pic("fx_star", T.starSize);
  private plus = pic("rd_green", plusD);
  private cross = pic("tk_cross", plusD * T.crossShare);
  private y0: number;
  constructor(tap?: () => void) {
    const ticket = new Container(), plus = new Container({ label: "plus" });
    super("triesChip", new ValueChip({ h: S.h, minW: T.w, role: "num", lead: ticket, leadW: T.ticketSize, trail: plus, trailW: plusD }), tap);
    this.ticket = ticket;
    this.tkStar.position.set(H.top.tries.tkStar.x, H.top.tries.tkStar.y);
    ticket.addChild(pic("tk_body", T.ticketSize), this.tkStar);
    this.cross.rotation = Math.PI / 4; // the picture is a cross
    plus.addChild(this.plus, this.cross);
    this.y0 = ticket.y + H.top.tries.ticketDy;
  }
  /** its ticket: a won one flies there */
  get mark(): Container {
    return this.ticket;
  }
  live(t: number): void {
    const u = Math.sin((t / T.period) * Math.PI * 2);
    this.ticket.y = this.y0 + u;
    this.ticket.rotation = (-3 - 3 * u) * D2R;
    this.tkStar.scale.set((T.starSize / this.tkStar.texture.width) * (T.starBase + T.starAmp * (0.5 + 0.5 * u)));
    this.tkStar.rotation = u * T.starSwing;
    this.plus.scale.set((plusD / this.plus.texture.width) * (T.plusBase + T.plusAmp * Math.sin((t / T.plusPeriod) * Math.PI * 2)));
    const k = (t % T.crossPeriod) / T.crossPeriod;
    this.cross.rotation = Math.PI / 4 + (k < T.crossRest ? 0 : (Math.PI / 2) * gsap.parseEase("back.inOut(1.4)")((k - T.crossRest) / T.crossTurn));
  }
}

/** Chips in a row, `H.walletRow.gap` apart, the row's right end at `S.w` (where the stars chip of its design width would
 *  end): a longer number grows them to the left, up to the `room` they have there; a longer row is drawn smaller, its right end and
 *  its middle line in their places. */
export class ChipRow<A extends WalletChip, B extends WalletChip> extends Container {
  private free = Infinity;
  constructor(readonly first: A, readonly second: B) {
    super({ label: "walletRow" });
    const row = () => {
      rowRight([first, second], H.walletRow.gap, S.w);
      this.squeeze();
    };
    first.onResize = second.onResize = row;
    row();
    // the light passes from the one to the other
    [first.sheen.delay, second.sheen.delay] = sheenLook.row;
    this.addChild(first, second);
  }
  /** the row's left end, in its own units (the number's length moves it) */
  get start(): number {
    return Math.min(this.first.x, this.second.x);
  }
  /** Arabic: the row stands at the window's left end, which it keeps when drawn smaller */
  set fromStart(on: boolean) {
    this.atStart = on;
    this.squeeze();
  }
  private atStart = false;
  /** how wide the row may be (from its right end to the arrow or the avatar on the left) */
  set room(w: number) {
    this.free = w;
    this.squeeze();
  }
  private squeeze(): void {
    const k = Math.min(1, this.free / (S.w - this.start));
    this.scale.set(k);
    this.first.shownAt = this.second.shownAt = k;
    this.pivot.set((this.atStart ? this.start : S.w) * (1 - 1 / k), (S.h / 2) * (1 - 1 / k));
  }
  /** the icons' life and the sheens (`t`: seconds) */
  live(t: number): void {
    for (const c of [this.first, this.second]) {
      c.live(t);
      c.sheen.tick(t);
    }
  }
}

/** The wallet of the home and the games: stars, then tries (the home's order). */
export class WalletRow extends ChipRow<StarsChip, TriesChip> {
  constructor(taps: { stars?: () => void; tries?: () => void } = {}) {
    super(new StarsChip(taps.stars), new TriesChip(taps.tries));
  }
  get stars(): StarsChip {
    return this.first;
  }
  get tries(): TriesChip {
    return this.second;
  }
}
