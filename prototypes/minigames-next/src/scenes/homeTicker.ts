// THE TICKER of the home: the line of the latest wins that runs under the top bar, between its two lamps; in the owner's practice its
// band says whose page it is.
import { Container, Sprite } from "pixi.js";
import type { ArtName } from "../design/art";
import { iconOf, prizeOf } from "../design/catalog";
import { homeLook as H } from "../design/parts/home";
import { sheenLook } from "../design/parts/sheen";
import { smooth } from "../fx/curves";
import { edgeFade, softRes } from "../fx/textures";
import type { ServerWin } from "../services/api";
import { winsFeed } from "../services/game";
import { t as tr } from "../services/i18n";
import { capsule } from "../ui/pixi/frames";
import { label, pic } from "../ui/pixi/kit";
import { Sheen } from "../ui/pixi/sheen";
import { SizedPic } from "../ui/pixi/sizedPic";
import { isRtlText } from "../ui/pixi/sticker";

const T = H.tickerBar;
/** The picture of a feed line's prize (videos: by how many, as in the lists). */
const FEED_ART: Record<ServerWin["kind"], ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", stars: "rb_star", keys: "nt_key" };
const feedArt = (w: ServerWin): ArtName => (w.kind === "videos" ? iconOf(prizeOf({ videos: w.n })) : FEED_ART[w.kind]);

/** The ticker shows the server's feed of the latest wins (`winsFeed`): fewer than `minItems` lines, or none, and there is no
 *  ticker at all (the layout gives its place to the hero); nothing in it is made up outside the demo. */
export class Ticker extends Container {
  private practiceTag: Container | null = null;
  tickLampsOn: Sprite[] = [];
  readonly tickSheen = new Sheen(sheenLook.home.ticker);
  private tickRun = new Container({ label: "tickRun" });
  /** the names fade softly into the band's ends (owner 2026-12-15: they were cut off there) */
  private tickMask = new Sprite();
  private edges = new SizedPic((c, w, h) => edgeFade(c, w, h, T.fade.inset, T.fade.len));
  private tickW = 0;
  /** the ticker's lines (every copy of the feed's cycle) and their widths */
  private tickItems: { e: Container; w: number }[] = [];
  /** the feed had enough lines to show the ticker (else it is not built, nor drawn) */
  tickOn = false;
  /** the ticker band's width (the capsule's own bounds include its glow) */
  private tickBand: number = H.tickerBar.bandFallback;
  /** the ticker band's distance from the screen's sides */
  private tickX = 0;
  private lamps: Sprite[] = [];

  constructor() {
    super({ label: "ticker" });
    const all = winsFeed().filter((w) => w.n > 0 && w.kind in FEED_ART).slice(0, T.maxItems);
    // too short a feed is no ticker; its capsule is still made for the owner's practice tag
    this.tickOn = all.length >= T.minItems;
    const feed = this.tickOn ? all : [];
    const cap = capsule(T.w, T.h);
    cap.label = "cap";
    // one cycle of the feed; copies follow it until a band of the widest column is covered at any moment of the run
    const cycle = (x0: number, into: Container): number => {
      let x = x0;
      for (const w of feed) {
        const e = new Container({ label: "feedLine" });
        const ic = pic(feedArt(w), T.iconPic, 0, 0.5);
        ic.height = H.ticker.iconH;
        ic.scale.x = ic.scale.y;
        // the winner's name in white (the server hides it: «М***»), what was won in gold, in the reading order of the script.
        // The letters' middle (between the capitals' top and the line) stands on the icon's middle; the hiding asterisks,
        // which the font draws at the capitals' top, come down to that middle too
        const who = w.who || tr("feed.player");
        const hid = /^(.*?)(\*+)$/.exec(who);
        const name = label(hid ? hid[1] : who, "row");
        const stars = hid ? label(hid[2], "row") : null;
        const prize = label(tr(`feed.${w.kind}`, { n: w.n }), "hot");
        const pieces: Container[] = stars ? [name, stars, prize] : [name, prize];
        if (isRtlText(prize.text)) pieces.reverse();
        let px = ic.width + T.nameGap;
        pieces.forEach((p, i) => {
          if (i) px += [p, pieces[i - 1]].includes(name) && [p, pieces[i - 1]].includes(stars as Container) ? T.starsGap : T.prizeGap;
          p.position.set(px, T.textDy + (p === stars ? T.starsDy : 0));
          px += p.width;
        });
        const ew = px;
        e.addChild(ic, ...pieces);
        e.x = x;
        x += ew + T.itemGap;
        this.tickItems.push({ e, w: ew });
        into.addChild(e);
      }
      return x - x0;
    };
    this.tickW = cycle(0, this.tickRun);
    if (this.tickW > 0) for (let k = 1; k <= Math.ceil(H.comp.colMax / this.tickW); k++) cycle(k * this.tickW, this.tickRun);
    else this.tickW = 1;
    const tag = label(tr("home.practice"), "hot");
    tag.label = "practiceTag";
    this.practiceTag = tag;
    const lamps = this.lamps;
    for (const side of [0, 1]) {
      const off = pic("bulb_off", H.tickerBar.lampSize);
      const on = pic("bulb_on", H.tickerBar.lampSize);
      on.blendMode = "add";
      off.label = on.label = side ? "lampR" : "lampL";
      lamps.push(off, on);
    }
    this.addChild(cap, this.tickRun, ...lamps, this.tickMask, tag);
    this.tickRun.setMask({ mask: this.tickMask, channel: "alpha" });
    this.tickLampsOn = [lamps[1], lamps[3]];
    this.addChild(this.tickSheen);
  }

  anim(t: number): void {
    const w = this.tickBand;
    const run = this.tickRun;
    run.x = H.ticker.runX - (t * T.speed) % this.tickW;
    // the band's mask fades the run into its ends. A piece (icon, text) reaching the screen's edge, past the band and so
    // under the mask's clear end, also fades itself out before it would be drawn off the screen.
    const lo = -this.tickX, hi = w + this.tickX, G = T.fade.guard;
    for (const { e, w: ew } of this.tickItems) {
      const ex = run.x + e.x;
      e.visible = ex < hi + G && ex + ew > lo - G;
      if (!e.visible) continue;
      for (const p of e.children) {
        // the piece's real left edge (texts are centred on their x); measured once, the texts never change
        const q = p as Container & { lx?: number };
        q.lx ??= q.getLocalBounds().x * q.scale.x;
        const l = ex + p.x + q.lx, r = l + q.width;
        p.alpha = Math.min(smooth(lo, lo + G, l), smooth(hi, hi - G, r));
        p.visible = p.alpha > 0;
      }
    }
    const ph = (tt: number) => 0.5 + 0.5 * Math.cos((tt / H.tickerBar.lampPeriod) * Math.PI * 2);
    this.lamps[1].alpha = ph(t);
    this.lamps[3].alpha = ph(t + H.tickerBar.lampPhase);
  }

  /** its place on the screen (`x0`, `y`) and the column's width; `practice`: the owner's tag stands in the band */
  layout(x0: number, y: number, colW: number, practice: boolean): void {
    this.tickRun.visible = !practice;
    if (this.practiceTag) {
      // in the middle of the band, between its lamps (smaller when the column is narrow)
      const tag = this.practiceTag, room = colW - 2 * (H.layout.ticker.lampX + H.tickerBar.lampSize);
      tag.visible = practice;
      const own = tag.width / tag.scale.x;
      tag.scale.set(Math.min(1, room / Math.max(1, own)));
      tag.position.set(Math.round((colW - tag.width) / 2), H.layout.ticker.midY + H.tickerBar.textDy);
    }
    this.position.set(Math.round(x0), Math.round(y));
    const cap = this.children[0] as ReturnType<typeof capsule>;
    cap.resize(colW, H.tickerBar.h);
    this.tickSheen.box(0, 0, colW, H.tickerBar.h);
    this.tickBand = colW;
    this.tickX = Math.round(x0);
    this.tickRun.y = H.layout.ticker.midY;
    this.tickMask.texture = this.edges.at(Math.max(1, Math.round(colW)), H.tickerBar.h, softRes());
    this.tickMask.position.set(0, 0);
    const [, , lo, lon, ro, ron] = this.children as Sprite[];
    lo.position.set(H.layout.ticker.lampX, H.layout.ticker.midY);
    lon.position.copyFrom(lo.position);
    ro.position.set(colW + H.comp.lampOut - H.comp.lampHalf, H.layout.ticker.midY);
    ron.position.copyFrom(ro.position);
  }
}
