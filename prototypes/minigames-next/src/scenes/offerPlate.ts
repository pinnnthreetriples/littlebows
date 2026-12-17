// THE DISCOUNT PLATE on the home (owner 2026-12-15: «плашка скидка снова поехала и стала кривой»; 2026-12-17: only «СКИДКА
// −50%», the line of what it is for gone — the «ЛИЧНАЯ СКИДКА» window says it): from the left a tag with «%», the gold title,
// and at the right the clock in a dark pill (its characters in cells of fixed widths, so the pill never breathes) and the arrow
// button. The tag, the title, the pill and the arrow share one horizontal axis (`mid`). Values: design/parts/home.ts (offerBar, offerPlate).
import type { RenderLayer } from "pixi.js";
import { Container } from "pixi.js";
import { homeLook as H } from "../design/parts/home";
import { capsule, Sheen } from "../ui/pixi/frames";
import { pic, pressable, sharpPic } from "../ui/pixi/kit";
import { Stopwatch } from "../ui/pixi/stopwatch";
import { Sticker } from "../ui/pixi/sticker";
import { DigitClock } from "../ui/pixi/clock";
import { shine } from "../ui/pixi/letters";
import { t as tr } from "../services/i18n";
import type { Offer } from "../services/game";
import { openOffer } from "../screens/sheets";

const OB = H.offerBar, OP = H.offerPlate;

export class OfferPlate extends Container {
  private cap = capsule(OB.w, OB.h);
  private tag = new Container({ label: "tag" });
  private pct;
  private title: Sticker;
  // the clock's pill: the game's gold-framed capsule (owner 2026-12-17: a gold line drawn by code came out in steps)
  private pill = capsule(OP.pill.h, OP.pill.h);
  private clock = new DigitClock("numS", OP.clockFit);
  private watch = new Stopwatch(OP.watch);
  private chev = new Container({ label: "chev" });
  private shown: { pct: number } | null = null;
  private shining: gsap.core.Animation | null = null;
  readonly sheen = new Sheen(OB.w, OB.h, H.sheens.offerPeriod, H.sheens.offerDelay, H.sheens.offerAlpha);
  /** the plate's width as laid out */
  w = 0;

  constructor(glow: RenderLayer) {
    super({ label: "offer" });
    this.cap.label = "cap";
    const tagBody = pic("pt_tag", OB.tagSize, 0.5, OB.tagAnchorY);
    const ring = pic("pt_ring", OB.ringSize);
    ring.position.set(0, OB.ringY);
    this.pct = pic("pt_pct", OB.pctSize);
    this.pct.position.set(0, OB.pctY);
    this.tag.addChild(tagBody, ring, this.pct);
    this.title = new Sticker({ text: tr("home.offerTitle", { pct: 0 }), role: "head", anchor: 0, letters: true, hot: true, layer: glow });
    this.chev.addChild(sharpPic("bt_next", OP.chev.size));
    this.cap.addChild(this.sheen);
    this.addChild(this.cap, this.tag, this.title, this.pill, this.clock, this.watch, this.chev);
    pressable(this, () => void openOffer(), { scale: OB.pressScale });
  }

  /** the little animations (the tag swings, the percent breathes, the stopwatch ticks, the arrow nudges) */
  anim(t: number): void {
    this.tag.rotation = ((OB.tagDeg * Math.PI) / 180) * Math.sin((t / OB.tagPeriod) * Math.PI * 2);
    this.pct.scale.set((OB.pctSize / this.pct.texture.width) * (OB.pctBase + OB.pctAmp * Math.sin((t / OB.pctPeriod) * Math.PI * 2)));
    this.watch.tick(t);
    this.chev.pivot.x = -OP.chev.nudge * Math.sin((t / OP.chev.period) * Math.PI * 2);
  }

  /** the player's discount (null: none) and the clock's text; true when the plate came or went or its words changed */
  set(o: Offer | null, clock: string): boolean {
    const was = this.shown;
    this.shown = o && { pct: o.pct };
    this.visible = !!o;
    if (o) {
      this.clock.text = clock;
      if (o.pct !== was?.pct) {
        this.title.text = tr("home.offerTitle", { pct: o.pct });
        // the letters' glint runs over the new letters
        this.shining?.kill();
        this.shining = shine(this.title, { ...H.shine.offer });
      }
    }
    return !!o !== !!was || o?.pct !== was?.pct;
  }
  get has(): boolean {
    return !!this.shown;
  }
  setClock(v: string): void {
    this.clock.text = v;
  }

  /** Lays the plate out at width `w`, right to left: the arrow, the clock's pill with the stopwatch over its left end,
   * then the words get the rest. Narrow windows leave out the arrow, then the stopwatch (letters never under legible.px). */
  layout(w: number): void {
    this.w = w;
    const C = H.comp, P = OP.pill, mid = C.offerMidY;
    this.cap.resize(w, OB.h);
    this.tag.position.set(H.layout.offer.tag.x, H.layout.offer.tag.y);
    this.chev.visible = w >= C.chevMinW;
    this.chev.position.set(w - OP.chev.inset, mid);
    const pr = this.chev.visible ? w - OP.chev.inset - OP.chev.size / 2 - P.gap : w - P.edge;
    this.watch.visible = w >= C.watchMinW;
    const padL = this.watch.visible ? P.padL : P.padBare;
    // the pill is as wide as its clock's cells (they never change width): the digits never touch its ends
    const padR = this.watch.visible ? P.padR : P.padBare, pw = padL + this.clock.span + padR;
    this.clock.position.set(Math.round(pr - pw + padL + this.clock.span / 2), mid);
    this.watch.position.set(pr - pw + OP.watch.over, mid);
    this.pill.resize(pw, P.h);
    this.pill.position.set(pr - pw, mid - P.h / 2);
    const room = (this.watch.visible ? this.watch.x - OP.watch.size / 2 : pr - pw) - OP.textGap - OP.textX;
    this.title.setFit(room);
    this.title.position.set(OP.textX, mid);
  }

  /** the checks (home's `homeRects`): where the parts are on the screen (null: not shown), and where the title's origin is
   * (the first letter's edge and the line's middle; its picture has its own padding, so its bounds do not tell) */
  parts(): Record<"tag" | "title" | "pill" | "chev", { x: number; y: number; w: number; h: number } | null> & { origin: { title: { x: number; y: number } | null } } {
    const r = (c: Container | null) => {
      if (!c || !c.visible) return null;
      const b = c.getBounds();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const o = (c: Container | null) => (c && c.visible ? c.getGlobalPosition() : null);
    return { tag: r(this.tag), title: r(this.title), pill: r(this.pill), chev: r(this.chev), origin: { title: o(this.title) } };
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.shining?.kill();
    super.destroy(options);
  }
}
