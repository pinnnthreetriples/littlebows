// The flight of a gift of «ДНИ ПОДРЯД» after «ЗАБРАТЬ». One line drawn through the depth, never a stop on it: the gift is torn out of the
// window, sweeps past the eyes, goes round into the distance and is hurled from there at the middle of the screen (the boom); then it
// dips and is slung up into its place. The whole way is a function of the show's own clock (`way`), so the ribbon of light behind the
// gift is the same way a little earlier. A tap hurries the clock.
import gsap from "gsap";
import { Container, Mesh, MeshGeometry, Point, Sprite } from "pixi.js";
import { app } from "../../core/app";
import { hold as holdPace, keepDrawn, onFrame } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { lock } from "../../core/quality";
import { cue, hurryShow, musicUnder } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { layout, onLayout } from "../../core/viewport";
import { sheetsLook } from "../../design/parts/sheets";
import { streakLook } from "../../design/parts/streak";
import { ease, palette } from "../../design/tokens";
import { grey } from "../../fx/curves";
import { Emitter, fountain, sparks } from "../../fx/particles";
import { flare, glow as softGlow, ring, white } from "../../fx/textures";
import { giftPic, type Gift, type Landing } from "./streakGift";

const K = sheetsLook, Y = streakLook, F = Y.flight;
const TAU = Math.PI * 2; // not-look: a full turn
const SHOW = "streakShow";

/** a place on the way: where on the screen and how near (`k`: the gift's scale there, kept as its logarithm: a steady approach) */
interface Pt { x: number; y: number; k: number }
const pt = (x: number, y: number, scale: number): Pt => ({ x, y, k: Math.log(scale) });

/** a smooth line through `p` (Catmull-Rom; the ends are doubled), its point at `u` (0..1) written into `out` */
function along(p: readonly Pt[], u: number, out: Pt): void {
  const last = p.length - 1, s = Math.min(1, Math.max(0, u)) * last, i = Math.min(last - 1, Math.floor(s)), t = s - i;
  const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(last, i + 2)];
  const t2 = t * t, t3 = t2 * t, wa = (2 * t2 - t3 - t) / 2, wb = (3 * t3 - 5 * t2 + 2) / 2, wc = (4 * t2 - 3 * t3 + t) / 2, wd = (t3 - t2) / 2; // not-look: the curve's own weights
  out.x = a.x * wa + b.x * wb + c.x * wc + d.x * wd;
  out.y = a.y * wa + b.y * wb + c.y * wc + d.y * wd;
  out.k = a.k * wa + b.k * wb + c.k * wc + d.k * wd;
}

/** The ribbon of light behind the gift: a band through its last places, as wide as the gift was there, going out to the tail. */
class Streamer extends Mesh {
  private pos: Float32Array;
  constructor() {
    const n = F.ribbon.points, uvs = new Float32Array(n * 4), idx = new Uint32Array((n - 1) * 6); // not-look: two vertices a point, two triangles a piece
    // the soft round light, stretched: from its middle at the head to its rim at the tail
    for (let i = 0; i < n; i++) {
      const u = 0.5 + 0.5 * Math.pow(i / (n - 1), F.ribbon.fade); // not-look: the picture's own half
      uvs.set([u, 0, u, 1], i * 4);
    }
    for (let i = 0; i < n - 1; i++) idx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3], i * 6); // not-look: the same
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 4), uvs, indices: idx });
    super({ geometry, texture: softGlow(), label: "ribbon" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.blendMode = "add";
    this.tint = palette[F.ribbon.color];
  }
  /** at `t` seconds of the show; `px`: the gift's width */
  lay(show: Flight, t: number, px: number): void {
    const R = F.ribbon, n = R.points, p = this.pos;
    let nx = 0, ny = 0;
    show.way(t, HERE);
    for (let i = 0; i < n; i++) {
      show.way(t - ((i + 1) * R.lasts) / n, PAST);
      const dx = HERE.x - PAST.x, dy = HERE.y - PAST.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > R.still) {
        nx = -dy / d;
        ny = dx / d;
      }
      const w = (px * Math.exp(HERE.k) * R.w * (1 - i / n)) / 2, o = i * 4;
      p[o] = HERE.x + nx * w;
      p[o + 1] = HERE.y + ny * w;
      p[o + 2] = HERE.x - nx * w;
      p[o + 3] = HERE.y - ny * w;
      HERE.x = PAST.x;
      HERE.y = PAST.y;
      HERE.k = PAST.k;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ texture: false, textureSource: false });
    g.destroy(); // a mesh leaves its geometry; this one is its own
  }
}
const HERE = pt(0, 0, 1), PAST = pt(0, 0, 1), NOW = pt(0, 0, 1), WAS = pt(0, 0, 1);

export class Flight {
  private root = new Container({ label: SHOW });
  private light = new Emitter(true);
  private paper = new Emitter(false);
  private dim = new Sprite(white());
  private node = new Container({ label: "wonGift" });
  private body = new Container();
  private halo = new Sprite(flare());
  private ribbon = new Streamer();
  private offs: (() => void)[];
  private tl = gsap.timeline({ paused: true });
  /** the show's clock (seconds) and its marks: the blow in the middle, the start up, the end */
  private clock = { t: 0 };
  private hit = F.in.duration;
  private go = 0;
  private end = 0;
  private come: Pt[] = [];
  private leave: Pt[] = [];
  private mid = pt(0, 0, 1);
  /** the scale of the gift standing in the middle */
  private big = 1;
  private side = 1;
  private turns = 0;
  /** how it leans into its way now */
  private roll = 0;
  private yaw = 0;
  private lit = 0;
  private flying = true;
  private gone = false;

  /** The gift, `w` wide, is torn out of `from`; `to`: its place and what happens there. */
  constructor(private gift: Gift, private from: Point, private w: number, private to: Landing) {
    const cover = (): void => {
      const l = layout();
      this.dim.setSize(l.width, l.height);
    };
    cover();
    this.dim.tint = palette.ink6;
    this.dim.alpha = 0;
    this.dim.eventMode = "static";
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.alpha = 0;
    this.halo.width = this.halo.height = w * F.halo.size;
    this.node.addChild(this.halo, this.body);
    this.root.addChild(this.dim, this.ribbon, this.paper, this.light, this.node);
    app.stage.addChild(this.root);
    const hurry = (): void => {
      if (this.tl.timeScale() === F.hurry) return;
      this.tl.timeScale(F.hurry);
      hurryShow(F.hurry);
    };
    this.dim.on("pointertap", hurry);
    // Back hurries it too: the screen under it must not change while the gift is in the air
    pushOverlay("modal", SHOW, hurry);
    this.offs = [onFrame((ms) => this.step(ms / 1000)), keepDrawn(), holdPace(), lock(), onLayout(() => {
      // the screen has changed under the flight: its places are the old ones, so it is over soon
      cover();
      hurry();
    })]; // not-look: milliseconds to seconds
  }

  /** resolves when the gift is in its place */
  play(): Promise<void> {
    const { gift, w, from, tl } = this, l = layout(), I = F.in, O = F.out;
    const end = this.to.at(gift), mx = l.width / 2, my = l.height * F.y;
    const big = this.big = Math.min(F.w, l.width * F.share) / w, side = this.side = end.x < mx ? 1 : -1;
    this.mid = pt(mx, my, big);
    this.turns = Y.gift[gift.kind].turns;
    this.go = this.hit + F.hold;
    this.end = this.go + O.duration;
    this.come = [pt(from.x, from.y, 1), ...I.way.map((p) => pt(mx + side * p.x * l.width, my + p.y * l.height, big * p.k)), pt(mx, my, big * I.near)];
    this.leave = [this.mid, pt(mx + side * O.dip.x * l.width, my + O.dip.y * l.height, big * O.dip.k), pt(mx + (end.x - mx) * O.bend.x + side * O.bend.out * l.width, my + (end.y - my) * O.bend.y, big * O.bend.k), pt(end.x, end.y, F.end / w)];
    this.body.addChild(giftPic(gift, w));
    const { hit, go } = this;
    tl.to(this.clock, { t: this.end, duration: this.end, ease: ease.linear }, 0);
    tl.to(this.dim, { alpha: F.dim, duration: hit * F.dimIn }, 0);
    musicUnder("show");
    cue(tl, "win2", hit, F.sound[gift.kind]);
    cue(tl, "take", this.end);
    tl.add(() => sparks(this.light, from.x, from.y, F.sparks.start), 0);
    tl.add(() => this.boom(), hit);
    tl.fromTo(this.halo, { alpha: F.halo.hit }, { alpha: F.halo.rest, duration: go - hit, ease: ease.out, immediateRender: false }, hit);
    tl.to([this.dim, this.halo], { alpha: 0, duration: O.duration, ease: ease.in }, go);
    return new Promise((there) => tl.add(() => {
      this.node.visible = this.ribbon.visible = this.flying = false;
      this.dim.eventMode = "none";
      this.flash(new Sprite(flare()), end, F.land.from, F.land.to, F.land.duration);
      sparks(this.light, end.x, end.y, F.sparks.land);
      haptic("win");
      musicUnder("rest");
      this.to.landed(gift);
      popOverlay(SHOW);
      there();
    }, this.end).play());
  }
  /** the show could not go: nothing of it stays over the screen */
  drop(): void {
    this.tl.kill();
    musicUnder("rest");
    this.flying = false;
    this.node.visible = this.ribbon.visible = false;
    this.dim.alpha = 0;
    this.dim.eventMode = "none";
    popOverlay(SHOW);
  }

  /** where the gift is `t` seconds into the show */
  way(t: number, out: Pt): void {
    const { hit, go, mid } = this, I = F.in, O = F.out;
    if (t < hit) {
      // fast out of the window, slower far away, fastest at the blow
      const p = Math.max(0, t) / hit;
      along(this.come, p + (I.surge * Math.sin(TAU * p)) / TAU, out);
    } else if (t < go) {
      // the blow stands still for a moment, then the gift springs back once and hangs, creeping nearer
      const s = Math.max(0, t - hit - F.stop), h = (t - hit) / (go - hit);
      out.x = mid.x;
      out.y = mid.y;
      const fade = (1 - h) * (1 - h);
      out.k = mid.k + Math.log(I.near) * Math.exp(-s * F.back.damp) * Math.cos(s * F.back.speed) * fade + F.creep * h * (1 - h);
    } else along(this.leave, Math.pow(Math.min(1, (t - go) / O.duration), O.ease), out);
  }

  /** `dt`: seconds (the emitters count in milliseconds) */
  private step(dt: number): void {
    this.light.step(dt * 1000); // not-look: seconds to milliseconds
    this.paper.step(dt * 1000); // not-look: seconds to milliseconds
    if (this.flying && this.come.length) this.pose(dt);
    this.camera();
    if (this.flying || this.gone || this.lit || this.light.count || this.paper.count) return;
    this.gone = true;
    for (const f of this.offs) f();
    this.offs.length = 0;
    app.stage.scale.copyFrom(K.rest);
    app.stage.position.set(0, 0);
    this.root.destroy({ children: true });
  }
  /** the gift at the clock's time: it leans into its way, is drawn out along it and gets darker far away */
  private pose(dt: number): void {
    const t = this.clock.t, L = F.lean, { node, body } = this;
    this.way(t, NOW);
    this.way(t - L.step, WAS);
    const vx = (NOW.x - WAS.x) / L.step, vy = (NOW.y - WAS.y) / L.step, v = Math.sqrt(vx * vx + vy * vy), k = Math.exp(NOW.k), f = 1 - Math.exp(-dt * L.follow);
    this.roll += (Math.max(-L.roll, Math.min(L.roll, vx * L.perSpeed)) - this.roll) * f;
    this.yaw += (Math.max(-L.yaw, Math.min(L.yaw, vx * L.yawPerSpeed)) - this.yaw) * f;
    // one whole turn on the way in, done by the blow
    const p = Math.min(1, t / this.hit), spin = this.side * this.turns * TAU * p * p * (3 - 2 * p); // not-look: smoothstep
    const long = 1 + Math.min(L.long, v * L.longPerSpeed), line = v > L.still ? Math.atan2(vy, vx) - Math.PI / 2 : 0;
    node.position.set(NOW.x, NOW.y);
    node.rotation = line;
    node.scale.set(k / Math.sqrt(long), k * long);
    body.rotation = spin + this.roll - line;
    body.scale.x = Math.cos(this.yaw);
    body.skew.y = Math.sin(this.yaw) * L.skew;
    body.tint = grey(F.dark + (1 - F.dark) * Math.min(1, k / this.big));
    this.ribbon.alpha = t < this.go ? F.ribbon.alpha : F.ribbon.up;
    this.ribbon.lay(this, t, this.w);
  }
  /** the screen leans in softly towards the middle; it never goes sideways and never jolts (owner 2026-12-23) */
  private camera(): void {
    const C = F.camera, l = layout(), t = this.clock.t;
    const near = !this.flying ? 0 : t < this.go ? Math.min(1, t / (this.hit * C.in)) : 1 - (t - this.go) / (this.end - this.go);
    const k = 1 + C.zoom * near * near * (3 - 2 * near); // not-look: smoothstep
    app.stage.scale.set(k);
    app.stage.position.set((l.width / 2) * (1 - k), l.height * F.y * (1 - k));
  }

  /** the blow in the middle: a flash, a wave, sparks, a few coins */
  private boom(): void {
    const B = F.boom, p = this.mid;
    const light = new Sprite(flare()), wave = new Sprite(ring());
    light.alpha = wave.alpha = B.alpha;
    this.flash(light, p, B.flash.from, B.flash.to, B.flash.duration);
    this.flash(wave, p, B.wave.from, B.wave.to, B.wave.duration);
    sparks(this.light, p.x, p.y, F.sparks.boom);
    fountain(this.paper, p.x, p.y, B.coins);
    haptic("big");
  }
  /** a light that swells from `from` to `to` px and goes out */
  private flash(art: Sprite, p: { x: number; y: number }, from: number, to: number, duration: number): void {
    art.anchor.set(0.5);
    art.blendMode = "add";
    art.position.set(p.x, p.y);
    art.width = art.height = from;
    this.root.addChildAt(art, 1); // over the dim, under the ticket
    const k = art.scale.x * (to / from);
    this.lit++;
    gsap.to(art.scale, { x: k, y: k, duration, ease: ease.outStrong });
    gsap.to(art, { alpha: 0, duration, ease: ease.in, onComplete: () => {
      gsap.killTweensOf(art.scale);
      art.destroy();
      this.lit--;
    } });
  }
}
