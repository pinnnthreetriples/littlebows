// The strip of days in «ДНИ ПОДРЯД»: the seven days of the player's week, a medal each with its number under it (owner 2026-12-23: he
// likes it better than the ring of rubies). Played days are golden with a tick, a day with a gift shows the gift, the days ahead are dimmer.
// How a day comes (`enter`): the days before answer one after another, today's medal drops in and gets its tick, the gift bursts out of the
// light in the middle of the window (owner 2026-12-23: not from below); on the 7th the whole week shines first. Until today is played its
// medal and the picture tremble now and then.
// A missed day: the ticks fall off and the medals go out.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { cue } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { streakLook } from "../../design/parts/streak";
import { ease, palette } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { Emitter, salvo, sparks } from "../../fx/particles";
import { glow as softGlow, haloNight } from "../../fx/textures";
import { label, pic } from "../../ui/pixi/kit";
import { check } from "./parts";

const K = sheetsLook, W = streakLook.week;
const TAU = Math.PI * 2; // not-look: a full turn
export const DAYS = 7; // not-look: the server's week (streak.py)

export interface WeekDays {
  /** the number of the strip's first day */
  first: number;
  /** played days of the strip (0..7), today's with them */
  lit: number;
  /** today's is the last of `lit`: it drops in as the window opens */
  fresh: boolean;
  lost: boolean;
  /** the small picture of what the strip's day `i` (0..6) gives */
  gift: (i: number) => Container;
}
interface Cell { node: Container; medal: Container; tick: Sprite; glow: Sprite }

export class WeekStrip extends Container {
  private cells: Cell[] = [];
  private halo = new Sprite(haloNight());
  private light = new Emitter(true);
  private last = 0;
  private haloK: number;
  /** the strip's day that trembles now (-1: none) and the picture that does it too */
  private shaky = -1;
  private lies: number;
  constructor(private days: WeekDays, w: number, private stand: Container, private art: Container) {
    super({ label: "week" });
    this.lies = art.rotation;
    this.halo.anchor.set(0.5);
    this.haloK = W.halo.size / this.halo.texture.width;
    const step = w / DAYS, today = this.today;
    this.halo.position.set(step * (today + 0.5) - w / 2, W.y);
    this.addChild(this.halo);
    for (let i = 0; i < DAYS; i++) this.cells.push(this.cell(i, step * (i + 0.5) - w / 2, Math.min(1, step / W.pitch)));
    this.addChild(this.light);
  }
  /** the strip's day that is played today, or the one that waits for it */
  private get today(): number {
    return Math.min(DAYS - 1, this.days.lit - (this.days.fresh ? 1 : 0));
  }
  private cell(i: number, x: number, k: number): Cell {
    const { lit, first, gift: giftOf } = this.days, done = i < lit, now = i === this.today;
    const node = new Container({ label: `day${first + i}` }), medal = new Container(), glow = new Sprite(softGlow()), tick = check(W.check.size);
    medal.addChild(pic("cx_base", now ? W.today : W.size), giftOf(i));
    glow.anchor.set(0.5);
    glow.blendMode = "add";
    glow.tint = palette.gold3;
    glow.width = glow.height = W.glow;
    glow.alpha = 0;
    tick.position.set(W.check.x, W.check.y);
    tick.visible = done;
    const n = label(String(first + i), now ? "hot" : "line", { align: "center" });
    n.position.set(0, W.numY);
    node.position.set(x, W.y);
    node.scale.set(k);
    if (!done && !now) node.alpha = W.ahead;
    node.addChild(medal, glow, tick, n);
    this.addChild(node);
    return { node, medal, tick, glow };
  }
  /** its life (`t`: seconds): today's light breathes, the gift that waits for today's play trembles now and then */
  tick(t: number): void {
    const dt = Math.min(W.longest, Math.max(0, t - this.last)), S = W.tremble;
    this.last = t;
    this.light.step(dt * 1000); // not-look: seconds to milliseconds
    this.halo.scale.set(this.haloK * (1 + W.halo.amp * Math.sin((t / W.halo.period) * TAU)));
    if (this.shaky < 0) return;
    const u = (t % S.period) / S.lasts, a = u < 1 ? Math.sin(u * S.beats * TAU) * S.deg * D2R * (1 - u) : 0;
    this.cells[this.shaky].medal.rotation = a * S.medal;
    this.art.rotation = this.lies + a;
  }

  /** the medal of day `i` hops and flashes */
  private hop(tl: gsap.core.Timeline, i: number, at: number): void {
    const { medal, glow } = this.cells[i], H = W.hop;
    tl.to(medal, { y: -H.up, duration: H.rise, ease: ease.out }, at);
    tl.to(medal, { y: 0, duration: H.fall, ease: H.settle }, at + H.rise);
    tl.fromTo(glow, { alpha: H.flash }, { alpha: 0, duration: H.rise + H.fall, ease: ease.out, immediateRender: false }, at);
  }
  /** The day comes; `rays`: the light behind its gift. */
  enter(rays: Container, raysAlpha: number): gsap.core.Timeline {
    const tl = gsap.timeline(), E = W.enter, { lit, fresh, lost } = this.days, { stand, cells } = this;
    if (lost) {
      this.fallOff(tl);
      return tl;
    }
    if (!fresh) {
      if (lit) this.shaky = this.today;
      return tl;
    }
    const i = lit - 1, { node, medal, tick, glow } = cells[i], whole = lit === DAYS, k = tick.scale.x;
    for (let d = 0; d < i; d++) this.hop(tl, d, E.at + d * E.step);
    const drop = E.at + i * E.step, hit = drop + E.drop;
    // today's medal drops in from before the eyes, then its tick is stamped
    this.setChildIndex(node, this.children.length - 1);
    tl.fromTo(medal.scale, { x: E.from, y: E.from }, { ...K.rest, duration: E.drop, ease: ease.in }, drop);
    tl.fromTo(medal, { alpha: 0 }, { alpha: 1, duration: E.drop * 0.5 }, drop);
    tl.fromTo(glow, { alpha: 1 }, { alpha: 0, duration: E.shine, ease: ease.out, immediateRender: false }, hit);
    tl.fromTo(tick.scale, { x: 0, y: 0 }, { x: k, y: k, duration: E.tick, ease: ease.popStrong }, hit);
    cue(tl, whole ? "take" : "stamp", hit);
    tl.add(() => {
      sparks(this.light, node.x, node.y, E.sparks);
      haptic(whole ? "win" : "press");
    }, hit);
    if (whole) {
      // the week is closed: every medal at once, from today's back to the first
      for (let d = i - 1; d >= 0; d--) this.hop(tl, d, hit + E.after + (i - d) * E.wave);
    }
    // the gift comes out of the light in its own place, as soon as the window stands (owner 2026-12-23: after the medals it was too long, with the window nobody saw it)
    tl.set(stand, { alpha: 0 }, 0);
    tl.to(stand, { alpha: 1, duration: E.leap * E.shown }, E.gift);
    tl.fromTo(stand.scale, { x: E.small, y: E.small }, { ...K.rest, duration: E.leap, ease: E.grow, immediateRender: false }, E.gift);
    tl.fromTo(stand, { rotation: E.turn * D2R }, { rotation: 0, duration: E.leap, ease: E.grow, immediateRender: false }, E.gift);
    tl.fromTo(rays, { alpha: 0 }, { alpha: raysAlpha, duration: E.leap, ease: ease.out }, E.gift);
    tl.add(() => {
      const at = this.toLocal(stand.getGlobalPosition());
      salvo(this.light, at.x, at.y, E.burst, palette.gold3, "sk_streak");
    }, E.gift + E.leap * 0.5);
    return tl;
  }
  /** a missed day: the ticks of the lost ones fall off one by one */
  private fallOff(tl: gsap.core.Timeline): void {
    const L = W.lost;
    for (let d = 0; d < L.n; d++) {
      const { tick, medal, glow } = this.cells[d], at = L.at + d * L.step;
      tick.visible = true;
      glow.visible = false;
      tl.to(medal, { rotation: L.nod * D2R, duration: L.duration * 0.5, yoyo: true, repeat: 1, ease: ease.inOut }, at);
      tl.to(tick, { y: L.fall, rotation: L.turn * D2R, duration: L.duration, ease: ease.in }, at);
      tl.to(tick, { alpha: 0, duration: L.duration * L.fade }, at + L.duration * (1 - L.fade));
    }
  }
}
