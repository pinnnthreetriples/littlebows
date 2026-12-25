// The painted frame of a winning place with its velvet, the light that stands round it and the comets that run round it: as one goes by a ruby, the ruby
// flashes. All of it turns over with the symbol like one card. And the ring of a blow.
import { Mesh, MeshGeometry, NineSliceSprite, type Sprite, type Texture } from "pixi.js";
import { Fold } from "../../../core/fold";
import { reelsLook } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { clamp01, lerp, outBack } from "../../../fx/curves";
import { bake, blink, middle, part } from "../parts";
import { light } from "./lights";

const F = winLook.frame, C = F.comet, G = F.ruby, L = winLook.halo.glow, W = reelsLook.size.rl_w_frame![0], K = C.points, CORNERS = 4, SIX = 6; // not-look: two triangles

/** a soft ring of light that runs out of a blow: bright at its edge, a glow within */
export function shock(): Texture {
  const S = winLook.shock, r = S.r;
  return bake("rl:shock", 2 * r, 2 * r, (c) => {
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, color] of S.stops) g.addColorStop(o, color);
    c.fillStyle = g;
    c.fillRect(0, 0, 2 * r, 2 * r);
  });
}

function panel(): Texture {
  const { w, h, r, stops, edge: [x, top, foot] } = F.panel;
  return bake("rl:winPanel", w, h, (c) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h / 2);
    for (const [o, color] of stops) g.addColorStop(o, color);
    c.beginPath();
    c.roundRect(x, top, w - 2 * x, h - top - foot, r);
    c.fillStyle = g;
    c.fill();
  });
}

/** Comets on the way round a rectangle: ribbons whose corners are bent with it. One mesh; a frame moves its vertices. */
class Comets extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor() {
    const pos = new Float32Array(C.n * K * CORNERS), uv = new Float32Array(pos.length), idx = new Uint32Array(C.n * (K - 1) * SIX);
    for (let n = 0, k = 0, m = 0; n < C.n; n++)
      for (let i = 0; i < K; i++) {
        const o = 2 * (n * K + i);
        for (let e = 0; e < 2; e++) {
          uv[m++] = i / (K - 1);
          uv[m++] = e;
        }
        if (i < K - 1) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = o + v;
      }
    const geometry = new MeshGeometry({ positions: pos, uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: light("comet"), label: "comets" });
    this.tint = C.tint;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** the way round `w` × `h` from the upper left corner; `head`: where the first one is, a share of it; how many are seen */
  run(head: number, w: number, h: number, seen: number, wide: number): void {
    const { pos } = this, all = 2 * (w + h);
    for (let n = 0, k = 0; n < C.n; n++)
      for (let i = 0; i < K; i++) {
        const d = ((((head + n / C.n - C.tail * (1 - i / (K - 1))) % 1) + 1) % 1) * all, half = n < seen ? wide / 2 : 0;
        let x = 0, y = 0, nx = 0, ny = 0;
        if (d < w) (x = d), (ny = -1);
        else if (d < w + h) (x = w), (y = d - w), (nx = 1);
        else if (d < 2 * w + h) (x = 2 * w + h - d), (y = h), (ny = 1);
        else (y = all - d), (nx = -1);
        // near a corner the ribbon leans over to the next side
        const e = Math.min(1, Math.min(Math.abs(d % (w + h)), Math.abs((d % (w + h)) - w), Math.abs((d % (w + h)) - w - h)) / wide);
        if (e < 1) {
          const cx = x < w / 2 ? -1 : 1, cy = y < h / 2 ? -1 : 1, q = (1 - e) / 2;
          nx = lerp(nx, cx, q);
          ny = lerp(ny, cy, q);
        }
        x -= w / 2;
        y -= h / 2;
        pos[k++] = x + nx * half;
        pos[k++] = y + ny * half;
        pos[k++] = x - nx * half;
        pos[k++] = y - ny * half;
      }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

export class Ring {
  /** its four corners and its crests keep their shape, only the straight sides are drawn out */
  readonly face = new NineSliceSprite({ texture: part("rl_w_frame"), leftWidth: F.corner[0], rightWidth: F.corner[0], topHeight: F.corner[1], bottomHeight: F.corner[1], anchor: 0.5 });
  readonly back = middle(panel());
  /** the light it throws on the field, under everything */
  readonly halo = middle(light("card"));
  /** the lights on its gold: over the frame, under the symbols */
  readonly lights = new Fold({ label: "ringLights" });
  private readonly comets = new Comets();
  /** a flash on each ruby, a star on the two that flash now */
  private readonly rubies: Sprite[] = [];
  private readonly stars: Sprite[] = [];
  private k = 1;
  private w = 1;
  private h = 1;
  /** the scale its velvet and its light stand at */
  private bx = 1;
  private by = 1;
  private hx = 1;
  private hy = 1;
  /** how much of its light it has */
  private dim = 1;
  /** where the comets are, a share of the way round */
  private head = 0;
  constructor() {
    this.lights.addChild(this.comets);
    for (let i = 0; i < CORNERS; i++) {
      const s = blink(light("soft"));
      s.tint = G.tint;
      this.rubies.push(s);
      this.lights.addChild(s);
    }
    for (let i = 0; i < C.n; i++) {
      const s = blink("rl_twinkle");
      this.stars.push(s);
      this.lights.addChild(s);
    }
    this.hide();
  }
  hide(): void {
    this.face.visible = this.back.visible = this.lights.visible = this.halo.visible = false;
  }
  /** round a place `w` × `h`; `hue`: the light of what stands in it, `velvet`: the colour of its ground, `gold`: the tone of its frame; `order`: no two run alike; `gilt`: it is lit by gold */
  place(x: number, y: number, w: number, h: number, hue: number, velvet: number, gold: number, order: number, gilt: boolean): void {
    const B = gilt ? L.gilt : L;
    for (const c of [this.face, this.back, this.lights, this.halo]) c.position.set(x, y);
    this.w = w * F.w;
    this.h = h * F.h;
    this.k = this.w / W;
    if (this.face.height !== this.h / this.k) this.face.height = this.h / this.k;
    this.back.setSize(this.w, this.h);
    this.back.tint = velvet;
    this.face.tint = gold;
    this.bx = this.back.scale.x;
    this.by = this.back.scale.y;
    this.halo.setSize(w * B.w, h * B.h);
    this.halo.tint = gilt ? L.gilt.tint : hue;
    this.dim = gilt ? L.gilt.a : 1;
    this.hx = this.halo.scale.x;
    this.hy = this.halo.scale.y;
    this.head = order / 8; // not-look: an eighth of the way apart
    for (let i = 0; i < CORNERS; i++) this.rubies[i].position.set((i % 3 ? 1 : -1) * (this.w / 2 - G.inset), (i < 2 ? -1 : 1) * (this.h / 2 - G.inset)); // not-look: clockwise from the upper left
  }
  /** `t` s since the strike, `a`: how much of it is seen, `few`: one light instead of two, `turn`: how wide the card is seen (edge on: 0), `lean`: how it leans, `k`: how big it stands, `all`: 1 at the blow of all */
  show(t: number, a: number, few: boolean, turn: number, lean: number, k: number, all: number): void {
    const u = clamp01(t / F.s), big = (F.from + (1 - F.from) * outBack(u, F.over)) * k, seen = t > 0 && a > 0 && big > 0.01; // not-look: under this it is nothing
    this.face.visible = this.back.visible = this.lights.visible = this.halo.visible = seen;
    if (!seen) return;
    const x = big * turn;
    this.face.scale.set(this.k * x, this.k * big);
    this.back.scale.set(this.bx * x, this.by * big);
    this.lights.scale.set(x, big);
    this.face.skew.y = this.back.skew.y = this.lights.skew.y = lean;
    this.face.alpha = a;
    this.back.alpha = a * F.panel.a;
    const hit = Math.max(1 - clamp01(t / L.hitS), all);
    this.halo.scale.set(this.hx * big * lerp(1, turn, 0.5), this.hy * big); // not-look: the light stays while the card turns, and goes out as it turns back
    this.halo.alpha = a * this.dim * (few ? L.crowd : 1) * lerp(L.a * Math.min(1, turn) * (1 + L.breath * Math.sin(t * L.hz)), L.hit, hit * hit);
    this.run(t, a, few, hit);
  }
  /** the comets on their way: quicker and wider for a moment after a blow */
  private run(t: number, a: number, few: boolean, hit: number): void {
    const w = this.w - 2 * F.inset, h = this.h - 2 * F.inset, all = 2 * (w + h), at = (((this.head + t * C.turns) % 1) + 1) % 1, seen = few ? 1 : C.n;
    this.lights.alpha = a * C.a;
    this.comets.run(at, w, h, seen, C.w * lerp(1, C.hit, hit));
    let lit = 0;
    for (let i = 0; i < CORNERS; i++) {
      const corner = i < 1 ? 0 : i < 2 ? w : i < 3 ? w + h : w + all / 2;
      let near = 0;
      for (let n = 0; n < seen; n++) {
        const d = Math.abs(((at + n / C.n) % 1) * all - corner);
        near = Math.max(near, 1 - Math.min(d, all - d) / G.far);
      }
      const s = this.rubies[i], q = Math.max(near, hit * hit);
      s.visible = q > 0;
      if (q <= 0) continue;
      s.setSize(G.size * (0.7 + 0.5 * q)); // not-look: it swells a little
      s.alpha = G.a * q;
      if (near <= 0 || lit >= C.n) continue;
      const star = this.stars[lit++];
      star.visible = true;
      star.position.copyFrom(s.position);
      star.scale.set(G.star * near * near);
      star.rotation = t;
      star.alpha = near;
    }
    for (; lit < C.n; lit++) this.stars[lit].visible = false;
  }
}
