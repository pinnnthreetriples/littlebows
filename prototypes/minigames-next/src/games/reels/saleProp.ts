// What a winner has become on its way to the red page (saleWay.ts), in parts: the clapper whose bar claps, or the fan whose cards shut and snap open; its shadow and its light on the
// cloth behind it. Its gold sign (the triangle, the «%») leaves it for the page. Middle: its own. Look: design/parts/reelsWay.ts.
import { Container, type Sprite } from "pixi.js";
import { wayLook } from "../../design/parts/reelsWay";
import { clamp01, inQuad, lerp, outBack } from "../../fx/curves";
import { part, spr } from "./parts";

const P = wayLook.prop, C = wayLook.clapper, F = wayLook.fan, { open: OPEN, hit: HIT } = wayLook.beat;
export type Won = "video" | "sale";

export class Prop {
  /** under it, on the cloth: they do not turn with it */
  readonly shade = spr("rl_shade", 0, 0, P.shade.k);
  readonly light = spr("rl_glow", 0, 0, P.light.k);
  readonly body = new Container({ label: "prop" });
  private readonly clapper = new Container({ label: "clapper" });
  private readonly fan = new Container({ label: "fan" });
  private readonly bar = spr("rl_clap_bar");
  private readonly cards: Sprite[] = F.cards.map((name) => spr(name, 0, 0, F.k));
  private readonly pct = spr("rl_tag_pct", 0, F.sign, F.signK);
  /** its sign, on its own way; it is a light one: it flies over everything */
  readonly sign = spr("rl_tag_pct", 0, 0, F.signK);
  private kind: Won = "video";
  constructor() {
    const low = spr("rl_clap_low"), [x, y] = C.hinge;
    low.anchor.set(C.low[0], C.low[1]);
    this.bar.anchor.set(C.bar[0], C.bar[1]);
    low.position.set(x, y);
    this.bar.position.set(x, y);
    this.clapper.addChild(this.bar, low);
    this.fan.addChild(...this.cards, this.pct);
    this.body.addChild(this.clapper, this.fan);
    this.shade.alpha = P.shade.a;
    this.light.tint = P.light.tint;
    this.light.blendMode = "add";
    this.show(false);
  }
  show(on: boolean): void {
    this.body.visible = this.shade.visible = this.light.visible = on;
    this.sign.visible = false;
  }
  become(kind: Won): void {
    const video = (this.kind = kind) === "video";
    this.clapper.visible = video;
    this.fan.visible = !video;
    this.pct.visible = true;
    this.sign.texture = part(video ? "rl_clap_play" : "rl_tag_pct");
    this.beat(1);
  }
  /** its own picture has no gold sign any more */
  strip(): void {
    this.pct.visible = false;
  }
  /** where its sign lies on it, and how big */
  get signY(): number {
    return this.kind === "video" ? C.play[1] : F.sign;
  }
  get signK(): number {
    return this.kind === "video" ? 1 : F.signK; // not-look: as it is drawn
  }
  /** the beat, 0..1: it draws back, strikes at `hit`, and comes to rest */
  beat(u: number): void {
    const wind = u < HIT ? inQuad(u / HIT) : 1 - clamp01((u - HIT) / (1 - HIT)), on = u > 0 && u < 1;
    if (this.kind === "video") {
      // the bar opens wide, falls on the board, springs up to where it lay
      const open = u < OPEN ? outBack(u / OPEN) : 0;
      this.bar.rotation = !on ? 0 : u < OPEN ? C.open * open : u < HIT ? lerp(C.open, C.shut, inQuad((u - OPEN) / (HIT - OPEN))) : C.shut * (1 - outBack(clamp01((u - HIT) / (1 - HIT))));
      this.clapper.y = on ? C.jump * (u < HIT ? -(u / HIT) : Math.cos(((u - HIT) / (1 - HIT)) * Math.PI * 2) * wind) : 0; // not-look: a round of a spring
      return;
    }
    const k = !on ? 1 : u < HIT ? lerp(1, F.shut, wind) : lerp(F.shut, 1, outBack((u - HIT) / (1 - HIT), (F.over - 1) * 14)); // not-look: the curve's own number for so much over
    for (let i = 0; i < this.cards.length; i++) {
      const a = F.turns[i] * k, s = this.cards[i];
      s.rotation = a;
      s.position.set(Math.sin(a) * F.r, F.y - Math.cos(a) * F.r);
    }
    this.fan.y = on ? -F.jump * wind : 0;
  }
}
