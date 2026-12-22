// The cinema film of «Барабаны»: the wide one that runs down over the field like a drum, the one that lies across it behind the window, and
// the coil it winds itself into. Each is a mesh or a row of sprites made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { lerp, mod, TAU } from "../../fx/curves";
import { bake, middle, part, spr } from "./parts";

const F = reelsLook.film, T = F.show.tape, K = F.sell.coil, L = F.track, W = reelsLook.stage.w;

/** where a point `v` units along the film from the middle is seen on a drum of the radius `r`, rad */
const turn = (v: number, r: number): number => Math.max(-T.bend, Math.min(T.bend, v / r));

/** the drum turns away from the light above and below */
export function drumShade(): Texture {
  const S = T.shade, h = 256; // not-look: a gradient, stretched over the drum
  return bake("rl:drumShade", 16, h, (c) => { // not-look: as above
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [o, a] of [[0, S.a], [S.mid, 0], [1 - S.mid, 0], [1, S.a]]) g.addColorStop(o, `rgba(${S.color},${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, 16, h); // not-look: as above
  }, 1); // not-look: drawn at one pixel to a unit
}

/** a piece of the film bent over the drum: rows of corners from its top to its foot */
class Pane extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(texture: Texture, private readonly w: number, private readonly h: number, sx = 1, sy = 1) {
    const n = T.rows, uvs = new Float32Array((n + 1) * 4), idx = new Uint32Array(n * 6); // not-look: two corners a row, two triangles between rows
    for (let i = 0; i <= n; i++) uvs.set([0.5 - sx / 2, 0.5 + (i / n - 0.5) * sy, 0.5 + sx / 2, 0.5 + (i / n - 0.5) * sy], i * 4);
    for (let i = 0; i < n; i++) idx.set([i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2], i * 6); // not-look: as above
    const geometry = new MeshGeometry({ positions: new Float32Array((n + 1) * 4), uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture, label: "pane" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** its middle `y` units along the film from the middle of the drum */
  lay(y: number, r: number): void {
    const p = this.pos, n = T.rows;
    for (let i = 0; i <= n; i++) {
      const a = turn(y + (i / n - 0.5) * this.h, r), at = r * Math.sin(a), x = (this.w / 2) * (1 - T.narrow * (1 - Math.cos(a))), o = i * 4;
      p[o] = -x;
      p[o + 1] = at;
      p[o + 2] = x;
      p[o + 3] = at;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** The wide film: a few frames that go round and round, each a picture under the film. */
export class Drum extends Container {
  private readonly pics: Pane[] = [];
  private readonly films: Pane[] = [];
  private readonly shots: Texture[];
  private readonly sharp = part("rl_vs_tape");
  private readonly shade = middle(drumShade());
  private readonly smear = part("rl_vs_tape_b");
  constructor() {
    super({ label: "drum" });
    this.shots = Array.from({ length: F.cut.n }, (_, i) => part(`rl_frag${i}` as ArtName));
    const o = this.shots[0].orig, side = T.pitch * T.picture, r = Math.max(side / o.width, T.pitch / o.height);
    for (let i = 0; i < T.slots; i++) {
      this.pics.push(new Pane(this.shots[0], T.w * T.picture * (F.card.peek / F.card.w), T.pitch, side / (o.width * r), T.pitch / (o.height * r)));
      this.films.push(new Pane(this.sharp, T.w, T.pitch));
    }
    this.addChild(...this.pics, ...this.films, this.shade);
  }
  /** the film's frame `s` stands in the middle; `v`: frames a second; `r`: the drum's radius; `tear`: how far its two ends have gone from the frame it stopped on */
  lay(s: number, v: number, r: number, tear: number): void {
    this.shade.setSize(W, 2 * r * Math.sin(T.bend));
    this.shade.alpha = tear > 0 ? 0 : 1;
    const base = Math.floor(s) - 1, fast = Math.abs(v) > T.smearV;
    for (let i = 0; i < T.slots; i++) {
      const n = base + i, y = (s - n) * T.pitch - Math.sign(n - T.stop) * tear, pic = this.pics[i], film = this.films[i];
      const seen = n >= 0 && Math.abs(y) < r * T.bend + T.pitch / 2 && !(tear > 0 && n === T.stop);
      pic.visible = film.visible = seen;
      if (!seen) continue;
      const shot = this.shots[mod(n, this.shots.length)], tape = fast ? this.smear : this.sharp;
      if (pic.texture !== shot) pic.texture = shot;
      if (film.texture !== tape) film.texture = tape;
      pic.alpha = fast ? T.smearA : 1;
      pic.lay(y, r);
      film.lay(y, r);
    }
  }
}

/** The film across the field: `at` units it has run to the right. */
export class Track extends Container {
  private readonly tiles: Sprite[];
  constructor() {
    super({ label: "track" });
    this.tiles = Array.from({ length: L.n }, () => {
      const s = spr("rl_vs_film");
      s.tint = L.tint;
      return s;
    });
    this.addChild(...this.tiles);
  }
  run(at: number): void {
    for (let i = 0; i < L.n; i++) this.tiles[i].x = mod(i * L.tile + at, L.n * L.tile) - (L.n * L.tile - W) / 2 + L.tile / 2 - W / 2;
  }
}

/** The film wound into a spiral round its middle. */
export class Coil extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor() {
    const n = K.tiles, uvs = new Float32Array(n * 8), idx = new Uint32Array(n * 6); // not-look: four corners, two triangles a tile
    for (let i = 0; i < n; i++) {
      const v = i * 4, l = (i % K.cut) / K.cut, r = l + 1 / K.cut;
      uvs.set([l, 0, r, 0, r, 1, l, 1], v * 2);
      idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6); // not-look: as above
    }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 8), uvs, indices: idx }); // not-look: as above
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_vs_film"), label: "coil" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** from `rIn` to `rOut` units off the middle, turned by `a0`, the film `k` as wide as it is */
  lay(rIn: number, rOut: number, a0: number, k: number): void {
    const p = this.pos, n = K.tiles;
    let ax = 0, ay = 0, bx = 0, by = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = a0 + u * K.turns * TAU, r = lerp(rIn, rOut, u), w = (K.w / 2) * k * lerp(K.thin, 1, Math.abs(Math.cos(a * K.wave / 2)));
      const c = Math.cos(a), s = Math.sin(a), ox = c * (r + w), oy = s * (r + w), ix = c * (r - w), iy = s * (r - w);
      if (i) {
        const o = (i - 1) * 8; // not-look: the tile's four corners
        p[o] = ax; p[o + 1] = ay; p[o + 2] = ox; p[o + 3] = oy;
        p[o + 4] = ix; p[o + 4 + 1] = iy; p[o + 4 + 2] = bx; p[o + 4 + 3] = by;
      }
      ax = ox; ay = oy; bx = ix; by = iy;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
