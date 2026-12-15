// THE DISCOUNT PLATE on the home (owner 2026-12-15: «плашка скидка снова поехала и стала кривой»): from the left a tag with
// «%», then two lines on one left axis — the gold title «СКИДКА −50%» and ONE plain line of what it is for — and at the
// right the clock in a dark pill (its digits in cells of one width, so the pill never breathes) and the arrow button. The
// tag, the words' block, the pill and the arrow share one horizontal axis (`mid`); without the line (a discount that is
// not for the regular videos) the title stands on that axis alone. Values: design/parts/home.ts (offerBar, offerPlate).
import type { RenderLayer } from "pixi.js";
import { Container, Graphics } from "pixi.js";
import { palette } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { capsule, Sheen } from "../ui/pixi/frames";
import { Label, label, pic, pressable } from "../ui/pixi/kit";
import { measure, Sticker } from "../ui/pixi/sticker";
import { shine } from "../ui/pixi/letters";
import { t as tr } from "../services/i18n";
import type { Offer } from "../services/game";
import { openOffer } from "../screens/sheets";

const OB = H.offerBar, OP = H.offerPlate;

/** «23:59:36» with every digit in a cell as wide as the widest digit and the colons in narrower ones */
class Clock extends Container {
  private cells: Sticker[] = [];
  private dw: number;
  private cw: number;
  private value = "";
  constructor() {
    super({ label: "clock" });
    this.dw = Math.max(...[..."0123456789"].map((d) => measure(d, OP.time.size, 0))) + OP.cell.pad;
    this.cw = measure(":", OP.time.size, 0) + OP.cell.pad;
  }
  /** the width of the cells in all (8 characters: two colons and six digits) */
  get span(): number {
    return [...(this.value || "00:00:00")].reduce((w, ch) => w + (ch === ":" ? this.cw : this.dw), 0);
  }
  set text(v: string) {
    if (v === this.value) return;
    const was = [...this.value], now = [...v];
    this.value = v;
    while (this.cells.length < now.length) {
      const c = new Sticker({ text: now[this.cells.length], style: "gold", tone: { ...OP.time } });
      this.cells.push(c);
      this.addChild(c);
    }
    while (this.cells.length > now.length) this.cells.pop()!.destroy({ children: true });
    let x = -this.span / 2;
    now.forEach((ch, i) => {
      const w = ch === ":" ? this.cw : this.dw;
      if (ch !== was[i]) this.cells[i].text = ch;
      this.cells[i].position.set(x + w / 2, 0);
      x += w;
    });
  }
  get text(): string {
    return this.value;
  }
}

export class OfferPlate extends Container {
  private cap = capsule(OB.w, OB.h);
  private tag = new Container({ label: "tag" });
  private pct;
  private title: Sticker;
  private sub: Label | null = null;
  private subText = "";
  private subSize = 0;
  private pill = new Graphics();
  private clock = new Clock();
  private watch = new Container({ label: "watch" });
  private chev = new Container({ label: "chev" });
  private watchBtn;
  private watchHand;
  private shown: { pct: number; scope: string | null } | null = null;
  private shining: gsap.core.Animation | null = null;
  readonly sheen = new Sheen(OB.w, OB.h, H.sheens.offerPeriod, H.sheens.offerDelay, H.sheens.offerAlpha);
  /** the plate's width as laid out */
  w = 0;

  constructor(glow: RenderLayer) {
    super({ label: "offer" });
    this.cap.label = "cap";
    const tagBody = pic("pt_tag", OB.tagSize, 0.5, OB.tagAnchorY);
    const ring = pic("pt_ring", OB.ringSize);
    ring.position.set(0, -2);
    this.pct = pic("pt_pct", OB.pctSize);
    this.pct.position.set(0, OB.pctY);
    this.tag.addChild(tagBody, ring, this.pct);
    this.title = new Sticker({ text: tr("home.offerTitle", { pct: 0 }), style: "gold", tone: { size: OB.titleSize, sw: 3, depth: 2 }, anchor: 0, letters: true, hot: true, layer: glow });
    const wc = pic("sw_case", OP.watch.size);
    this.watchBtn = pic("sw_btn", OB.btnSize);
    this.watchBtn.position.set(0, -H.offer.btnY);
    this.watchHand = pic("sw_hand", 4, 0.5, OB.handAnchorY);
    this.watchHand.position.set(0, 2);
    this.watch.addChild(this.watchBtn, wc, this.watchHand);
    this.chev.addChild(pic("bt_next", OP.chev.size));
    this.cap.addChild(this.sheen);
    this.addChild(this.cap, this.tag, this.title, this.pill, this.clock, this.watch, this.chev);
    pressable(this, () => void openOffer(), { scale: OB.pressScale });
  }

  /** the little animations (the tag swings, the percent breathes, the stopwatch ticks, the arrow nudges) */
  anim(t: number): void {
    this.tag.rotation = ((OB.tagDeg * Math.PI) / 180) * Math.sin((t / OB.tagPeriod) * Math.PI * 2);
    this.pct.scale.set((OB.pctSize / this.pct.texture.width) * (OB.pctBase + OB.pctAmp * Math.sin((t / OB.pctPeriod) * Math.PI * 2)));
    this.watchHand.rotation = (Math.floor((t % 1) * OB.handSteps) / OB.handSteps) * Math.PI * 2;
    this.watchBtn.y = H.offer.btnY + ((t % 1) < OB.hopFrac ? H.offer.btnHop : 0);
    this.chev.pivot.x = -OP.chev.nudge * Math.sin((t / OP.chev.period) * Math.PI * 2);
  }

  /** the player's discount (null: none) and the clock's text; true when the plate came or went or its words changed */
  set(o: Offer | null, clock: string): boolean {
    const was = this.shown;
    this.shown = o && { pct: o.pct, scope: o.scope };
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
    return !!o !== !!was || o?.pct !== was?.pct || o?.scope !== was?.scope;
  }
  get has(): boolean {
    return !!this.shown;
  }
  setClock(v: string): void {
    this.clock.text = v;
  }

  /** The line of what it is for, one line in the plain small type: the larger size while it fits, else the smaller. */
  private setSub(text: string, room: number): void {
    const S = OP.sub;
    const size = measure(text, S.size, 0) <= room ? S.size : S.minSize;
    if (this.sub && this.subText === text && this.subSize === size) return;
    this.sub?.destroy();
    this.sub = label(text, "small", S.color, { size });
    this.subText = text;
    this.subSize = size;
    this.addChild(this.sub);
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
    this.pill.clear().roundRect(pr - pw, mid - P.h / 2, pw, P.h, P.h / 2).fill({ color: palette[P.fill], alpha: P.alpha }).stroke({ color: palette[P.stroke], width: P.strokeW });
    const room = (this.watch.visible ? this.watch.x - OP.watch.size / 2 : pr - pw) - OP.textGap - OP.textX;
    this.title.setFit(room);
    // the line of what it is for only for the regular videos; without it the title is alone on the axis
    const has = this.shown?.scope === "video";
    if (has) this.setSub(tr("home.offerSub"), room);
    if (this.sub) this.sub.visible = has;
    this.title.position.set(OP.textX, has ? OP.titleY : mid);
    this.sub?.position.set(OP.textX + OP.sub.dx, OP.subY);
  }

  /** the checks (home's `homeRects`): where the parts are on the screen (null: not shown), and where the two lines' origins are
   * (the first letter's edge and the line's middle; their pictures have their own padding, so their bounds do not tell) */
  parts(): Record<"tag" | "title" | "sub" | "pill" | "chev", { x: number; y: number; w: number; h: number } | null> & { origin: Record<"title" | "sub", { x: number; y: number } | null> } {
    const r = (c: Container | null) => {
      if (!c || !c.visible) return null;
      const b = c.getBounds();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const o = (c: Container | null) => (c && c.visible ? c.getGlobalPosition() : null);
    return { tag: r(this.tag), title: r(this.title), sub: r(this.sub), pill: r(this.pill), chev: r(this.chev), origin: { title: o(this.title), sub: o(this.sub) } };
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.shining?.kill();
    super.destroy(options);
  }
}
