// What the film shows: the blurred moments of the won video, the same pieces the wheel's old film plays (games/chest/peek.ts); without one,
// the reels' own blurred pictures.
import type { Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { peekLook } from "../../../design/parts/peek";
import { videoLook } from "../../../design/parts/reelsVideo";
import type { Piece } from "../../chest/peek";
import { part } from "../parts";

const V = videoLook.spare;

export class Frames {
  readonly pics: readonly Texture[];
  /** pictures a second; after how many of them the film jumps to another moment */
  readonly fps: number;
  readonly jump: number;
  constructor(piece: Piece | null) {
    this.pics = piece?.frames ?? Array.from({ length: V.n }, (_, i) => part(`rl_frag${i}` as ArtName));
    this.fps = piece ? peekLook.sheet.fps : V.fps;
    this.jump = piece ? peekLook.sheet.frames / peekLook.sheet.moments : 1;
  }
  at(n: number): Texture {
    const all = this.pics.length;
    return this.pics[((n % all) + all) % all];
  }
  /** the share of a picture's width seen in a window so wide for its height */
  across(wide: number): number {
    const p = this.pics[0].orig;
    return Math.min(1, (wide * p.height) / p.width);
  }
}
