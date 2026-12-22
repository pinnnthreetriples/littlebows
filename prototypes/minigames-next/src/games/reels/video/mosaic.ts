// Show 1: no window over the field. The four reels are three-sided pillars; they whirl through sapphire, ruby and pieces of the video and
// stop one after another, each with its strip of one picture as big as the field. The finger turns the pillars: led left the sapphire side
// comes round, led right the ruby one. The lamps on the gold rods between them are the clock.
import { Container, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, grey, inCubic, lerp, mod, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { burst, middle, part, spr, whiteLight } from "../parts";
import type { Cell, Reel } from "../reel";
import type { Kit } from "./kit";
import { drive, soft } from "./motion";
import { Clip, Plane } from "./plane";
import { type Choice, Show } from "./show";

const M = videoLook.mosaic, E = reelsLook.edges, W = reelsLook.stage.w, N = reelsLook.film.colors, COLS = E.length - 1, ROWS = 4;
const SIDE = TAU / 3, LAST = COLS - 1;
/** the last reel hangs before the video, then falls into it */
const HANG = M.stands[LAST], FALL = HANG + M.hangS, BANG = FALL + M.fallS, END = BANG + M.hero;

/** one side of a pillar: its picture, what stands in the middle of it */
interface Side3 { base: Plane; icon: Plane; frame: Plane }
interface Pillar { x: number; w: number; sides: [Side3, Side3]; paper: Plane; silks: Plane[]; pics: Plane[]; hides: boolean[]; turn: number; glow: Sprite; stood: number }
type Kind = "paper" | "video" | "shot" | "keep" | "sell" | "dark";

export class Mosaic extends Show {
  protected readonly quick = videoLook.quick;
  private readonly ground = middle(Texture.WHITE);
  private readonly wall = new Container({ label: "wall" });
  private readonly pillars: Pillar[];
  /** each of two halves, the lower one the upper turned over */
  private readonly rods: Container[];
  private readonly lamps: Sprite[];
  private readonly beam = middle(whiteLight());
  private readonly shots: Clip;
  private high = 1;
  private rows = 1;
  constructor(kit: Kit) {
    super(kit, "mosaic", W, W);
    this.shots = new Clip(W, W);
    this.ground.tint = M.back;
    this.pillars = Array.from({ length: COLS }, (_, i) => {
      const w = E[i + 1] - E[i], x = (E[i] + E[i + 1] - W) / 2, strip = (): Plane => new Plane(part("rl_mz_keep"), w + 1, 1, { nx: 3, ny: 6 }); // not-look: cells of its grid
      const from = Math.max(-M.icon / 2, E[i] - W / 2), to = Math.min(M.icon / 2, E[i + 1] - W / 2);
      const side = (): Side3 => {
        const icon = new Plane(part("ic_video"), Math.max(1, to - from), 1, { nx: 3, ny: 1, px: 0.5 + (x - (from + to) / 2) / Math.max(1, to - from) });
        icon.visible = false;
        const frame = new Plane(part("rl_mz_frame"), w + 1, 1, { nx: 3, ny: 6 }); // not-look: cells of its grid
        frame.crop(E[i] / W, 0, E[i + 1] / W, 1);
        frame.visible = false;
        return { base: strip(), icon, frame };
      };
      const glow = middle(whiteLight(), x);
      glow.blendMode = "add";
      glow.tint = N.ice;
      return {
        x, w, sides: [side(), side()], turn: 0, glow, stood: 0, paper: new Plane(part("rl_paper"), w + 1, 1, { nx: 3, ny: 6 }), // not-look: cells of its grid
        silks: Array.from({ length: ROWS }, () => new Plane(Texture.EMPTY, w, 1, { nx: 3, ny: 1 })), pics: Array.from({ length: ROWS }, () => new Plane(part("rl_s_seven"), 1, 1, { nx: 2, ny: 1 })), hides: [],
      };
    });
    for (const p of this.pillars) this.wall.addChild(p.paper, ...p.silks, ...p.pics, p.sides[0].base, p.sides[1].base, p.sides[0].frame, p.sides[1].frame, p.sides[0].icon, p.sides[1].icon);
    this.rods = E.map((x) => {
      const c = new Container({ label: "rod" }), up = spr("rl_mz_rod"), low = spr("rl_mz_rod");
      up.anchor.y = low.anchor.y = 1; // not-look: it turns about its end
      low.scale.y = -1; // not-look: turned over
      c.addChild(up, low);
      c.x = x;
      return c;
    });
    this.lamps = Array.from({ length: E.length * M.lamps.n }, (_, i) => {
      const s = middle(whiteLight(), E[Math.floor(i / M.lamps.n)], 0, M.lamps.k);
      s.blendMode = "add";
      return s;
    });
    this.beam.blendMode = "add";
    this.beam.tint = N.ice;
    this.addChild(this.ground, this.wall, ...this.rods, ...this.pillars.map((p) => p.glow), ...this.lamps, this.beam); // the light last: one draw call
    this.eventMode = "none";
  }
  protected open(cells: readonly Cell[], reels: readonly Reel[]): void {
    const { top, floor, mid } = this.kit, h = (this.high = floor - top + 2 * reelsLook.paper.above);
    this.rows = (floor - reelsLook.field.floor + reelsLook.console.over - top) / ROWS;
    this.clip.stop();
    this.clip.fit(W, h);
    this.shots.fit(W, h);
    this.ground.position.set(W / 2, mid.y);
    this.ground.setSize(W, h);
    this.wall.position.set(W / 2, mid.y);
    for (let i = 0; i < COLS; i++) {
      const p = this.pillars[i];
      p.turn = p.stood = 0;
      p.glow.position.set(p.x + W / 2, mid.y);
      for (const s of [p.sides[0].base, p.sides[1].base, p.sides[0].frame, p.sides[1].frame, p.paper]) s.h = h;
      for (let r = 0; r < ROWS; r++) {
        const c = reels[i].row(r), pic = p.pics[r], silk = p.silks[r];
        pic.texture = c.pic.texture;
        pic.w = c.pic.texture.orig.width * Math.abs(c.pic.scale.x);
        pic.h = c.pic.texture.orig.height * Math.abs(c.pic.scale.y);
        pic.y3 = c.y - mid.y;
        p.hides[r] = cells.includes(c);
        silk.texture = reels[i].silk;
        silk.h = this.rows;
        silk.y3 = top + (r + 0.5) * this.rows - mid.y;
      }
    }
    const k = (h + M.rods.over) / (2 * part("rl_mz_rod").orig.height);
    for (const r of this.rods) r.scale.set(k * M.rods.thin, k);
    for (let i = 0; i < this.lamps.length; i++) this.lamps[i].y = mid.y + (M.lamps.first + (i % M.lamps.n) * M.lamps.step - 0.5) * (h + M.rods.over);
    this.beam.scale.set(M.beam.k, M.beam.w);
    this.ground.visible = false;
  }

  // ---- the pillars ----
  /** what is painted on the side `n` of the reel `i` */
  private kind(i: number, n: number): Kind {
    const v = M.sides[i], out = this.act;
    if (n <= 0) return "paper";
    if (n === v) return "video";
    if (out === "keep" && n >= v + 2) return "paper";
    if (out === "sell" && n <= v - 2) return "paper"; // not-look: the second side back
    if (out === "gone") return n > v + 1 ? "paper" : "dark";
    const k = mod(n, 3); // not-look: a pillar has three sides
    return k === 0 ? "shot" : k === 1 ? "keep" : "sell";
  }
  private paint(i: number, s: Side3, kind: Kind, n: number): void {
    const p = this.pillars[i], a = E[i] / W, b = E[i + 1] / W;
    s.icon.visible = false;
    if (kind === "video") return this.clip.feed(s.base, a, b);
    if (kind === "shot") {
      this.shots.pick(n / 3); // not-look: every third side
      return this.shots.feed(s.base, a, b);
    }
    const ruby = kind === "sell", t = part(ruby ? "rl_mz_sell" : "rl_mz_keep");
    if (s.base.texture !== t) s.base.texture = t;
    s.base.crop(a, 0, b, 1);
    if (kind === "dark" || (ruby && this.kit.key.visible)) return;
    const pic = part(ruby ? "nt_key" : "ic_video"), from = Math.max(-M.icon / 2, p.x - p.w / 2), to = Math.min(M.icon / 2, p.x + p.w / 2);
    s.icon.visible = to > from && (ruby || !this.flown);
    if (!s.icon.visible) return;
    if (s.icon.texture !== pic) s.icon.texture = pic;
    s.icon.h = (M.icon * pic.orig.height) / pic.orig.width;
    s.icon.crop(from / M.icon + 0.5, 0, to / M.icon + 0.5, 1);
  }
  /** the clapper has left its wall */
  private flown = false;
  /** every reel where its turn has it; `dim`: how dark, 1 as it is */
  private wallAt(dim: number): void {
    for (let i = 0; i < COLS; i++) {
      const p = this.pillars[i], r = p.w / (2 * Math.sqrt(3)), turn = p.turn, base = Math.floor(turn); // not-look: the middle of a pillar with three sides
      for (let k = 0; k < p.pics.length; k++) p.pics[k].visible = p.silks[k].visible = false;
      p.paper.visible = false;
      for (let j = 0; j < 2; j++) {
        const n = base + j, a = (turn - n) * SIDE, s = p.sides[mod(n, 2)], was = this.kind(i, n), kind = was === "paper" && n !== Math.round(turn) ? "dark" : was, x = p.x - r * Math.sin(a), z = r * Math.cos(a) - r, paper = kind === "paper";
        const main = paper ? p.paper : s.base, lit = grey(dim * lerp(1 - M.dark * M.side, 1, Math.max(0, Math.cos(a)))); // not-look: the light falls from the front
        s.base.visible = s.icon.visible = s.frame.visible = false;
        main.at(x, 0, z).turn(0, -a, 0).lay();
        main.visible = main.front;
        if (!main.front) continue;
        main.tint = lit;
        if (paper) {
          for (let k = 0; k < ROWS; k++) {
            const silk = p.silks[k], pic = p.pics[k];
            silk.at(x, silk.y3, z).turn(0, -a, 0).lay();
            pic.at(x, pic.y3, z).turn(0, -a, 0).lay();
            silk.visible = true;
            pic.visible = !(p.hides[k] && this.act === "show");
            silk.tint = pic.tint = lit;
          }
          continue;
        }
        this.paint(i, s, kind, n);
        s.frame.visible = kind === "video" || kind === "shot";
        if (s.frame.visible) {
          s.frame.at(x, 0, z).turn(0, -a, 0).lay();
          s.frame.tint = lit;
        }
        if (!s.icon.visible) continue;
        s.icon.at(x, 0, z).turn(0, -a, 0).lay();
        s.icon.tint = lit;
      }
      // the light of the blow it stood with
      const g = p.stood > 0 ? clamp01((this.clock - p.stood) / M.thud.glowS) : 1;
      p.glow.visible = g < 1;
      p.glow.alpha = M.thud.glow * (1 - g) * (1 - g);
      p.glow.scale.set(p.w / 64, this.high / 64); // not-look: the light's picture is 128 wide
    }
  }
  private frames(come: number): void {
    const h = this.high;
    for (let i = 0; i < this.rods.length; i++) this.rods[i].y = this.kit.mid.y - M.rods.from * (h / videoLook.tall) * (1 - come);
  }
  /** `left`: how many rows of lamps still burn (from below) */
  private light(left: number, a: number, hot: boolean): void {
    const L = M.lamps;
    for (let i = 0; i < this.lamps.length; i++) {
      const s = this.lamps[i], row = L.n - 1 - (i % L.n);
      s.tint = hot ? L.hot : L.tint;
      s.alpha = a * lerp(L.off, L.a, clamp01(left - row));
    }
  }

  // ---- the way in ----
  private turnAt(i: number, t: number): number {
    const from = M.start + i * M.lag, to = M.stands[i], n = M.sides[i];
    if (i < LAST) return n * drive((t - from) / (to - from), M.up, M.down) - (t > to ? M.bounce * Math.sin((t - to) * M.freq) * Math.exp(-(t - to) * M.damp) : 0);
    const edge = n - M.hang;
    if (t < HANG) return edge * drive((t - from) / (HANG - from), M.up, M.down);
    if (t < FALL) return edge + M.shiver * Math.sin((t - HANG) * M.shiverHz);
    if (t < BANG) return lerp(edge, n, inCubic((t - FALL) / M.fallS));
    return n - M.bounce * Math.sin((t - BANG) * M.freq) * Math.exp(-(t - BANG) * M.damp);
  }
  protected come(t: number): boolean {
    const { kit } = this, { mid } = kit, s = t - BANG, Q = M.title;
    this.flown = false;
    this.ground.visible = t > M.start;
    this.frames(outBack(clamp01(t / M.rods.s)));
    // a bar of light runs down the field, the reels go round after it
    this.beam.y = lerp(kit.top - this.high / 4, kit.floor + this.high / 4, clamp01(t / (M.start + COLS * M.lag)));
    this.beam.alpha = M.beam.a * bell(t / (M.start + COLS * M.lag));
    for (let i = 0; i < COLS; i++) {
      const p = this.pillars[i];
      p.turn = this.turnAt(i, t);
      if (!this.at(i < LAST ? M.stands[i] : BANG)) continue;
      p.stood = this.clock;
      if (i < LAST) {
        kit.h.shake(M.thud.y, M.thud.s);
        haptic("land");
      }
      burst(kit.h.sparks, p.x + W / 2, kit.floor - M.rods.over, M.thud.sparks);
    }
    if (t > HANG && t < FALL && Math.random() < 0.3) haptic("tick"); // not-look: a rattle
    const wait = smooth(M.stands[0], HANG, t) * (1 - smooth(BANG, BANG + M.hangS, t));
    this.wallAt(lerp(1, M.dimTo, wait));
    this.light(M.lamps.n * (s > 0 ? outCubic(s / M.hero) : 0.5 + 0.5 * Math.sin(t * M.shiverHz / 3)), outCubic(t / M.rods.s), false); // not-look: they flicker while it whirls
    if (this.at(BANG)) {
      this.clip.play();
      kit.bang(mid.x, mid.y, 1, N.ice);
      kit.dust(mid.x, mid.y, M.stars);
      burst(kit.h.sparks, mid.x, mid.y, M.sparks);
    }
    if (s > 0) kit.say(s - Q.at, mid.y + Q.y * this.high, clamp01((s - Q.out) / Q.outS));
    return t >= END;
  }

  // ---- the choice ----
  hold(c: Choice): void {
    const { kit } = this, { mid } = kit, h = this.high, far = soft(c.dx * M.turn, M.most, M.soft) / SIDE;
    for (let i = 0; i < COLS; i++) {
      // the reel the finger pulls first is the one the new side comes from
      const p = this.pillars[i], late = c.dx < 0 ? LAST - i : i, rest = M.breath * Math.sin(c.since * M.breathHz - i * M.wave) * (1 - Math.abs(c.near));
      p.turn = approach(p.turn, M.sides[i] - far + rest * smooth(0, 1, c.since), M.rate - late * M.rateLag, this.dt);
    }
    this.wallAt(1);
    this.light((c.left / reelsLook.film.think) * M.lamps.n, 1, c.left <= videoLook.dial.hotAt);
    kit.dialAt(mid.x, mid.y + M.dial.y * h, M.dial.k * kit.fit, clamp01(c.since / M.dial.s), c.beat);
    for (let k = -1; k <= 1; k += 2) kit.signAt(k as -1 | 1, mid.x + k * M.signs.x, mid.y + M.signs.y * h, clamp01(c.since / M.signs.s), Math.max(0, k * c.near), Math.max(0, -k * c.near));
  }

  // ---- the ways out ----
  /** the reels fall into the side `to` turns away, then roll on into paper from `back` */
  private roll(t: number, to: number, back: number): number {
    const G = M.go;
    let stood = 0;
    for (let i = 0; i < COLS; i++) {
      const p = this.pillars[i], late = to > 0 ? LAST - i : i, v = M.sides[i], u = clamp01((t - late * G.lag) / G.s), w = clamp01((t - back - i * G.backLag) / G.back);
      if (u < 1) p.turn = lerp(p.turn, v + to, 1 - (1 - inCubic(u)) ** (this.dt * 60)); // not-look: the same at any frame rate
      if (u >= 1) p.turn = v + to + Math.sign(to) * outBack(w) ;
      if (w >= 1) stood++;
    }
    return stood;
  }
  private away(t: number, back: number): void {
    const { kit } = this, u = clamp01((t - back) / M.go.back);
    kit.dial.visible = false;
    this.frames(1 - inCubic(clamp01((t - back) / M.rods.out)));
    this.light(M.lamps.n, 1 - u, false);
    this.ground.visible = u < 1;
  }
  protected keep(t: number): boolean {
    const { kit } = this, { mid } = kit, G = M.go, Y = M.fly, hit = G.s + LAST * G.lag, back = hit + G.hold, go = clamp01((t - back + G.back / 2) / Y.s), q = go * go;
    const stood = this.roll(t, 1, back);
    if (this.at(hit)) {
      kit.bang(mid.x, mid.y, G.power, N.keep);
      kit.dust(mid.x, mid.y, G.stars);
      haptic("win");
    }
    kit.noSigns();
    // the clapper leaves the wall and flies off to the chat
    this.flown = t >= hit;
    const s = kit.signs[-1], pop = 1 + M.fly.popK * bell((t - hit) / G.hold);
    if (t >= hit && go < 1) {
      kit.signAt(-1, lerp(mid.x, Y.x, q) + Y.pull * bell(go), mid.y - Y.up * q, 1, 1, 0);
      s.scale.set((M.icon / part("ic_video").orig.width / videoLook.sign.icon) * lerp(pop, Y.k, q));
      if (go > 0) burst(kit.h.sparks, s.x, s.y, Y.trail);
    }
    this.away(t, back);
    this.wallAt(1);
    return stood === COLS && t > back + G.back + LAST * G.backLag + G.stay;
  }
  protected sell(t: number): boolean {
    const { kit } = this, { mid } = kit, G = M.go, hit = G.s + LAST * G.lag, born = hit + M.keyAt, back = born + videoLook.key.hold;
    const stood = this.roll(t, -1, back);
    if (this.at(hit)) {
      kit.bang(mid.x, mid.y, G.power, N.sell);
      kit.dust(mid.x, mid.y, G.stars);
    }
    kit.noSigns();
    if (this.at(born)) kit.bang(mid.x, mid.y, G.power, N.gold);
    const end = born + videoLook.key.hold + videoLook.key.flyS;
    if (t > born) kit.keyFly(t - born, mid.x, mid.y);
    if (this.at(end)) kit.keyIn();
    this.away(t, back);
    this.wallAt(1);
    return stood === COLS && t > Math.max(end + M.keyStay, back + G.back + LAST * G.backLag);
  }
  protected vanish(t: number): boolean {
    const { kit } = this, { mid } = kit, L = M.lost, back = COLS * L.lag + L.s + L.hold;
    kit.noSigns();
    kit.dial.visible = false;
    let stood = 0;
    for (let i = 0; i < COLS; i++) {
      const p = this.pillars[i], v = M.sides[i], at = i * L.lag, u = clamp01((t - at) / L.s), w = clamp01((t - back - i * M.go.backLag) / L.back);
      p.turn = w > 0 ? v + 1 + outBack(w) : lerp(p.turn, v + 1, inCubic(u));
      if (this.at(at + L.s / 2)) {
        kit.smoke(p.x + W / 2, mid.y + L.y[i] * this.high, L.smoke);
        haptic("press");
      }
      if (w >= 1) stood++;
    }
    this.frames(1 - inCubic(clamp01((t - back) / M.rods.out)));
    this.light(0, 1 - clamp01((t - back) / L.back), true);
    this.wallAt(lerp(lerp(1, L.dim, smooth(0, back / 2, t)), 1, smooth(back, back + L.back, t)));
    return stood === COLS;
  }
}
