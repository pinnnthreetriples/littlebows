// How a piece's sheet is laid out, from its size and its address (services/games/peek.py `address`), without Pixi: the bot's own cut
// has `peekLook.sheet`, the owner's one («ПРЕВЬЮ» in the editor) smaller cells, `f` frames and its moments' first frames in `m`.
import { peekLook } from "../../design/parts/peek";

const S = peekLook.sheet;

/** `jumps[i]` is 1 where frame i begins a moment: the film jumps there */
export interface Cells { cell: number; cols: number; jumps: Uint8Array }

export function cellsOf(width: number, height: number, url: string): Cells {
  const q = url.indexOf("?"), params = new URLSearchParams(q < 0 ? "" : url.slice(q + 1));
  const asked = Number(params.get("f")), own = Number.isInteger(asked) && asked > 0;
  const cell = own ? peekLook.ownSheet.cell : S.cell;
  const cols = Math.max(1, Math.round(width / cell)), room = cols * Math.max(1, Math.round(height / cell));
  const jumps = new Uint8Array(own ? Math.min(room, asked) : room);
  if (own) for (const at of (params.get("m") ?? "").split(",").map(Number)) if (at < jumps.length) jumps[at] = 1;
  if (!own) for (let i = 0; i < jumps.length; i += S.frames / S.moments) jumps[i] = 1;
  jumps[0] = 1;
  return { cell, cols, jumps };
}

/** Which frames to show when only `most` may be: every moment from its beginning, the time shared between them equally (what a
 *  short one leaves goes to the others). */
export function briefFrames(jumps: Uint8Array, most: number): number[] {
  const starts = [...jumps.keys()].filter((i) => jumps[i]), take = starts.map(() => 0);
  const long = starts.map((s, i) => (starts[i + 1] ?? jumps.length) - s);
  for (let left = Math.min(most, jumps.length); left > 0; )
    for (let i = 0; i < starts.length && left > 0; i++)
      if (take[i] < long[i]) {
        take[i]++;
        left--;
      }
  return starts.flatMap((s, i) => Array.from({ length: take[i] }, (_, k) => s + k));
}
