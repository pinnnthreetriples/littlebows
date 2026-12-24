// The watch of «Тапай, заводи»: a solid one (watchSolid.ts), led here. It flies up out of the ruby; every tap tips it under the finger, throws its crown, its hands and its bezel on and cracks
// its strap; at two of the taps it is thrown right over. Wound to the top it holds its breath, whirls quicker and quicker, turns its face to the eye, opens its dial and swallows the whole screen
// (maw.ts), goes into itself, and bursts: the reels are back. Every move is a function of the time or a spring; nothing is made after the constructor.
import { Container, RenderTarget, RenderTexture, Sprite } from "pixi.js";
import { app } from "../../core/app";
import { haptic } from "../../core/telegram";
import { settings } from "../../core/quality";
import { mawLook, PIECE, watchLook, watchMoves as M } from "../../design/watch/look";
import { approach, bell, clamp01, inCubic, lerp, outBack, outCubic, smooth, TAU } from "../../fx/curves";
import { Maw } from "./maw";
import { WatchSolid } from "./watchSolid";

export type Mood = "wind" | "breath" | "storm";
const S = M.storm, N = 16, STEP = 0.008; // not-look: numbers of a matrix; a spring's own step, s
const SPIN = S.spin.s, FULL = SPIN + S.swallow.s, FOLD = FULL + S.fold.s, HUSH = FOLD + S.hush;
/** root, and a scratch */
const root = new Float32Array(N), own = new Float32Array(N);
/** turned round x, then y, then z, moved */
function turned(o: Float32Array, x: number, y: number, z: number, tz: number): void {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  o[0] = c * e; o[1] = a * f + b * d * e; o[2] = b * f - a * d * e; o[3] = 0;
  o[4] = -c * f; o[5] = a * e - b * d * f; o[6] = b * e + a * d * f; o[7] = 0; // not-look: places in a matrix
  o[8] = d; o[9] = -b * c; o[10] = a * c; o[11] = 0; // not-look: places in a matrix
  o[12] = 0; o[13] = 0; o[14] = tz; o[15] = 1; // not-look: places in a matrix
}
/** `out` at `i`: the root, then moved by (x, y, z) and turned round z */
function hung(out: Float32Array, i: number, x: number, y: number, z: number, a: number): void {
  const c = Math.cos(a), s = Math.sin(a), k = i * N, r = root;
  for (let j = 0; j < 3; j++) {
    out[k + j] = r[j] * c + r[4 + j] * s;
    out[k + 4 + j] = r[4 + j] * c - r[j] * s;
    out[k + 8 + j] = r[8 + j]; // not-look: places in a matrix
    out[k + 12 + j] = r[j] * x + r[4 + j] * y + r[8 + j] * z + r[12 + j]; // not-look: places in a matrix
  }
  out[k + 3] = out[k + 7] = out[k + 11] = 0; // not-look: places in a matrix
  out[k + 15] = 1; // not-look: places in a matrix
}

export class Watch {
  /** over the reels: the watch; over all the screen, while it swallows it: the mouth and the watch once more */
  readonly body = new Container({ label: "windDial" });
  readonly mouth = new Container({ label: "windMouth" });
  private readonly solid = new WatchSolid();
  private readonly stand = new Container();
  private readonly picture: RenderTexture;
  private readonly target: RenderTarget;
  private readonly shot = { container: this.stand, target: null as unknown as RenderTarget, clear: true, clearColor: [0, 0, 0, 0] as [number, number, number, number] };
  private readonly px: number;
  private readonly below: Sprite;
  private readonly above: Sprite;
  private readonly maw = new Maw();
  private x = 0;
  private y = 0;
  private toX = 0;
  private toY = 0;
  private fit = 1;
  /** s since it came; since it began to go; since it was let go; since it burst (-1: not) */
  private t = -1;
  private out = -1;
  private stormT = -1;
  private novaT = -1;
  private clock = 0;
  /** springs: place, speed */
  private tx = 0;
  private txv = 0;
  private ty = 0;
  private tyv = 0;
  private roll = 0;
  private rollV = 0;
  private k = 0;
  private kv = 0;
  private bezel = 0;
  private bezelV = 0;
  private bezelTo = 0;
  private crown = 0;
  private crownTo = 0;
  private hands = 0;
  private handsTo = 0;
  private handsWas = 0;
  private side = 1;
  private whip = 0;
  private flash = 0;
  private breath = 0;
  private heat = 0;
  private early = 0;
  private flipT = -1;
  private flips = 0;
  private taken = false;
  private came = false;
  /** its size as it is drawn */
  private wide = 0;
  /** in this frame: it has swallowed the screen; it has burst */
  swallowed = false;
  burst = false;

  constructor() {
    const T = M.target;
    this.px = T.px * settings().resolution;
    this.picture = RenderTexture.create({ width: Math.round(T.w * this.px), height: Math.round(T.h * this.px), antialias: true });
    this.target = new RenderTarget({ colorTextures: [this.picture], depth: true });
    this.shot.target = this.target;
    this.stand.addChild(this.solid);
    this.solid.view[0] = 2 / T.w;
    this.solid.view[1] = 2 / T.h;
    this.solid.strap[3] = M.eye;
    for (let i = 0; i < 3; i++) this.solid.glow[i] = M.glow.color[i];
    const pic = (): Sprite => {
      const s = new Sprite(this.picture);
      s.anchor.set(0.5);
      return s;
    };
    this.below = pic();
    this.above = pic();
    this.body.addChild(this.below);
    this.mouth.addChild(this.maw.back, this.above, this.maw.front);
    this.body.eventMode = this.mouth.eventMode = "none";
    this.body.once("destroyed", () => this.destroy());
    this.show(false);
  }
  private show(on: boolean): void {
    this.body.visible = on;
    this.above.visible = this.maw.back.visible = this.maw.front.visible = this.mouth.visible = false;
  }
  place(x: number, y: number, fit: number, toX: number, toY: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.toX = toX;
    this.toY = toY;
    // drawn once ahead: its shaders and its room on the graphics card are made now, not in the frame it comes
    turned(root, 0, 0, 0, 0);
    this.pose();
    app.renderer.render(this.shot);
    const { back } = this.maw, at = this.mouth.getChildIndex(back);
    this.stand.addChild(back);
    this.maw.place(this.stand);
    this.mouth.addChildAt(back, at);
  }
  get on(): boolean {
    return this.t >= 0;
  }
  get stands(): boolean {
    return this.t >= M.enter.s && this.out < 0;
  }
  get size(): number {
    return this.fit;
  }
  /** it is let go: a tap only pushes it */
  get runs(): boolean {
    return this.stormT >= 0;
  }
  open(): void {
    if (this.on && this.out < 0) return;
    this.t = this.tx = this.ty = this.txv = this.tyv = this.roll = this.rollV = this.k = this.kv = this.whip = this.flash = this.breath = this.heat = this.early = this.flips = 0;
    this.out = this.stormT = this.novaT = this.flipT = -1;
    this.taken = this.came = false;
    this.show(true);
  }
  /** it goes; let go it goes by itself */
  close(): void {
    if (this.on && this.out < 0 && !this.runs) this.out = 0;
  }
  hit(x: number, y: number, poke: number): void {
    const T = M.tap, h = this.heat, dx = x - this.x, dy = y - this.y, r = Math.hypot(dx, dy) || 1, near = Math.min(1, M.near + r / (M.r * this.fit)), v = lerp(T.tilt[0], T.tilt[1], h) * near * (poke < 0 ? 1 : M.glove);
    if (this.runs) {
      this.kv += S.push;
      this.flash = T.flash;
      return;
    }
    this.tyv = (dx / r) * v;
    this.txv = (dy / r) * v;
    this.kv = -lerp(T.press[0], T.press[1], h);
    this.side = -this.side;
    this.rollV += this.side * lerp(T.roll[0], T.roll[1], h);
    this.crownTo += T.crown;
    this.handsTo += T.hands;
    this.bezelTo -= T.bezel;
    this.whip = Math.min(M.storm.spin.whip, this.whip + T.whip);
    this.flash = T.flash;
  }
  wait(): void {
    if (this.on && this.out < 0) this.early++;
  }
  /** a stage: it is thrown right over */
  stage(): void {
    this.flipT = 0;
    this.flips++;
  }
  letGo(): void {
    this.stormT = 0;
    this.flipT = -1;
  }
  /** where the stone `i` is on the stage */
  stoneX = 0;
  stoneY = 0;
  stone(i: number): void {
    const B = watchLook.bezel, a = TAU / 4 - (i / watchLook.lamps) * TAU + this.bezel, x = Math.cos(a) * B.stoneR, y = Math.sin(a) * B.stoneR, z = watchLook.glass.z, r = root;
    const w = 1 - (r[2] * x + r[6] * y + r[10] * z + r[14]) * M.eye, k = (M.r * this.wide) / w; // not-look: places in a matrix
    this.stoneX = this.body.x + (r[0] * x + r[4] * y + r[8] * z) * k; // not-look: places in a matrix
    this.stoneY = this.body.y - (r[1] * x + r[5] * y + r[9] * z) * k; // not-look: places in a matrix
  }
  /** `heat`: how far it is wound, 0..1. True in the frame it strikes its place */
  step(dt: number, mood: Mood, heat: number): boolean {
    this.swallowed = this.burst = false;
    if (this.novaT >= 0) this.nova(dt);
    if (!this.on) return false;
    this.t += dt;
    this.clock += dt;
    if (this.out >= 0) this.out += dt;
    this.heat = clamp01(heat);
    for (let left = Math.min(dt, 0.05); left > 0; left -= STEP) this.spring(Math.min(left, STEP)); // not-look: a long frame does not throw the springs
    this.breath = approach(this.breath, mood === "breath" ? 1 : 0, M.breath.rate, dt);
    this.whip = Math.max(0, this.whip - this.whip * M.whipOut * dt);
    this.flash = Math.max(0, this.flash - dt / M.flashS);
    if (this.flipT >= 0 && (this.flipT += dt / M.flip.s) >= 1) this.flipT = -1;
    if (mood === "breath") this.handsTo += M.breath.hands * dt;
    if (this.runs) this.stormT += dt;
    this.crown += (this.crownTo - this.crown) * Math.min(1, M.crownRate * dt);
    this.hands += (this.handsTo - this.hands) * Math.min(1, M.handRate * dt);
    const now = !this.came && this.t >= M.enter.s;
    if (now) {
      this.came = true;
      this.kv -= M.tap.press[1];
      for (; this.early > 0; this.early--) this.hit(this.x, this.y + 1, -1);
    }
    this.draw(dt);
    if (this.out >= M.out.s) this.gone();
    return now;
  }
  /** what lies over the maw (the arrow back) stays there: it is not in the picture that goes in */
  private lids(on: boolean): void {
    const all = this.mouth.parent?.children ?? [];
    for (let i = all.indexOf(this.mouth) + 1; i < all.length; i++) all[i].renderable = on;
  }
  /** its maw hides all the page: what lies under it need not be drawn */
  get hidesAll(): boolean {
    return this.taken && this.mouth.visible && this.novaT < 0;
  }
  private spring(h: number): void {
    const T = M.tilt, Z = M.size, R = M.turn, B = M.bezel, most = M.tap.most;
    this.txv += (-this.tx * T.stiff - this.txv * T.damp) * h;
    this.tx = Math.max(-most, Math.min(most, this.tx + this.txv * h));
    this.tyv += (-this.ty * T.stiff - this.tyv * T.damp) * h;
    this.ty = Math.max(-most, Math.min(most, this.ty + this.tyv * h));
    this.rollV += (-this.roll * R.stiff - this.rollV * R.damp) * h;
    this.roll += this.rollV * h;
    this.kv += (-this.k * Z.stiff - this.kv * Z.damp) * h;
    this.k += this.kv * h;
    this.bezelV += ((this.bezelTo - this.bezel) * B.stiff - this.bezelV * B.damp) * h;
    this.bezel += this.bezelV * h;
  }
  private gone(): void {
    this.t = this.out = this.stormT = -1;
    this.body.visible = this.above.visible = false;
  }
  private draw(dt: number): void {
    const taken = this.taken;
    const { solid } = this, F = M.rest, E = M.enter, B = M.breath, c = this.clock, h = this.heat, br = this.breath;
    // flying in
    const u = clamp01(this.t / E.s), low = 1 - outCubic(u);
    let x = F.x + F.swayX * Math.sin(c * F.hz[0] * TAU) + this.tx + E.x * low + B.x * br, y = F.y + F.swayY * Math.sin(c * F.hz[1] * TAU) + this.ty + E.y * low + B.y * br, z = this.roll + E.z * low;
    let k = lerp(E.from, 1, outBack(u, E.over)) * (1 + M.grow * h + this.k) * lerp(1, B.k, br), open = 0, white = 0, curl = M.strap.curl + M.strap.wound * h + B.curl * br, whip = this.whip, hot = h;
    let px = lerp(this.x, this.toX, low), py = lerp(this.y, this.toY, low);
    if (this.flipT >= 0) {
      const q = TAU * outBack(this.flipT, M.flip.over), up = bell(this.flipT);
      if (this.flips & 1) y += q;
      else x += q;
      k *= 1 + M.flip.lift * up;
      curl += M.flip.curl * up;
    }
    z += M.tremble * h * h * Math.sin(c * M.trembleHz);
    if (this.out >= 0) {
      const q = clamp01(this.out / M.out.s), go = inCubic(q);
      z += TAU * M.out.turns * go;
      k *= (1 + M.out.lift * bell(Math.min(1, q * 2))) * (1 - go); // not-look: it swells first
      open = smooth(0, M.out.open, q);
      white = go;
      curl += M.strap.in * q;
      hot = 1;
    }
    if (this.runs) {
      const s = this.stormT, a = clamp01(s / SPIN), b = clamp01((s - SPIN) / S.swallow.s), f = clamp01((s - FULL) / S.fold.s), W = S.swallow, P = S.spin, go = Math.pow(a, P.pow), face = 1 - smooth(0, W.face, b);
      hot = 1;
      x = x * face + P.x * Math.sin(a * TAU * P.nods) * bell(a) + W.reel * Math.sin(s * W.reelHz) * bell(b);
      y = y * face + TAU * P.turns * go + W.reel * Math.cos(s * W.reelHz) * bell(b);
      z += TAU * W.turns * Math.pow(b, W.pow) + TAU * S.fold.turns * f;
      k *= lerp(lerp(1, P.k, go), W.k, smooth(0, 1, b)) * lerp(1, S.fold.to, inCubic(f));
      open = smooth(0, W.open, b);
      curl = lerp(curl - P.curl * go, W.curl, smooth(0, W.tight, b));
      whip = P.whip * go * (1 - b);
      white = inCubic(f) ** 2;
      this.handsTo += lerp(P.slow, P.hands, go) * dt;
      this.hands = this.handsTo;
      this.crownTo -= P.crown * go * dt;
      this.bezelTo += P.bezel * go * dt;
      this.swallow(s, b, f);
      if (!this.on) return;
    }
    this.wide = this.fit * k;
    turned(root, x, y, z, 0);
    solid.strap[0] = curl;
    solid.strap[1] = whip;
    solid.strap[2] += M.whipHz * dt;
    solid.mood[0] = open;
    solid.mood[1] = hot;
    solid.mood[2] += dt * (M.whirl + hot);
    solid.mood[3] = white;
    solid.glow[3] = lerp(M.glow.a[0], M.glow.a[1], hot);
    solid.lamps[0] = this.runs ? watchLook.lamps : h * watchLook.lamps;
    solid.lamps[1] = this.flash;
    solid.lamps[2] = dt > 0 ? clamp01((Math.abs(this.hands - this.handsWas) / dt - M.blur / 3) / M.blur) : 0; // not-look: from a third of it on
    solid.lamps[3] = TAU / 4 - this.hands;
    this.handsWas = this.hands;
    this.pose();
    // in the frame that takes the screen's picture it stays as it was: two pictures in one frame are too many
    if (this.taken === taken) app.renderer.render(this.shot);
    this.body.position.set(px, py);
    this.below.scale.set((M.r * this.wide) / this.px);
    this.above.position.copyFrom(this.body.position);
    this.above.scale.copyFrom(this.below.scale);
  }
  /** where each piece is, from the root */
  private pose(): void {
    const p = this.solid.pieces, G = watchLook.gears;
    hung(p, PIECE.body, 0, 0, 0, 0);
    hung(p, PIECE.bezel, 0, 0, 0, this.bezel);
    hung(p, PIECE.marks, 0, 0, 0, 0);
    hung(p, PIECE.minute, 0, 0, 0, -this.hands);
    hung(p, PIECE.hour, 0, 0, 0, -this.hands / M.hour.slow + M.hour.from);
    // the crown is built upright and lies to the right: its z is the watch's x
    const c = Math.cos(this.crown), s = Math.sin(this.crown), k = PIECE.crown * N, r = root;
    for (let j = 0; j < 3; j++) {
      own[j] = -r[8 + j]; // not-look: places in a matrix
      own[4 + j] = r[4 + j];
      p[k + j] = own[j] * c + own[4 + j] * s;
      p[k + 4 + j] = own[4 + j] * c - own[j] * s;
      p[k + 8 + j] = r[j]; // not-look: places in a matrix
      p[k + 12 + j] = r[j] * M.crownX + r[12 + j]; // not-look: places in a matrix
    }
    p[k + 3] = p[k + 7] = p[k + 11] = 0; // not-look: places in a matrix
    p[k + 15] = 1; // not-look: places in a matrix
    const t = this.hands * M.train.k;
    hung(p, PIECE.gearA, G[0].x, G[0].y, 0, t);
    hung(p, PIECE.gearB, G[1].x, G[1].y, 0, -t * (G[0].teeth / G[1].teeth));
    hung(p, PIECE.gearC, G[2].x, G[2].y, 0, -t * (G[0].teeth / G[2].teeth) + M.train.gap);
  }
  /** the whole screen goes in; `b`: how far, `f`: how far it has gone into itself */
  private swallow(s: number, b: number, f: number): void {
    const { maw } = this;
    if (s < SPIN) return;
    if (!this.taken) {
      this.taken = true;
      this.body.visible = false;
      this.lids(false);
      maw.take();
      this.lids(true);
      this.mouth.visible = this.above.visible = maw.back.visible = maw.front.visible = true;
      const p = this.body.getGlobalPosition();
      maw.at[0] = p.x / app.screen.width;
      maw.at[1] = p.y / app.screen.height;
      haptic("big");
    }
    const { a, d } = this.mouth.worldTransform;
    maw.at[3] = (M.r * this.wide * Math.hypot(a, d) * Math.SQRT1_2) / app.screen.height;
    maw.pull[0] = Math.pow(b, S.swallow.pull);
    maw.pull[1] = f > 0 ? S.star.heart + f : 0;
    maw.pull[2] = 0;
    maw.pull[3] = s;
    maw.front.visible = b > 0 && b < 1;
    if (s >= FOLD) {
      if (this.above.visible) this.swallowed = true;
      this.above.visible = false;
      maw.pull[1] = S.star.point * (1 - (s - FOLD) / S.hush);
    }
    if (s < HUSH) return;
    this.burst = true;
    this.novaT = 0;
    this.gone();
  }
  private nova(dt: number): void {
    const { pull } = this.maw, u = (this.novaT += dt) / S.nova;
    pull[1] = S.star.blast * (1 - smooth(0, 0.5, u)); // not-look: gone half way
    pull[2] = Math.max(0.001, outCubic(u) * mawLook.nova); // not-look: 0 would be no ring
    pull[3] += dt;
    if (u < 1) return;
    this.novaT = -1;
    this.mouth.visible = this.maw.back.visible = false;
  }
  /** its pictures and its solids leave the graphics card with it */
  private destroy(): void {
    this.maw.destroy();
    this.solid.destroy();
    this.target.destroy();
    this.picture.destroy(true);
  }
}
