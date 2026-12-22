// The won video's card: the gold frame, the pieces playing in it and the fire that eats it from the rim to the middle. One quad with a
// shader of its own: no filter (it would draw the card into a picture first), no mask; the noise is a small picture made once, so a pixel
// costs a few reads. Its look follows the theatre's mockup: a scorched edge, a glowing rim, tongues that rise from it.
import { type CanvasSource, GlProgram, Mesh, MeshGeometry, Shader, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { FRAGMENT, VERTEX } from "../../design/parts/reelsFire";
import { canvasSource } from "../../ui/pixi/canvasSource";
import { bake, down, round, rounded } from "./parts";
import { Cuts } from "./cuts";

const F = reelsLook.film, FR = F.frame, W = F.w + 2 * F.rim, H = F.h + 2 * F.rim, AREA_W = W + F.fire.padX, AREA_H = H + F.fire.padY;

/** the frame: gold, a ruby band with bulbs, a gold line; its middle is cut out for the screen */
const frameTex = (): Texture => bake("rl:filmFrame", W, H, (c) => {
  rounded(c, 0, 0, W, H, FR.r, down(c, 0, H, FR.gold));
  rounded(c, FR.bandIn, FR.bandIn, W - 2 * FR.bandIn, H - 2 * FR.bandIn, FR.bandR, FR.band);
  rounded(c, FR.lineIn, FR.lineIn, W - 2 * FR.lineIn, H - 2 * FR.lineIn, FR.lineR, FR.line);
  const all = 2 * (F.w + F.h), a = F.rim - FR.lampOff, far = F.rim + FR.lampOff;
  for (let i = 0; i < FR.lamps; i++) {
    const d = (all * i) / FR.lamps, w = F.w, h = F.h;
    const [x, y] = d < w ? [F.rim + d, a] : d < w + h ? [w + far, F.rim + d - w] : d < 2 * w + h ? [F.rim + 2 * w + h - d, h + far] : [a, F.rim + all - d];
    round(c, x, y, FR.glowR, FR.lampGlow);
    round(c, x, y, FR.lampR, FR.lamp);
  }
  c.globalCompositeOperation = "destination-out";
  rounded(c, F.rim, F.rim, F.w, F.h, FR.holeR, "black");
});

const CELLS = 8, BYTE = 255; // not-look: cells of the noise across its picture
let noise: CanvasSource | null = null;
/** three layers of smooth noise that tile, in one small picture */
function noiseSource(): CanvasSource {
  if (noise && !noise.destroyed) return noise;
  const n = F.fire.noise, cv = document.createElement("canvas"), grid = Array.from({ length: (CELLS * 4) ** 2 }, Math.random);
  cv.width = cv.height = n;
  const c = cv.getContext("2d")!, img = c.createImageData(n, n);
  const at = (x: number, y: number, m: number): number => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const g = (a: number, b: number): number => grid[(a % m) + (b % m) * CELLS * 4];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let s = 0;
      for (const [k, a] of [[1, 0.55], [2, 0.3], [4, 0.15]]) s += a * at((x * CELLS * k) / n, (y * CELLS * k) / n, CELLS * k); // not-look: the layers' shares, one in all
      const o = (y * n + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = s * BYTE;
      img.data[o + 3] = BYTE;
    }
  c.putImageData(img, 0, 0);
  return (noise = canvasSource(cv, 1, { addressMode: "repeat" }));
}
export const burnAhead = (): (() => void)[] => [() => void frameTex(), () => void noiseSource()];

const rect = (t: Texture, out: Float32Array): Float32Array => {
  const u = t.uvs;
  out[0] = u.x0;
  out[1] = u.y0;
  out[2] = u.x2;
  out[3] = u.y2;
  return out;
};
let program: GlProgram | null = null;

export class BurningCard extends Mesh<MeshGeometry, Shader> {
  readonly cuts = new Cuts(F.w, F.h);
  /** how far the fire has come: 0 none, 1.3 nothing is left */
  burn = 0;
  private readonly rects: Float32Array[];
  private readonly u: { uBurn: number; uTime: number; uFlash: number; uAlpha: number; uCut: Float32Array; uPieceRect: Float32Array; uSeed: Float32Array };
  constructor() {
    const x = AREA_W / 2, y = AREA_H / 2, frame = frameTex(), four = "vec4<f32>", two = "vec2<f32>", one = "f32";
    program ??= GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: "reels-burn" });
    const geometry = new MeshGeometry({ positions: new Float32Array([-x, -y, x, -y, x, y, -x, y]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    const cuts = new Cuts(F.w, F.h);
    const shader = new Shader({
      glProgram: program,
      resources: {
        uRim: frame.source, uPiece: cuts.pics[0].source, uNoise: noiseSource(),
        burn: {
          uRimRect: { value: rect(frame, new Float32Array(4)), type: four }, uPieceRect: { value: rect(cuts.pics[0], new Float32Array(4)), type: four }, uCut: { value: new Float32Array(4), type: four },
          uCard: { value: new Float32Array([W, H]), type: two }, uScreen: { value: new Float32Array([F.w, F.h]), type: two }, uArea: { value: new Float32Array([AREA_W, AREA_H]), type: two }, uSeed: { value: new Float32Array(2), type: two },
          uBurn: { value: 0, type: one }, uTime: { value: 0, type: one }, uFlash: { value: 0, type: one }, uAlpha: { value: 1, type: one },
        },
      },
    });
    super({ geometry, shader, label: "burningCard" });
    this.rects = this.cuts.pics.map((t) => rect(t, new Float32Array(4)));
    this.u = shader.resources.burn.uniforms;
  }
  /** a new video: whole, its first piece on */
  fresh(): void {
    this.burn = this.u.uTime = 0;
    this.u.uSeed[0] = Math.random();
    this.u.uSeed[1] = Math.random();
    this.cuts.play();
  }
  step(dt: number): void {
    const c = this.cuts, u = this.u;
    c.step(dt);
    u.uTime += dt;
    u.uBurn = this.burn;
    u.uFlash = c.flash;
    u.uCut[0] = c.sx;
    u.uCut[1] = c.sy;
    u.uCut[2] = c.mx;
    u.uCut[3] = 0.5;
    u.uPieceRect.set(this.rects[c.i]);
  }
  override destroy(): void {
    const g = this.geometry, s = this.shader;
    super.destroy({ children: true });
    g.destroy(true);
    s?.destroy();
  }
}
