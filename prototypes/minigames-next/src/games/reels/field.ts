// What the symbols stand on: four drums of cloth with gold hoops, a medallion and a ruby crest a cell, between the columns (columns.ts). All of it is pictures of the
// reels' own page under one blend, so the whole field is one draw call with the symbols; the cloth, the bars and the crests go round with the
// strip, the light on them stays.
import { Container, type Sprite } from "pixi.js";
import { fieldLook } from "../../design/parts/reelsField";
import { reelsLook } from "../../design/parts/reels";
import { clamp01, lerp } from "../../fx/curves";
import { Columns } from "./columns";
import { bake, down, middle, spr } from "./parts";
import { theme } from "./theme";

const R = reelsLook, F = fieldLook, ROWS = 4, SEAMS = ROWS + 2;
/** the drum seen from the front: its radius in cells, so that four rows fill the window as they would lying flat */
const TURN = R.reel.drum.turn, EDGE = R.reel.drum.edge, RADIUS = ROWS / 2 / Math.sin((ROWS / 2) * TURN), FRONT = Math.cos(TURN / 2);
/** `v`: cells from the middle of the window along the strip; how far from the middle it is seen, cells */
export const seen = (v: number): number => RADIUS * Math.sin(Math.max(-EDGE, Math.min(EDGE, v * TURN)));
/** how much of its height what stands there keeps: the farther from the middle, the more the drum turns it away */
export const turned = (v: number): number => Math.cos(Math.min(EDGE, Math.abs(v) * TURN)) / FRONT;

/** a change that starts and ends softly */
const ease = (u: number): number => u * u * (3 - 2 * u); // not-look: smoothstep

/** one tint over another */
const times = (a: number, b: number): number => {
  const c = (n: number): number => Math.round((((a >> n) & 255) * ((b >> n) & 255)) / 255) << n;
  return c(16) | c(8) | c(0); // not-look: red, green, blue
};

/** One drum's cloth: a square a cell from the bottom up, one more than the cells, a bar and a crest on every seam. */
export class Drum {
  private readonly cloth: Sprite[] = [];
  /** the cloth of the play over the one of the rest; how much of it is seen, 0..1 */
  private readonly play: Sprite[] = [];
  private mood = 0;
  private readonly rows: Sprite[] = [];
  private readonly crests: Sprite[] = [];
  private wide = 1;
  /** it is on its way down into its place: it ends with its last bar, the cell under that (behind the console as it stands) is not there yet */
  falls = false;
  private readonly end: Sprite;
  /** `paper`: the cloth run together, under it: seen only while the cloth is thin */
  constructor(i: number, cloths: Container, bars: Container, crests: Container, private readonly paper: Sprite) {
    const x = R.edges[i], w = R.edges[i + 1] - x, C = F.crest;
    for (let k = 0; k < SEAMS; k++) {
      const c = spr(theme.cloth, x), r = spr(theme.row, x), j = spr("rl_crest", x + w / 2);
      c.anchor.set(0);
      c.width = r.width = w;
      r.anchor.set(0, F.row.mid);
      j.anchor.set(0.5, C.foot);
      this.wide = r.scale.y;
      cloths.addChild(c);
      if (theme.play) {
        const p = spr(theme.play, x);
        p.anchor.set(0);
        p.width = w;
        p.visible = false;
        cloths.addChild(p);
        this.play.push(p);
      }
      bars.addChild(r);
      crests.addChild(j);
      this.cloth.push(c);
      this.rows.push(r);
      this.crests.push(j);
    }
    this.end = middle(bake("rl:drumEnd", 8, F.end.h, (c) => { // not-look: a strip to be stretched
      c.fillStyle = down(c, 0, F.end.h, F.end.stops);
      c.fillRect(0, 0, 8, F.end.h); // not-look: as above
    }, 1), x); // not-look: a unit left off the picture's clear edge
    this.end.anchor.set(0);
    this.end.setSize(w, F.end.h);
    this.end.visible = false;
    cloths.addChildAt(this.end, 0);
    this.tint = 0xffffff; // not-look: no tint
  }
  /** `f`: how far the strip has gone into its cell; `smear`: 0 at rest, 1 when nothing on it can be made out */
  draw(f: number, top: number, cell: number, smear: number): void {
    this.paper.visible = smear > 0;
    // the change is hidden in the run: a drum at speed is the play's already
    if (smear > F.change.at) this.mood = 1;
    const mood = ease(this.mood);
    const C = F.crest, S = F.smear, shown = smear < S.gone, size = Math.max(C.least, Math.min(1, cell / C.cell)) * C.k;
    for (let i = 0; i < SEAMS; i++) {
      const v = ROWS / 2 - i + f, y = seen(v), at = top + (ROWS / 2 + y) * cell, c = turned(v), long = c * lerp(1, S.k, smear), s = this.cloth[i], r = this.rows[i], j = this.crests[i];
      s.y = at;
      s.height = Math.max(1, (seen(v + 1) - y) * cell + 1); // not-look: a unit over the next one, no crack between them
      s.alpha = lerp(1, S.cloth, smear);
      s.visible = r.visible = j.visible = shown;
      const p = this.play[i];
      if (p) {
        p.y = s.y;
        p.height = s.height;
        p.alpha = s.alpha * mood;
        p.visible = shown && mood > 0;
      }
      r.y = at + F.row.down * c;
      r.scale.y = this.wide * long;
      // under the arch there is none: its ends would look out beside the counter
      r.alpha = lerp(clamp01((ROWS / 2 + v) / F.row.in), S.row, smear);
      j.y = r.y + C.up * c;
      j.scale.set(size, size * long);
      // at rest the crests stand back, and those the arch and the console would cut are not there
      j.alpha = lerp(C.a * clamp01((ROWS / 2 - Math.abs(v)) / C.in), S.crest, smear);
    }
    if (this.end.visible !== this.falls) this.end.visible = this.falls;
    if (!this.falls) return;
    this.cloth[0].alpha = 0;
    this.crests[0].alpha = C.a;
    this.end.y = this.rows[0].y;
  }
  /** it stands: the cloth of the play melts into the one of the rest, `by` of it now */
  melt(by: number): void {
    if (this.mood <= 0) return;
    this.mood = Math.max(0, this.mood - by);
    const mood = ease(this.mood);
    for (const p of this.play) {
      p.alpha = mood;
      p.visible = mood > 0;
    }
  }
  /** the height its ruby stands at, on the seam `i` from the bottom */
  ruby(i: number): number {
    const j = this.crests[i];
    return j.y - j.texture.height * j.scale.y * F.crest.ruby;
  }
  set tint(t: number) {
    const bar = times(t, theme.bar), crest = times(t, theme.crest);
    for (let i = 0; i < SEAMS; i++) {
      this.cloth[i].tint = t;
      if (this.play[i]) this.play[i].tint = t;
      this.rows[i].tint = bar;
      this.crests[i].tint = crest;
    }
  }
}

/** `a`: from which share of its height on */
const fall = (key: string, stops: typeof theme.round, a = 0): Sprite => {
  const h = F.roundH, s = middle(bake(key, 4, h * (1 - a), (c) => {
    c.translate(0, -h * a);
    c.fillStyle = down(c, 0, h, stops);
    c.fillRect(0, 0, 4, h);
  }, 1)); // not-look: units left off the picture's clear edge
  s.anchor.set(0);
  return s;
};
/** where the shadow of the console begins: at the last stop with nothing in it */
const clear = (stops: typeof theme.round): number => Math.max(...stops.filter(([, c]) => c.endsWith(",0)")).map(([o]) => o));

/** The four drums, the columns between them, the light on them and the shadow of the theatre that lies over the symbols too. */
export class Field {
  readonly drums: Drum[];
  readonly columns = new Columns();
  private readonly papers: Sprite[];
  /** the light on each drum: it stays while the drum turns */
  private readonly lights: Sprite[];
  /** over the symbols: what the arch and the console throw (nothing is drawn between them) */
  readonly shade = new Container({ label: "shade" });
  private readonly gap = clear(theme.shade);
  private readonly under = fall("rl:shadeLow", theme.shade, this.gap);
  private readonly arch = spr("rl_top_sh");
  /** the joints of the rows, from the top */
  private readonly seams: number[] = [];
  constructor(under: Container, cloths: Container, bars: Container, crests: Container) {
    this.papers = R.cols.map((_, i) => {
      const s = spr(theme.paper, R.edges[i]);
      s.anchor.set(0);
      s.width = R.edges[i + 1] - R.edges[i];
      return s;
    });
    this.drums = R.cols.map((_, i) => new Drum(i, cloths, bars, crests, this.papers[i]));
    this.lights = R.cols.map((_, i) => {
      const s = theme.light ? spr(theme.light) : fall("rl:round", theme.round);
      s.anchor.set(0);
      s.x = R.edges[i];
      return s;
    });
    this.arch.anchor.set(0);
    this.shade.addChild(this.arch, this.under);
    under.addChild(...this.papers, cloths, ...this.lights, bars, crests, this.columns.body);
  }
  /** the drums are seen from `top` down to `low`, a cell of them so high; the shade ends at the console's edge */
  place(top: number, low: number, desk: number, cell: number): void {
    for (let i = 0; i < this.papers.length; i++) {
      const s = this.papers[i];
      s.y = top - R.paper.above;
      s.height = low - s.y;
    }
    const y = top - F.shadeUp, tall = desk + F.shadeDown - y;
    for (let i = 0; i < this.lights.length; i++) {
      this.lights[i].y = y;
      this.lights[i].setSize(R.edges[i + 1] - R.edges[i], tall);
    }
    this.arch.y = top - F.archUp;
    this.under.y = y + tall * this.gap;
    this.under.setSize(R.stage.w, tall * (1 - this.gap));
    for (let i = 1; i < ROWS; i++) this.seams[i - 1] = top + (ROWS / 2 + seen(i - ROWS / 2)) * cell + F.row.down;
    this.columns.place(this.seams, top, desk);
  }
  /** s the reels have stood */
  private stood = 0;
  /** every frame. `calm`: nothing turns, no win is shown: drum after drum goes back to the cloth of the rest */
  rest(dt: number, calm: boolean): void {
    this.stood = calm ? this.stood + dt : 0;
    for (let i = 0; i < this.drums.length; i++) if (this.stood > F.change.wait + i * F.change.lag) this.drums[i].melt(dt / F.change.s);
  }
  /** they go dark round a win */
  set tint(t: number) {
    for (const s of this.papers) s.tint = t;
    // the light on their round goes out with them
    for (const s of this.lights) s.tint = t;
    for (const d of this.drums) d.tint = t;
    this.columns.tint = t;
  }
  /** the last one alone */
  set last(t: number) {
    const i = this.drums.length - 1;
    this.papers[i].tint = this.lights[i].tint = this.drums[i].tint = t;
  }
}
