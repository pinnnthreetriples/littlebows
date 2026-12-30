// The five columns the drums turn behind (the outer two only half on a phone): a shaft of links as long as the rows ask for, an amethyst in its setting
// at every joint of the rows, a capital under the arch, a base on the console. They stand while the drums go round. All the links are one mesh, drawn
// in one batch with the pictures round it; its corners are written once a layout.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { fieldLook } from "../../design/parts/reelsField";
import { reelsLook } from "../../design/parts/reels";
import { mixTint } from "../../fx/curves";
import type { Glint } from "./glint";
import { bake, down, middle, part, spr, swapArt } from "./parts";

const C = fieldLook.column, X = reelsLook.edges, CORNERS = 8, SIDES = [0, 1, 2, 0, 2, 3]; // not-look: numbers of one quad's four corners; its two triangles

/** the shafts of all the columns, link by link; `wide`: how much wider than painted */
export class Links extends Mesh<MeshGeometry> {
  private n = 0;
  constructor(private readonly wide = 1) {
    const most = C.most, idx = new Uint32Array(most * SIDES.length), uv = new Float32Array(most * CORNERS);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(i / SIDES.length) * 4 + SIDES[i % SIDES.length];
    // half a pixel of the picture is left off its two ends: past them lies the clear air of the page, and the joints of the links would show
    const e = C.inset;
    for (let i = 0; i < most; i++) uv.set([0, e, 1, e, 1, 1 - e, 0, 1 - e], i * CORNERS);
    const geometry = new MeshGeometry({ positions: new Float32Array(most * CORNERS), uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_col"), label: "links" });
  }
  begin(): void {
    this.n = 0;
  }
  put(x: number, y: number, h: number): void {
    if (this.n >= C.most) return;
    const p = this.geometry.positions, w = (this.texture.width * this.wide) / 2, o = this.n++ * CORNERS;
    p[o] = p[o + 3 * 2] = x - w;
    p[o + 2] = p[o + 4] = x + w;
    p[o + 1] = p[o + 3] = y;
    p[o + 4 + 1] = p[o + 4 + 3] = y + h;
  }
  end(): void {
    this.geometry.positions.fill(0, this.n * CORNERS);
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

export class Columns {
  readonly body = new Container({ label: "columns" });
  private readonly links = new Links();
  private readonly dusk: Sprite[];
  private readonly joints: Sprite[][];
  private readonly caps: Sprite[];
  private readonly feet: Sprite[];
  /** where the links stand: x, their upper edge, how high; for the light that runs over them */
  private readonly runs: { x: number; y: number; h: number; n: number }[] = [];
  private top = 0;
  private tall = 1;
  constructor() {
    // under the arch's lamps they shine, at the console they are in its shade
    const fall = bake("rl:columnDusk", 4, C.dusk.h, (c) => {
      c.fillStyle = down(c, 0, C.dusk.h, C.dusk.stops);
      c.fillRect(0, 0, 4, C.dusk.h); // not-look: a strip to be stretched
    }, 1); // not-look: units left off the picture's clear edge
    this.dusk = X.map((x) => {
      const s = middle(fall, x);
      s.anchor.set(0.5, 0);
      return s;
    });
    this.joints = X.map((x) => Array.from({ length: C.joints }, () => spr("rl_col_joint", x)));
    this.caps = X.map((x) => spr("rl_col_cap", x));
    this.feet = X.map((x) => spr("rl_col_base", x));
    this.body.addChild(this.links, ...this.dusk, ...this.joints.flat(), ...this.caps, ...this.feet);
    this.body.eventMode = "none";
  }
  /** `seams`: the heights of the rows' inner joints, from the top; `top`: the arch's foot, `desk`: the console's box */
  place(seams: readonly number[], top: number, desk: number): void {
    const { links } = this, long = part("rl_col").height, cap = part("rl_col_cap").height / 2, foot = part("rl_col_base").height / 2;
    this.top = top;
    this.tall = desk - top;
    this.runs.length = 0;
    this.up.fill(0);
    links.begin();
    X.forEach((x, i) => {
      const from = top + C.cap[i] + cap, to = desk + C.foot[i] - foot, ends = [from, ...seams, to];
      this.caps[i].y = from - cap;
      this.feet[i].y = to + foot;
      this.feet[i].tint = this.shade(to);
      this.dusk[i].y = from;
      this.dusk[i].setSize(C.dusk.w, to - from);
      seams.forEach((y, k) => {
        this.joints[i][k].y = y;
        this.joints[i][k].tint = this.shade(y);
      });
      for (let k = 0; k + 1 < ends.length; k++) {
        const len = ends[k + 1] - ends[k], n = Math.max(1, Math.round(len / long)), h = len / n;
        for (let j = 0; j < n; j++) links.put(x, ends[k] + j * h, h);
        this.runs.push({ x, y: ends[k], h, n });
      }
    });
    links.end();
  }
  /** the outer two have a capital and a base only where they are the last thing before the screen's edge */
  set ends(on: boolean) {
    for (const s of [this.caps[0], this.caps[X.length - 1], this.feet[0], this.feet[X.length - 1]]) s.visible = on;
  }
  /** how far each is over its place now */
  private readonly up = new Float32Array(X.length);
  /** the way in: the column `i` so far from its place (units down) */
  lift(i: number, y: number): void {
    const d = y - this.up[i], p = this.links.geometry.positions, joints = this.joints[i];
    if (!d) return;
    this.up[i] = y;
    this.caps[i].y += d;
    this.feet[i].y += d;
    this.dusk[i].y += d;
    for (let k = 0; k < joints.length; k++) joints[k].y += d;
    // its links: the corners of its runs, in the order they were laid
    for (let r = 0, o = 0; r < this.runs.length; r++) {
      const n = this.runs[r].n * CORNERS;
      if (this.runs[r].x === X[i]) for (let k = 1; k < n; k += 2) p[o + k] += d; // not-look: every second number is a height
      o += n;
    }
    this.links.geometry.getBuffer("aPosition").update();
  }
  /** how much light a height has: a tint */
  private shade(y: number): number {
    return mixTint(0xffffff, C.dusk.tint, Math.min(1, (y - this.top) / this.tall)); // not-look: no tint
  }
  /** the light runs down them, `at` s from now, the one in the middle first */
  sweep(g: Glint, at: number): void {
    const S = C.sweep, links = part(this.demo ? "rl_col_d" : "rl_col"), joint = part(this.demo ? "rl_col_joint_d" : "rl_col_joint"), cap = part(this.demo ? "rl_col_cap_d" : "rl_col_cap"), late = (x: number, y: number): number => at + S.fall * ((y - this.top) / this.tall) + S.lag * Math.abs(x / X[X.length - 1] - 0.5) * 2;
    for (const r of this.runs) for (let j = 0; j < r.n; j++) g.add(links, r.x, r.y + (j + 0.5) * r.h, 1, r.h / links.height, late(r.x, r.y + j * r.h), S.s, S.a);
    for (const c of this.joints) for (const s of c) g.add(joint, s.x, s.y, 1, 1, late(s.x, s.y), S.s, S.a);
    for (const s of this.caps) g.add(cap, s.x, s.y, 1, 1, late(s.x, s.y), S.s, S.a);
  }
  /** a stone at a joint, any of them */
  stone(out: { x: number; y: number }): void {
    const c = this.joints[1 + Math.floor(Math.random() * (X.length - 2))], s = c[Math.floor(Math.random() * c.length)]; // not-look: one of the inner ones
    out.x = s.x;
    out.y = s.y;
  }
  private demo = false;
  /** Switches the column shafts, joints, capitals and bases between warm gold and brushed demo silver. */
  setDemo(on: boolean): void {
    if (this.demo === on) return;
    this.demo = on;
    swapArt(this.links, "rl_col", on);
    for (let i = 0; i < this.caps.length; i++) {
      swapArt(this.caps[i], "rl_col_cap", on);
      swapArt(this.feet[i], "rl_col_base", on);
      for (let k = 0; k < this.joints[i].length; k++) swapArt(this.joints[i][k], "rl_col_joint", on);
    }
  }
  set tint(t: number) {
    this.body.tint = t;
  }
}
