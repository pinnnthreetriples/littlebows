// The room between two letters (kerning) of a letter page (ui/pixi/kit.ts letterFont). Pixi 8.24 measures every letter a page gets
// against every letter it already holds, twice each (DynamicBitmapFont._applyKerning), in the frame the word is first made: that was
// 459 of the 759 ms of work in which the video chest first opened (a processor 4 times slower, 2026-12-22). A line needs only the
// pairs that stand in it: they are measured here when a text is asked for, each once.
// Pixi also measures the pair the wrong way round for half of them («АТ» for «ТА»), and which half depends on which letter the page got
// first; here a pair is always measured as it is read.
import { CanvasTextMetrics } from "pixi.js";

/** what is used of Pixi's DynamicBitmapFont (its `_applyKerning` is private: looked at in 8.24.0, pinned in package.json) */
export interface LetterPage {
  chars: Record<string, { kerning: Record<string, number> } | undefined>;
  ensureCharacters(text: string): void;
  _applyKerning(added: string[], context: { measureText(t: string): { width: number } }, scale: number): void;
}

/** From now on the page measures only the pairs of the texts it is asked for. `same`: letters that stand for another one. */
export function measureOnlyUsedPairs(page: LetterPage, same: Record<string, string> = {}): void {
  let context: { measureText(t: string): { width: number } } | null = null, scale = 1;
  const alone = new Map<string, number>();
  const width = (c: string): number => {
    let w = alone.get(c);
    if (w === undefined) alone.set(c, (w = context!.measureText(c).width));
    return w;
  };
  // Pixi hands over the page's canvas with the font set, each time letters were drawn on it
  page._applyKerning = (_added, c, k) => {
    context = c;
    scale = k;
  };
  const ensure = page.ensureCharacters.bind(page);
  page.ensureCharacters = (text) => {
    ensure(text);
    if (!context) return;
    let before = "";
    for (const c of CanvasTextMetrics.graphemeSegmenter(text)) {
      const pairs = page.chars[c]?.kerning;
      if (before && pairs && pairs[before] === undefined) {
        const a = same[before] ?? before, b = same[c] ?? c;
        pairs[before] = (context.measureText(a + b).width - width(a) - width(b)) / scale;
      }
      before = c;
    }
  };
}
