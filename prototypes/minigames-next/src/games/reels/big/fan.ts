// What a show of a big win stands in: a fan of light, blades of silk round its heart (opaque: it is the ground, not one more light on it), and the
// curtain that shuts over one show and is torn apart before the next. Meshes in the batch of the pictures: no mask, nothing made in a frame.
import { Container, Mesh, MeshGeometry, type Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, inCubic, inQuad, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { middle, part, whiteLight } from "../parts";

const F = bigLook.fan, C = bigLook.curtain;
type Look = (typeof bigLook.fans)[number];

/** a mesh of quads: `at` gives each point's place and its place on the picture */
function net(cols: number, rows: number, uv: (i: number, j: number) => readonly [number, number]): MeshGeometry {
  const n = (cols + 1) * (rows + 1), uvs = new Float32Array(2 * n), idx: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const p = j * (cols + 1) + i;
      [uvs[2 * p], uvs[2 * p + 1]] = uv(i, j);
      if (i < cols && j < rows) idx.push(p, p + 1, p + cols + 2, p, p + cols + 2, p + cols + 1);
    }
  const g = new MeshGeometry({ positions: new Float32Array(2 * n), uvs, indices: new Uint32Array(idx) });
  g.batchMode = "batch";
  return g;
}
class Net extends Mesh<MeshGeometry> {
  protected readonly pos: Float32Array;
  constructor(geometry: MeshGeometry, texture: Texture) {
    super({ geometry, texture });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.eventMode = "none";
  }
  protected put(): void {
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

export class Fan extends Net {
  constructor(readonly look: Look) {
    const { n, vary } = look, rings = F.rings, m = F.blades, edges = [0], cols = 2 * n - 1;
    for (let i = 0; i < n; i++) edges.push(edges[i] + 1 + vary * Math.sin(i * i * 2.4 + i)); // not-look: no two neighbours alike
    // two points on every seam: a blade begins its own picture there (the quad between them has no width)
    super(net(cols, rings.length - 1, (i, j) => [((i >> 1) % m + (i % 2 ? 1 - bigLook.few : bigLook.few)) / m, rings[j]]), part(look.art));
    for (let j = 0; j < rings.length; j++)
      for (let i = 0; i <= cols; i++) {
        const p = j * (cols + 1) + i, a = (edges[(i + 1) >> 1] / edges[n]) * TAU;
        this.pos[2 * p] = Math.cos(a) * rings[j] * F.r;
        this.pos[2 * p + 1] = Math.sin(a) * rings[j] * F.r;
      }
    this.put();
    this.visible = false;
  }
}

/** one half of the curtain; `side`: 1 the left one, as it is drawn, -1 the right one: the same turned over */
class Half extends Net {
  /** where its edge is half way down */
  inner = 0;
  constructor(private readonly side: 1 | -1) {
    // the theatre's own velvet; its last column is the braid
    super(net(C.nx, C.ny, (i, j) => [i === C.nx ? 1 - bigLook.few : (i / (C.nx - 1)) * (1 - C.braid), lerp(bigLook.few, 1 - bigLook.few, j / C.ny)]), part("rl_velvet"));
  }
  /** `shut`: how far it has come in, 0..1; `torn`: how far it has been torn away; `t`: s since then; `tall`: its height; `wide`: half of the screen; `flap`: how far a blast throws it out now, units */
  lay(shut: number, torn: number, t: number, tall: number, wide: number, flap: number): void {
    const { side, pos } = this, { nx, ny } = C, far = wide + C.over, sway = torn > 0 ? Math.exp(-t * C.damp) : 1 - shut;
    for (let j = 0; j <= ny; j++) {
      // it is pulled by a rope at the height `pull`: the rest of it comes later
      const v = j / ny, late = Math.abs(v - C.pull) * C.late, u = inCubic(clamp01((torn - late) / (1 - C.late))), lean = C.lean * u * smooth(0, C.leanAt, v) * (1 - smooth(C.leanAt, 1, v)), inner = lerp(lerp(-far, 0, outBack(shut, C.away)), -wide + C.left, u) + lean;
      const wave = C.wave * (0.3 + sway * 3) * Math.sin(v * C.waveY - t * C.hz), bulge = C.bulge * bell(u) * bell(v) + flap * u * Math.sin((v + 0.15) * 2.6), w = lerp(C.w, C.w * C.narrow, u); // not-look: shut it still breathes a little
      if (2 * j === ny) this.inner = inner - bulge;
      for (let i = 0; i <= nx; i++) {
        // the braid keeps its width, the folds are pressed together
        const p = j * (nx + 1) + i, x = i === nx ? w : (i / (nx - 1)) * (w - C.braidW), q = x / w;
        pos[2 * p] = side * (inner - w + x + wave * (1 - q / 2) * (torn > 0 ? 1 : shut * (1 - q)) - bulge * q + (shut >= 1 && !torn ? 1 : 0)); // not-look: the two halves lie one unit over each other
        pos[2 * p + 1] = (v - 0.5) * tall;
      }
    }
    this.put();
  }
}

/** The curtain of the shows: it shuts, is torn, hangs at the sides. */
export class Curtain {
  readonly body = new Container({ label: "bigCurtain" });
  /** the light of what is behind it, through the gap */
  readonly slit = middle(whiteLight());
  private readonly halves = [new Half(1), new Half(-1)] as const;
  /** the light of the blast on the cloth beside each torn edge */
  private readonly lit = [middle(whiteLight()), middle(whiteLight())] as const;
  private tall = 1;
  private wide = 1;
  /** s since a rocket burst over it: what hangs torn at the sides flaps */
  private flapped = Infinity;
  constructor() {
    this.body.addChild(...this.halves, ...this.lit);
    for (const l of this.lit) l.tint = C.lit.tint;
    this.slit.blendMode = "add";
    this.slit.tint = C.slit.tint;
    this.hide();
  }
  place(tall: number, wide: number): void {
    this.tall = tall;
    this.wide = wide;
  }
  hide(): void {
    this.body.visible = this.slit.visible = false;
    this.flapped = Infinity;
  }
  flap(): void {
    this.flapped = 0;
  }
  /** `dt`: s; `t`: s since it began to shut; `at`: when it is shut, when it is torn, how long that takes; `away`: how far it has gone aside for good */
  step(dt: number, t: number, shutS: number, tear: number, torn: number, away: number): void {
    const shut = clamp01(t / shutS), u = clamp01((t - tear) / torn), { slit } = this;
    this.body.visible = away < 1;
    if (!this.body.visible) return;
    this.flapped += dt;
    const flap = this.flapped < C.flap.s ? C.flap.y * Math.sin(this.flapped * C.flap.w) * Math.exp(-this.flapped * C.flap.damp) : 0;
    this.body.tint = u > 0 ? C.tint : C.shut;
    for (let i = 0; i < 2; i++) {
      const h = this.halves[i], l = this.lit[i], d = i ? -1 : 1;
      h.lay(inQuad(shut), u, Math.max(0, t - tear), this.tall, this.wide * (1 + away / 2), flap);
      l.visible = u > 0;
      if (!l.visible) continue;
      l.alpha = C.lit.a * u * (1 - away);
      l.x = d * (h.inner - C.lit.x);
      l.setSize(C.lit.w, this.tall * 1.3); // not-look: its round ends lie over the screen's edges
    }
    // it swells through the gap just before
    const s = clamp01((t - shutS) / (tear - shutS));
    slit.visible = s > 0 && u < 1;
    if (!slit.visible) return;
    slit.alpha = C.slit.a * outCubic(s) * (1 - u);
    slit.width = C.slit.w * (0.2 + s + 3 * u); // not-look: a thread at first, wide as it is torn
    slit.height = this.tall;
  }
}
