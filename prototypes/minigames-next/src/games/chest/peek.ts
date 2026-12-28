// The blurred preview of a won video («предпоказ», design/parts/peek.ts): a few moments of the very video the player won,
// blurred by the bot, played in the film window of ui/pixi/peekFilm.ts: here its pieces are loaded and cut. The bot cuts them out of the video itself
// (services/peek_queue.py) and the server sends their addresses with the cards and the chests (`peek`, `peeks`) while the
// owner's switch «Предпоказ видео» is on. A chest without its piece keeps the animated cover.
// The demo's `&peek` shows drawn stand-ins instead (lab/peekDemo.ts, never in the bot's build).
import { Assets, Rectangle, Texture } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { dev, DEMO } from "../../services/api";
import { FILM_CROP, type Piece } from "../../ui/pixi/peekFilm";
import { briefFrames, cellsOf } from "./peekSheet";

const S = peekLook.sheet;

/** The demo shows its stand-in pieces (`&peek`); never outside the demo. */
export const demoPeek = (): boolean => import.meta.env.MODE !== "bot" && DEMO && dev("peek") !== null;

const pieces = new Map<string, Promise<Piece | null>>();

/** the cell is square, the picture between the strips narrower: each frame is its middle part */
function cut(sheet: Texture, url: string): Piece {
  const { cell, cols, jumps } = cellsOf(sheet.width, sheet.height, url), cw = cell * FILM_CROP;
  const frames = Array.from(jumps, (_, i) => {
    const x = (i % cols) * cell + (cell - cw) / 2, y = Math.floor(i / cols) * cell;
    return new Texture({ source: sheet.source, frame: new Rectangle(x, y, cw, cell) });
  });
  return { frames, jumps, duration: frames.length / S.fps };
}
/** The piece in at most `seconds`: the beginnings of all its moments (the same texture). */
export function brief(p: Piece, seconds: number): Piece {
  const at = briefFrames(p.jumps, Math.round(seconds * S.fps));
  return at.length === p.frames.length ? p : { frames: at.map((i) => p.frames[i]), jumps: Uint8Array.from(at, (i) => p.jumps[i]), duration: at.length / S.fps };
}

/** The piece of a sheet at `url` (loaded once; a failed load is no piece). The sheets load side by side: at most the three
 *  chests' (~50 KB each) — a deck of two and more videos asks for none — and one after another they came too late for a
 *  quick tap (owner 2026-12-20). */
function loadPiece(url: string | null | undefined): Promise<Piece | null> {
  if (!url) return Promise.resolve(null);
  let p = pieces.get(url);
  if (!p) {
    p = Assets.load<Texture>(url).then((tex) => cut(tex, url)).catch(() => null);
    pieces.set(url, p);
  }
  return p;
}

/** The pieces of these addresses, in order (the server's `peek` / `peeks`; "" or null: none), in the demo its stand-ins */
export async function piecesOf(urls: readonly (string | null | undefined)[], each?: (i: number, p: Piece | null) => void): Promise<(Piece | null)[]> {
  // the mode is spelt out here so that the bot's build drops the stand-ins' module altogether
  const shown = import.meta.env.MODE !== "bot" && demoPeek() ? (await import("../../lab/peekDemo")).demoPeeks(urls.length) : urls;
  return Promise.all(shown.map((u, i) => loadPiece(u).then((p) => (each?.(i, p), p))));
}

/** The screen that showed them is gone: their sheets leave the memory (a deck of ten is ten sheets) */
export function dropPieces(keep: readonly (string | null)[] = []): void {
  for (const url of pieces.keys()) {
    if (keep.includes(url)) continue;
    pieces.delete(url);
    void Assets.unload(url).catch(() => undefined);
  }
}
