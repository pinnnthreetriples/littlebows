// THE TICKET, the home's main button: on the wheel's rim, or in the panel beside it. «КРУТИТЬ» big on it, what a spin costs on the small tag at its corner; once in
// a while it hops (scenes/homeHop.ts).
import { Container, Rectangle, type Sprite } from "pixi.js";
import { homeLook as H } from "../design/parts/home";
import { sheenLook } from "../design/parts/sheen";
import { uiLook } from "../design/parts/ui";
import { palette } from "../design/tokens";
import { D2R, lerp } from "../fx/curves";
import { wheelClosed, type Wallet } from "../services/game";
import { t as tr } from "../services/i18n";
import type { jelly } from "../ui/pixi/frames";
import { pic, pressable } from "../ui/pixi/kit";
import { Sheen } from "../ui/pixi/sheen";
import { measure, sizeIn, Sticker } from "../ui/pixi/sticker";
import type { TicketWords } from "./homeFit";
import { hopAt } from "./homeHop";

/** the tag's capsule round words `text` px wide */
const tagWidth = (text: number): number => Math.max(H.badge.tag.minW, Math.ceil(text) + uiLook.tag.pad * 2);

export class Ticket extends Container {
  badgeText!: Sticker;
  /** the light on the ticket: its picture, «КРУТИТЬ» and the green tag as one */
  private badgeSheen = new Sheen(sheenLook.home.ticket);
  readonly badgeInner = new Container();
  /** the ticket as the second slide's swap moves it (the hop turns `badgeInner` inside it; the badge's own tweens are the game's) */
  readonly badgeBox = new Container({ label: "ticketBox" });
  /** what a finger presses when the ticket is a button of its own (`button`) */
  readonly face = new Container({ label: "ticket" });
  /** the ticket's picture (the tutorial lights it) */
  badgeBody!: Sprite;
  readonly badgeTag = new Container({ label: "badgeTag" });
  badgeTagText!: Sticker;
  tagW = 0;
  private star!: Sprite;

  constructor(private badgeTagBg: ReturnType<typeof jelly>) {
    super({ label: "ticketBadge" });
    // the free-try ticket stuck on the rim
    const body = pic("tk_body", H.badge.bodyW);
    this.badgeBody = body;
    // the home's main button (owner 2026-12-15): «КРУТИТЬ» big on the ticket, what it costs on a small tag at its corner
    this.badgeText = new Sticker({ text: tr("wheel.spin"), role: "btn", fit: H.badge.textFit });
    this.badgeText.y = H.badge.wordY;
    const TG = H.badge.tag;
    this.badgeTagText = new Sticker({ text: tr("home.free"), role: "btnS" });
    this.badgeTag.addChild(this.badgeTagBg, this.badgeTagText);
    this.badgeTag.position.set(TG.x, TG.y);
    this.badgeTag.rotation = TG.turn * D2R;
    this.layoutTag();
    const star = pic("tk_star", H.badge.starSize);
    this.star = star;
    star.position.set(H.hero.badgeStar.x, H.hero.badgeStar.y);
    if (wheelClosed()) {
      const SN = H.gameCard.soon;
      body.tint = star.tint = palette[SN.tint];
      this.badgeText.alpha = SN.nameAlpha;
    }
    const inner = new Container();
    inner.addChild(body, this.badgeText, this.badgeTag, this.badgeSheen, star);
    inner.pivot.set(H.badge.bodyW * (H.badge.pivotX - 0.5), H.badge.bodyH * (H.badge.pivotY - 0.5));
    inner.position.copyFrom(inner.pivot);
    this.badgeInner = inner;
    this.badgeBox.addChild(inner);
    this.face.addChild(this.badgeBox);
    this.addChild(this.face);
  }

  /** a tap on the ticket (while the home lets it take one: `face.eventMode`) */
  button(go: () => void): void {
    pressable(this.face, go);
    this.face.hitArea = new Rectangle(-H.badge.bodyW / 2, -H.badge.bodyH / 2, H.badge.bodyW, H.badge.bodyH);
    this.face.eventMode = "none";
  }

  anim(t: number): void {
    const body = this.badgeBody, star = this.star;
    // hop once per 3.6 s
    const k = (t % H.badge.hopPeriod) / H.badge.hopPeriod;
    const { rot, sx, sy, ty } = hopAt(k);
    body.parent!.rotation = 0;
    body.rotation = this.badgeText.rotation = 0;
    this.badgeInner.rotation = (rot * Math.PI) / 180;
    this.badgeInner.scale.set(sx, sy);
    this.badgeInner.y = ty;
    const pr = k < H.hop.t1 ? lerp(-H.hopStar.rotA, H.hopStar.rotB, k / H.hop.len1) : k < H.hop.t2 ? lerp(H.hopStar.rotB, -H.hopStar.rotA, (k - H.hop.t1) / H.hop.len2) : k < H.hop.t4 ? lerp(-H.hopStar.rotA, H.hopStar.peak, (k - H.hop.t2) / H.hopStar.len3) : k < H.hopStar.t5 ? lerp(H.hopStar.peak, -H.hopStar.rotD, (k - H.hop.t4) / H.hopStar.len4) : lerp(-H.hopStar.rotD, -H.hopStar.rotA, (k - H.hopStar.t5) / H.hopStar.len5);
    star.rotation = (pr * Math.PI) / 180;
    this.badgeSheen.tick(t);
  }

  /** the tag is as wide as its words; true when that changed its width */
  layoutTag(): boolean {
    const w = tagWidth(this.badgeTagText.textWidth);
    const grew = w !== this.tagW;
    this.tagW = w;
    this.badgeTagBg.resize(w, uiLook.tag.h);
    this.badgeTagBg.position.set(-w / 2, -uiLook.tag.h / 2);
    if (this.end) this.keepTag(this.end);
    this.shapeTicket();
    return grew;
  }
  /** the right edge of the ticket's part of the window, once the home is laid out */
  private end = 0;
  /** a long tag («НЕТ ПОПЫТОК») on a narrow screen steps left of the ticket's middle, so that it ends before the edge `end` */
  keepTag(end: number): void {
    this.end = end;
    const TG = H.badge.tag, s = this.scale.x, over = this.x + (TG.x + (this.tagW / 2) * this.badgeTag.scale.x) * s - (end - TG.edge);
    this.badgeTag.x = TG.x - Math.max(0, over) / s;
  }
  ticketWords(): TicketWords {
    return { word: this.badgeText.style.size, tagWord: this.badgeTagText.style.size, tagW: this.tagW };
  }
  /** the smallest letters and the widest tag of all the words the ticket may ever say (scenes/home.ts `syncNumbers`): counted by them it
   *  keeps its size and its place when the free spin is gone or the tries run out */
  everWords({ price, tries }: Pick<Wallet, "price" | "tries">): TicketWords {
    const words = ["wheel.spin", "win.buy", "win.open.short"] as const, B = H.badge;
    const tags = [tr("home.free"), tr("home.noTries"), tr("home.prizeWaits"), tr("home.forPrice", { price }), tr("home.triesTag", { n: Math.max(B.tag.tries, tries) })];
    return {
      word: Math.min(...words.map((k) => sizeIn(tr(k), "btn", B.textFit))), tagWord: this.badgeTagText.style.size,
      tagW: Math.max(this.tagW, ...tags.map((t) => tagWidth(measure(t, "btnS")))),
    };
  }
  /** the light's shape: the ticket with its tag as it stands now */
  shapeTicket(): void {
    const g = this.badgeTag, w = this.tagW * g.scale.x, h = uiLook.tag.h * g.scale.y;
    this.badgeSheen.pic(this.badgeBody, { x: g.x - w / 2, y: g.y - h / 2, w, h });
  }
}
