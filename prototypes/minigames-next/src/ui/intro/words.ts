// Words with some of them in gold. A text marks its gold words with asterisks («получи *ключ* в комнату»); a new line
// starts a paragraph, and a paragraph that starts with a number («1. …») is a list item: its number hangs before its lines.
// A no-break space glues two words so a line never breaks between them («видео ×1»). Words between underscores are a link
// («по _правилам Telegram_»): gold, underlined, a tap on them calls the block's `onLink`. This lays the words out in lines of at
// most a width, every line from the block's reading edge (left, right for Arabic), with the same space between all words;
// the block sits in the middle, so the room at its two sides is the same.
// One label per run of a word, so every language's own letters and the screen's pixel density work as everywhere else.
import gsap from "gsap";
import { Container, Graphics } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { palette } from "../../design/tokens";
import { lineOf, typeSet } from "../../design/type-set";
import { screenHit } from "../pixi/hit";
import { label, pressable, type Label } from "../pixi/kit";
import { isRtlText } from "../pixi/sticker";

const L = introLook.words;
const SIZE = typeSet.text.size, LINE = lineOf(SIZE), GAP = SIZE * L.space;
const NUM = /^(\d+[.)])\s+/;
const GLUE = "\u00a0";

interface Piece { text: string; gold: boolean; link: boolean }
interface Word { pieces: Piece[]; glued: boolean }
/** a text split into words, each word into runs of one colour: "a *b*c d" → [[a], [b gold, c], [d]]; a word after a
 *  no-break space is glued to the one before it; "_x_" marks a link */
export function wordsOf(src: string): Word[] {
  const words: Word[] = [];
  let gold = false, link = false, glue = false;
  let cur: Piece[] = [];
  let buf = "";
  const flush = (): void => {
    if (buf) cur.push({ text: buf, gold, link });
    buf = "";
  };
  const end = (next: boolean): void => {
    flush();
    if (cur.length) words.push({ pieces: cur, glued: glue });
    cur = [];
    glue = next;
  };
  for (const ch of src) {
    if (ch === "*") {
      flush();
      gold = !gold;
    } else if (ch === "_") {
      flush();
      link = !link;
    } else if (ch === GLUE) end(true);
    else if (/\s/.test(ch)) end(false);
    else buf += ch;
  }
  end(false);
  return words;
}

/** `links`: which of the pieces are a link's */
type Run = { pieces: Label[]; links: boolean[]; w: number; glued: boolean };
/** `box` holds all of a paragraph; `under`: the lines under its links' words */
type Para = { num: Label | null; words: Run[]; box: Container; under: Graphics };
type Line = { words: Run[]; w: number };

export class Words extends Container {
  private paras: Para[] = [];
  private rtl: boolean;
  constructor(text: string, onLink?: () => void) {
    super({ label: "words" });
    this.rtl = isRtlText(text);
    for (const src of text.split("\n")) {
      const m = NUM.exec(src);
      const num = m ? label(m[1], "hot") : null;
      const box = new Container({ label: "para" }), under = new Graphics();
      box.addChild(under);
      if (num) box.addChild(num);
      const words: Run[] = [];
      for (const w of wordsOf(m ? src.slice(m[0].length) : src)) {
        const pieces = w.pieces.map((p) => {
          const l = label(p.text, p.gold || p.link ? "hot" : "text");
          if (p.link && onLink) {
            pressable(l, onLink, { scale: 1 });
            // the word's width is read at the tap: its letters may still be on their way when it is made
            screenHit(l, { x: 0, y: -LINE / 2, get w() { return l.textWidth; }, h: LINE }, { x: 0 });
          }
          return l;
        });
        words.push({ pieces, links: w.pieces.map((p) => p.link), w: pieces.reduce((s, l) => s + l.textWidth, 0), glued: w.glued });
        box.addChild(...pieces);
      }
      if (words.length) this.paras.push({ num, words, box, under });
      this.addChild(box);
    }
  }

  /** how many paragraphs it has */
  get count(): number {
    return this.paras.length;
  }
  /** Lights paragraph `i`: the others go to `rest` (opacity), in `duration` s. A link
   *  answers only in a lit paragraph. */
  focus(i: number, rest: number, duration: number): void {
    this.paras.forEach((p, j) => {
      p.box.eventMode = j === i ? "passive" : "none";
      gsap.to(p.box, { alpha: j === i ? 1 : rest, duration, overwrite: true });
    });
  }
  /** its motion stops (before it is destroyed) */
  still(): void {
    for (const p of this.paras) gsap.killTweensOf(p.box);
  }

  /** the words in lines of at most `maxW`; glued words go to a line together */
  private wrap(words: Run[], maxW: number): Line[] {
    const groups: Run[][] = [];
    for (const w of words) {
      if (w.glued && groups.length) groups[groups.length - 1].push(w);
      else groups.push([w]);
    }
    const lines: Line[] = [];
    let cur: Line = { words: [], w: 0 };
    for (const g of groups) {
      const gw = g.reduce((s, w) => s + w.w, 0) + GAP * (g.length - 1);
      const next = cur.words.length ? cur.w + GAP + gw : gw;
      if (cur.words.length && next > maxW) {
        lines.push(cur);
        cur = { words: [...g], w: gw };
      } else {
        cur.words.push(...g);
        cur.w = next;
      }
    }
    if (cur.words.length) lines.push(cur);
    return lines;
  }

  /** puts a line's words from `x` (its reading start) on the line whose middle is `y` */
  private put(under: Graphics, ln: Line, x: number, y: number): void {
    // a link's line runs under its pieces, and on through the space to a next word that goes on with the link
    const uy = y + SIZE * L.link.below;
    ln.words.forEach((w, i) => {
      let px = x;
      w.pieces.forEach((p, j) => {
        const on = w.links[j], last = j === w.pieces.length - 1;
        const reach = on && last && ln.words[i + 1]?.links[0] ? GAP : 0;
        if (this.rtl) px -= p.textWidth;
        p.position.set(px, y);
        if (on) under.rect(this.rtl ? px - reach : px, uy, p.textWidth + reach, L.link.thick);
        if (!this.rtl) px += p.textWidth;
      });
      x = this.rtl ? x - w.w - GAP : x + w.w + GAP;
    });
  }

  /** Lays the words in lines of at most `maxW`, every line from the block's reading edge; the block is as wide as its widest
   *  line and centred on x = 0 (so the room at its two sides is the same), the first line's middle at y = line / 2.
   *  Returns the block's width and height. */
  layout(maxW: number): { w: number; h: number } {
    const dir = this.rtl ? -1 : 1;
    // every number of a list hangs in one column as wide as the widest of them
    const numW = Math.max(0, ...this.paras.map((p) => p.num?.textWidth ?? 0));
    const indent = numW ? numW + SIZE * L.numGap : 0;
    const laid = this.paras.map((p) => {
      const ind = p.num ? indent : 0;
      return { p, ind, lines: this.wrap(p.words, maxW - ind) };
    });
    const widest = Math.max(0, ...laid.flatMap(({ ind, lines }) => lines.map((l) => ind + l.w)));
    const start = (-dir * widest) / 2;
    let y = 0;
    laid.forEach(({ p, ind, lines }, i) => {
      if (i) y += LINE * L.para;
      if (p.num) p.num.position.set(this.rtl ? start - p.num.textWidth : start, y + LINE / 2);
      p.under.clear();
      for (const ln of lines) {
        this.put(p.under, ln, start + dir * ind, y + LINE / 2);
        y += LINE;
      }
      p.under.fill(palette[L.link.color]);
    });
    return { w: widest, h: y };
  }
}
