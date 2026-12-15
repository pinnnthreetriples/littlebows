// Words with some of them in gold. A text marks its gold words with asterisks («получи *ключ* в комнату»); this lays the
// words out in centred lines of at most a width, in the reading direction of the script (right to left for Arabic).
// One label per run of a word, so every language's own letters and the screen's pixel density work as everywhere else.
import { Container } from "pixi.js";
import type { ColorName } from "../../design/tokens";
import { label, type Label } from "../pixi/kit";
import { isRtlText } from "../pixi/sticker";

export interface WordsLook { size: number; line: number; space: number; color: ColorName; gold: ColorName; shadow: ColorName }

interface Piece { text: string; gold: boolean }
/** a text split into words, each word into runs of one colour: "a *b*c d" → [[a], [b gold, c], [d]] */
export function wordsOf(src: string): Piece[][] {
  const words: Piece[][] = [];
  let gold = false;
  let cur: Piece[] = [];
  let buf = "";
  const flush = (): void => {
    if (buf) cur.push({ text: buf, gold });
    buf = "";
  };
  const end = (): void => {
    flush();
    if (cur.length) words.push(cur);
    cur = [];
  };
  for (const ch of src) {
    if (ch === "*") {
      flush();
      gold = !gold;
    } else if (/\s/.test(ch)) end();
    else buf += ch;
  }
  end();
  return words;
}

export class Words extends Container {
  private words: { pieces: Label[]; w: number }[] = [];
  private rtl: boolean;
  constructor(text: string, private look: WordsLook) {
    super({ label: "words" });
    this.rtl = isRtlText(text);
    for (const w of wordsOf(text)) {
      const pieces = w.map((p) =>
        label(p.text, p.gold ? "bodyStrong" : "body", p.gold ? look.gold : look.color, { size: look.size, shadow: look.shadow }),
      );
      this.words.push({ pieces, w: pieces.reduce((s, l) => s + l.textWidth, 0) });
      this.addChild(...pieces);
    }
  }

  /** Lays the words in lines of at most `maxW`, each centred on x = 0, the first line's middle at y = line / 2.
   *  Returns the block's width and height. */
  layout(maxW: number): { w: number; h: number } {
    const L = this.look, gap = L.size * L.space;
    const lines: { words: typeof this.words; w: number }[] = [];
    let cur = { words: [] as typeof this.words, w: 0 };
    for (const w of this.words) {
      const next = cur.words.length ? cur.w + gap + w.w : w.w;
      if (cur.words.length && next > maxW) {
        lines.push(cur);
        cur = { words: [w], w: w.w };
      } else {
        cur.words.push(w);
        cur.w = next;
      }
    }
    if (cur.words.length) lines.push(cur);
    let widest = 0;
    lines.forEach((ln, i) => {
      widest = Math.max(widest, ln.w);
      // the cursor runs from the line's reading start; a piece's origin is its left edge
      let x = this.rtl ? ln.w / 2 : -ln.w / 2;
      for (const w of ln.words) {
        let px = x;
        for (const p of w.pieces) {
          if (this.rtl) px -= p.textWidth;
          p.position.set(px, (i + 0.5) * L.line);
          if (!this.rtl) px += p.textWidth;
        }
        x = this.rtl ? x - w.w - gap : x + w.w + gap;
      }
    });
    return { w: widest, h: lines.length * L.line };
  }
}
