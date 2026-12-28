// The crystal ball a won video is born from: it lights up in the middle of the dark hall, the clappers of the line leap out of their places and whirl into it one after another; with each it is bigger, its sky
// turns faster and it shines more. It holds its breath, trembles, cracks with light, and bursts: what comes out of it is the curtain's (one video) or the cards' (several: it throws them out one after another first).
// Its sky and its glass: tools/make-gala.py; its rim is the watch's gold.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { galaLook } from "../../../design/parts/reelsGala";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, lerp, outBack, smooth, TAU } from "../../../fx/curves";
import { fly, scaled } from "../../../fx/particles";
import { haptic } from "../../../core/telegram";
import { blink, middle, spr, whiteLight } from "../parts";
import type { Cell } from "../reel";
import { accent } from "../sound";
import { Rim } from "../windRim";
import type { HallHost } from "./hall";

const O = galaLook.orb, F = O.fly, H = O.hush, P = H.pull, T = F.tail, K = O.got, MID = reelsLook.stage.w / 2, NEVER = Infinity;

/** a clapper of the line: where it stood, how far its tail's last light is; it is in the ball */
interface Clapper { s: Sprite; x: number; y: number; lx: number; ly: number; way: number; in: boolean }

export class Orb {
  readonly body = new Container({ label: "galaOrb" });
  readonly shine = new Container({ label: "galaOrbShine" });
  private readonly ball = new Container();
  private readonly sky = spr("rl_go_sky");
  private readonly echo = spr("rl_go_sky");
  private readonly rim = new Rim();
  private readonly crack = spr("rl_vd_burst");
  private readonly core = middle(whiteLight());
  private readonly glare = middle(whiteLight());
  private readonly clappers: Clapper[];
  private cells: readonly Cell[] = [];
  private n = 0;
  private x: number = MID;
  private y = 0;
  private k = 1;
  /** s since: it began; the last clapper is in it (then it holds its breath) */
  private t = NEVER;
  private full = NEVER;
  private spin = 0;
  private pull = 0;
  private gotT = NEVER;
  /** it throws videos: how many are to come, how many have gone; s since the last one */
  private many = 0;
  private thrown = 0;
  private threwT = NEVER;
  /** how far the lamps are out, how far it is on its way, for the hall */
  get hush(): number {
    return this.full < NEVER && !this.thrown ? smooth(0, H.s, this.full) : 0;
  }
  /** `burst`: it is no more; `ready`: it may throw */
  constructor(private readonly h: HallHost, private readonly burst: () => void) {
    this.crack.blendMode = this.core.blendMode = this.glare.blendMode = "add";
    this.ball.addChild(this.sky, this.echo, spr("rl_go_glass"), this.rim);
    this.clappers = Array.from({ length: O.most }, () => ({ s: blink("rl_video"), x: 0, y: 0, lx: 0, ly: 0, way: 0, in: false }));
    this.body.addChild(this.ball, ...this.clappers.map((c) => c.s));
    this.shine.addChild(this.core, this.crack, this.glare);
    this.rim.scale.set(O.rimK);
    this.crack.tint = galaLook.hues.videos.hoop;
    this.body.eventMode = this.shine.eventMode = "none";
    this.stop();
  }
  get on(): boolean {
    return this.t < NEVER;
  }
  place(x: number, y: number, k: number): void {
    this.x = x;
    this.y = y;
    this.k = k;
  }
  /** The winning clappers go into it; `many`: how many videos it throws out one after another before it bursts (0: it bursts at once). */
  begin(cells: readonly Cell[], many = 0): void {
    this.cells = cells;
    this.n = Math.min(cells.length, O.most);
    this.many = many;
    this.thrown = this.t = this.spin = this.pull = 0;
    this.full = this.gotT = this.threwT = NEVER;
    for (let i = 0; i < O.most; i++) {
      const c = this.clappers[i], from = cells[i] as Cell | undefined;
      c.s.visible = !!from;
      c.in = !from;
      c.way = 0;
      if (!from) continue;
      c.x = c.lx = from.x;
      c.y = c.ly = from.y;
      from.hide();
    }
    for (let i = O.most; i < cells.length; i++) cells[i].hide();
    this.body.visible = this.shine.visible = true;
    this.step(0);
  }
  /** a video has been thrown out of it */
  threw(): void {
    this.thrown++;
    this.threwT = 0;
  }
  /** when it has held its breath: it throws them now, or has burst */
  get ready(): boolean {
    return this.full < NEVER && this.full >= H.s;
  }
  stop(): void {
    this.t = this.full = NEVER;
    this.body.visible = this.shine.visible = false;
    for (const c of this.clappers) c.s.visible = false;
  }
  /** it bursts: glass, cards and stars fly */
  blast(): void {
    fly(this.h.sparks, winLook.streak, this.x, this.y, O.shards.n);
    fly(this.h.coins, O.shards, this.x, this.y, O.shards.n);
    this.stop();
    this.burst();
  }

  step(dt: number): void {
    if (this.t === NEVER) return;
    this.t += dt;
    this.gotT += dt;
    this.threwT += dt;
    this.full += dt;
    let come = 0, inside = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.clappers[i];
      if (!c.in) this.whirl(c, i);
      if (c.in) inside++;
      const s = this.t - this.at(i) - F.s;
      come += s > 0 ? outBack(s / K.s, K.over) / this.n : 0;
    }
    if (inside === this.n && this.full === NEVER) {
      this.full = 0;
      accent("breath");
    }
    if (this.ready && !this.many) return this.blast();
    this.stand(dt, come);
  }
  /** when the clapper `i` sets off */
  private at(i: number): number {
    return F.at + i * F.lag[this.n > 4 ? 1 : 0]; // not-look: more than one line of them
  }
  /** a clapper on its way: it leaps where it stood, then goes round the ball, nearer and nearer, smaller and smaller */
  private whirl(c: Clapper, i: number): void {
    const { s } = c, t = this.t - this.at(i), u = clamp01(t / F.s), go = u ** F.pow, dx = c.x - this.x, dy = c.y - this.y, r = Math.hypot(dx, dy) * (1 - go), a = Math.atan2(dy, dx) + F.turn * go, pop = F.pop * hump((this.t - i * 0.03) / F.popS); // not-look: they wake one after another
    if (u >= 1) return this.got(c);
    s.position.set(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r);
    s.scale.set(lerp(F.k, F.end, go) * (1 + pop));
    s.rotation = F.spin * go;
    if (u <= 0) return;
    const mx = s.x - c.lx, my = s.y - c.ly, way = Math.hypot(mx, my) || 1;
    c.lx = s.x;
    c.ly = s.y;
    c.way += way;
    if (c.way < T.step) return;
    c.way = 0;
    this.h.sparks.add({ art: "rl_fm_streak", x: s.x, y: s.y, vx: (mx / way) * T.v, vy: (my / way) * T.v, g: 0, size: T.size, life: T.life, fade: T.fade, alpha: T.a, align: true, tint: galaLook.hues.videos.hoop });
  }
  private got(c: Clapper): void {
    c.in = true;
    c.s.visible = false;
    this.gotT = 0;
    accent("lock");
    haptic("press");
    fly(this.h.sparks, winLook.streak, this.x, this.y, K.streaks);
    this.h.quake(K.quake);
    this.h.lamps(K.lamps);
  }
  private stand(dt: number, come: number): void {
    const { ball, sky, echo, rim, crack, core, glare, x, y } = this, S = O.sky, B = O.born, held = this.full < NEVER ? clamp01(this.full / H.s) : 0, calm = this.thrown ? 0 : held, hot = Math.max(clamp01(come) * 0.6, held); // not-look: a clapper's share of its heat
    const left = this.many ? lerp(1, O.throw.end, this.thrown / this.many) : 1, give = O.throw.give * hump(this.threwT / O.throw.s), hit = K.flash * (1 - clamp01(this.gotT / K.flashS)) ** 2;
    const size = lerp(B.k, 1, come) * outBack((this.t - B.at) / B.s, B.over) * left * (1 + give + H.swell * bell(calm * 0.75) - H.draw * smooth(0.75, 1, calm)); // not-look: it swells first, then draws itself in
    const amp = H.shake * calm * calm, dx = amp * Math.sin(this.t * H.hz[0]), dy = amp * Math.sin(this.t * H.hz[1]);
    ball.visible = this.t > B.at;
    ball.position.set(x + dx, y + dy);
    ball.scale.set(Math.max(0, size) * this.k);
    this.spin += lerp(S.spin[0], S.spin[1], hot) * dt * TAU;
    sky.rotation = this.spin;
    echo.rotation = this.spin * S.echoSpin;
    echo.scale.set(S.echoK);
    echo.alpha = S.echo * (0.5 + hot / 2); // not-look: half of it at least
    rim.rotation -= lerp(O.rim[0], O.rim[1], hot) * dt * TAU;
    glare.position.copyFrom(ball.position);
    glare.scale.set(ball.scale.x * 4); // not-look: over all of it
    glare.alpha = Math.min(1, hit + give * 3); // not-look: a flash of each throw
    glare.visible = glare.alpha > galaLook.few;
    const light = this.thrown ? 0.7 : held; // not-look: it is open while it throws
    crack.visible = core.visible = light > 0;
    if (!crack.visible) return;
    crack.position.copyFrom(ball.position);
    crack.scale.set(lerp(H.crack.k[0], H.crack.k[1], light) * left * this.k);
    crack.rotation += H.crack.turn * dt;
    crack.alpha = H.crack.a * light;
    core.position.copyFrom(ball.position);
    core.scale.set(lerp(H.core.k[0], H.core.k[1], light * light) * left * this.k);
    core.alpha = H.core.a * light;
    if (!this.thrown) this.draw(dt);
  }
  /** light is drawn into it from all sides */
  private draw(dt: number): void {
    for (this.pull -= dt; this.pull <= 0; this.pull += (P.every * 100) / scaled(100)) { // not-look: as many as this phone draws of a hundred
      const a = Math.random() * TAU, r = P.r * lerp(0.7, 1, Math.random()), c = Math.cos(a), s = Math.sin(a); // not-look: they come from not one ring
      this.h.sparks.add({ art: "rl_fm_streak", x: this.x + c * r, y: this.y + s * r, vx: (-c * r) / P.life, vy: (-s * r) / P.life, g: 0, size: P.size, life: P.life, fade: P.fade, align: true });
    }
  }
  /** the places the clappers left are filled again */
  give(): void {
    for (const c of this.cells) c.seen();
    this.cells = [];
  }
}
