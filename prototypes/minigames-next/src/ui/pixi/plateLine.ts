// The plate of a short message: a violet capsule in gold, a live medal standing out of its near end, the words after it. One look for
// everything the game says in a line: what is missing, what has come, what is awaited, what went wrong. Origin: its middle.
// Shown over a screen by ui/notice.ts; the sheets lay it as a line of theirs.
import gsap from "gsap";
import { Container, Sprite, type Texture } from "pixi.js";
import { noticeLook as N } from "../../design/parts/notice";
import { ease, rgba } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { atlasPiece } from "./atlas";
import { Frame } from "./frames";
import { label, pic, sharpPic, warmLetters } from "./kit";
import { Price } from "./starLine";
import { isRtlText, Sticker } from "./sticker";
import { Stopwatch } from "./stopwatch";

/** short: not enough stars; stars, tries: they have come; done: saved; wait: they come after the payment; net: no connection;
 *  alert: a refusal; soon: not open yet */
export type NoticeKind = "short" | "stars" | "tries" | "done" | "wait" | "net" | "alert" | "soon";
/** words, or words around a number of stars (`before` and `after` as the language puts them) */
export type NoticeText = string | { before: string; stars: string; after: string };

let netTex: Texture | null = null;
/** the network's sign: a dot and arcs over it, painted once */
function netSign(): Texture {
  const W = N.net;
  return (netTex ??= atlasPiece(W.w, W.h, (c) => {
    const x = W.w / 2, up = -Math.PI / 2;
    for (const [color, dy] of [[W.shade, W.shadeDy], [W.color, 0]] as const) {
      c.fillStyle = c.strokeStyle = rgba(color, 1);
      c.lineWidth = W.line;
      c.lineCap = "round";
      c.beginPath();
      c.arc(x, W.baseY + dy, W.dot, 0, Math.PI * 2);
      c.fill();
      for (const r of W.radii) {
        c.beginPath();
        c.arc(x, W.baseY + dy, r, up - W.half, up + W.half);
        c.stroke();
      }
    }
  }));
}

const KINDS: readonly NoticeKind[] = ["short", "stars", "tries", "done", "wait", "net", "alert", "soon"];
/** The pictures and the letters of every plate, made ahead a kind a step (core/ahead.ts): the first one shown makes nothing. */
export function plateSteps(): (() => void)[] {
  return [
    () => warmLetters("row"),
    () => warmLetters("name"),
    ...KINDS.map((k) => () => new PlateLine(k, k === "short" ? { before: "", stars: "0", after: "" } : "").destroy({ children: true })),
  ];
}

export class PlateLine extends Container {
  readonly w: number;
  readonly h: number;
  private medal = new Container({ label: "medal" });
  /** what sways on the medal's place (the shake turns the medal itself) */
  private body = new Container({ label: "medalBody" });
  private glint: Sprite | null = null;
  private watch: Stopwatch | null = null;
  private sign: Sprite | null = null;

  constructor(private kind: NoticeKind, text: NoticeText, maxW: number = N.plate.maxW) {
    super({ label: "notice" });
    const P = N.plate, start = N.medal.x + N.medal.r + N.medal.gap, room = maxW - start - P.padX;
    const words = new Container({ label: "words" });
    const plain = typeof text === "string", rtl = isRtlText(plain ? text : text.before + text.after);
    let tw = 0, th = 0;
    if (plain) {
      const l = label(text, "row", { wrap: room, align: rtl ? "right" : "left" });
      l.position.set(rtl ? l.textWidth : 0, -l.drop);
      tw = l.textWidth;
      th = l.height;
      words.addChild(l);
    } else {
      const price = new Price(text.stars, "num");
      const row: { node: Container; w: number; mid: boolean; y: number }[] = [{ node: price, w: price.textWidth, mid: true, y: 0 }];
      for (const [s, first] of [[text.before.trim(), true], [text.after.trim(), false]] as const) {
        if (!s) continue;
        const l = label(s, "name");
        row[first ? "unshift" : "push"]({ node: l, w: l.textWidth, mid: false, y: -l.drop });
      }
      if (rtl) row.reverse();
      for (const { node, w, mid, y } of row) {
        if (tw) tw += N.priceGap;
        node.position.set(tw + (mid ? w / 2 : 0), y);
        tw += w;
        words.addChild(node);
      }
      const k = Math.min(1, room / tw);
      words.scale.set(k);
      tw *= k;
    }
    this.w = Math.ceil(start + tw + P.padX);
    this.h = Math.ceil(Math.max(P.h, th + P.padY * 2));
    const plate = new Frame("button2", this.w, this.h, P.h / 2);
    plate.position.set(-this.w / 2, -this.h / 2);
    // right to left: the medal at the other end
    words.x = rtl ? this.w / 2 - start - tw : -this.w / 2 + start;
    this.medal.x = (rtl ? 1 : -1) * (this.w / 2 - N.medal.x);
    this.medal.addChild(this.body);
    this.build();
    this.addChild(plate, words, this.medal);
  }

  private build(): void {
    const b = this.body, shine = (): void => {
      const g = (this.glint = pic("fx_glint", N.glint.size));
      g.blendMode = "add";
      g.position.set(N.glint.x, N.glint.y);
      b.addChild(g);
    };
    const tick = (): void => {
      const t = sharpPic("ui_check", N.tick.size);
      t.position.set(N.tick.x, N.tick.y);
      this.medal.addChild(t);
    };
    switch (this.kind) {
      case "short":
      case "stars":
        b.addChild(sharpPic("rb_star", N.star));
        shine();
        if (this.kind === "stars") tick();
        break;
      case "tries":
        b.addChild(sharpPic("ic_ticket", N.ticket));
        shine();
        tick();
        break;
      case "done":
        b.addChild(sharpPic("ui_check", N.disc));
        break;
      case "wait":
        b.addChild((this.watch = new Stopwatch(N.watch)));
        break;
      case "net":
        b.addChild(sharpPic("cx_base", N.disc), (this.sign = new Sprite(netSign())));
        this.sign.anchor.set(0.5);
        this.sign.y = N.net.y;
        break;
      case "alert": {
        const s = new Sticker({ text: "!", role: "big" });
        s.y = N.bang.y;
        b.addChild(sharpPic("lk_body", N.disc), s);
        break;
      }
      case "soon": {
        const L = N.lock, sh = sharpPic("lk_shackle", L.shackle), body = sharpPic("lk_body", L.body), hole = sharpPic("lk_hole", L.hole);
        sh.y = L.shackleY;
        body.y = L.y;
        hole.y = L.holeY;
        b.addChild(sh, body, hole);
      }
    }
  }

  /** The medal pops in (and shakes, when the news is bad), from `at` on `tl`. */
  enter(tl: gsap.core.Timeline, at: number): void {
    const I = N.in, S = N.shake, m = this.medal;
    tl.fromTo(m.scale, { x: I.medalK, y: I.medalK }, { ...N.rest, duration: I.medal, ease: ease.popStrong }, at);
    tl.fromTo(m, { rotation: I.turn * D2R }, { rotation: 0, duration: I.medal, ease: ease.pop }, at);
    if (this.kind !== "short" && this.kind !== "alert" && this.kind !== "soon") return;
    for (let i = 0; i < S.times; i++) {
      const left = 1 - i / S.times;
      tl.to(m, { rotation: (i % 2 ? -1 : 1) * S.deg * left * D2R, duration: S.step, ease: ease.wave }, at + S.at + i * S.step);
    }
    tl.to(m, { rotation: 0, duration: S.step, ease: ease.wave }, at + S.at + S.times * S.step);
  }

  /** `t`: seconds of the clock */
  tick(t: number): void {
    const w = Math.sin((t / N.sway.period) * Math.PI * 2);
    if (this.watch) this.watch.tick(t);
    else this.body.rotation = w * N.sway.deg * D2R;
    if (this.glint) {
      this.glint.alpha = Math.max(0, w);
      this.glint.rotation = w;
    }
    if (this.sign) this.sign.alpha = N.blink.low + (1 - N.blink.low) * (0.5 + 0.5 * Math.cos((t / N.blink.period) * Math.PI * 2)); // not-look: a wave from 0 to 1
  }

  override destroy(o?: Parameters<Container["destroy"]>[0]): void {
    gsap.killTweensOf([this, this.scale, this.medal, this.medal.scale]);
    super.destroy(o);
  }
}
