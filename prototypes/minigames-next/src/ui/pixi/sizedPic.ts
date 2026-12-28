// A picture drawn by code to the size of its place, with one canvas and one texture for its whole life: at another size the same canvas is
// drawn again. (A picture kept per size stayed in memory for every width a dragged window had passed, and in the atlas for good.)
import { Texture } from "pixi.js";
import { canvasSource } from "./canvasSource";

export class SizedPic {
  private cv = document.createElement("canvas");
  private made: Texture | null = null;
  /** `paint` gets a context in CSS px with (0,0) at the picture's corner */
  constructor(private paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {}

  /** The art arrived after layout. Keep the same texture on every sprite using it. */
  repaint(): void {
    if (!this.made) return;
    const { resolution } = this.made.source;
    this.draw(this.cv.width / resolution, this.cv.height / resolution, resolution, this.cv.width, this.cv.height);
    this.made.source.update();
  }

  private draw(w: number, h: number, res: number, W: number, H: number): void {
    const cv = this.cv;
    // Reset the clip, transform and pixels even when the canvas keeps its dimensions.
    cv.width = W;
    cv.height = H;
    const c = cv.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.scale(res, res);
    this.paint(c, w, h);
  }

  /** The picture `w` × `h` CSS px at `res` device px each; drawn only when that differs from what it is. */
  at(w: number, h: number, res: number): Texture {
    const W = Math.max(1, Math.ceil(w * res)), H = Math.max(1, Math.ceil(h * res)), cv = this.cv;
    if (this.made && cv.width === W && cv.height === H && this.made.source.resolution === res) return this.made;
    this.draw(w, h, res, W, H);
    if (this.made) {
      // (told of another size it goes to the card with it, told of the same one it does not)
      const source = this.made.source;
      if (!source.resize(W / res, H / res, res)) source.update();
    } else {
      this.made = new Texture({ source: canvasSource(cv, res, { autoGenerateMipmaps: true }) });
      this.made.dynamic = true;
    }
    return this.made;
  }
}
