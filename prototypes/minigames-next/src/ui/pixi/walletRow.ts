// The wallet in a game's top right corner: the stars and the tries, two chips that grow with their numbers (ui/pixi/chip.ts) and
// keep the row's right end where it is. The wheel's game and «Сапёр» show the same one.
import { Container, type Sprite } from "pixi.js";
import { homeLook } from "../../design/parts/home";
import { D2R } from "../../fx/curves";
import { rowRight, ValueChip } from "./chip";
import { pic } from "./kit";

const C = homeLook.walletCap, R = homeLook.walletRow;

export class WalletRow extends Container {
  readonly tries: ValueChip;
  readonly stars: ValueChip;
  private ticket: Sprite;
  private star: Sprite;
  constructor() {
    super({ label: "walletRow" });
    const chip = (art: "tk_body" | "rb_star", w: number): [ValueChip, Sprite] => {
      const n = new ValueChip({ h: C.h, minW: C.w, numL: R.numL, role: "numS" }), ic = pic(art, w);
      ic.position.set(R.icon.x, R.icon.y);
      n.addChild(ic);
      return [n, ic];
    };
    [this.tries, this.ticket] = chip("tk_body", C.ticketIcon);
    [this.stars, this.star] = chip("rb_star", C.starIcon);
    // the two chips end where the stars chip of its design width ends: a longer number grows them to the left;
    // stars, then tries: the order of the home's top row
    const row = () => rowRight([this.stars, this.tries], R.gap, C.w);
    this.tries.onResize = this.stars.onResize = row;
    row();
    this.addChild(this.tries, this.stars);
  }
  /** the ticket swings, the star breathes (`t`: seconds) */
  live(t: number): void {
    this.ticket.rotation = (Math.sin((t / C.period) * Math.PI * 2) * C.swingDeg - 0.5) * D2R;
    this.star.scale.set((C.starIcon / this.star.texture.width) * (C.starBase + C.starAmp * Math.sin((t / C.starPeriod) * Math.PI * 2)));
  }
}
