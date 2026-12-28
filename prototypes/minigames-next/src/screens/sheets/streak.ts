// «ДНИ ПОДРЯД»: the bonus for days in a row (server: services/games/streak.py). One picture: the
// gift, its name in big letters, the strip of seven days (streakWeek.ts), one line under it, one button. It opens by itself after the day's
// first free play (scenes/homeGifts.ts `showGift`), made ahead while the wheel turns (`streakAhead`). The coupon has its clock under it: it burns
// in a day. The states without a gift are only in the demo so far (`?streak=4:play`, `lost`, `start`).
// «ЗАБРАТЬ» drops the window and its gift flies on (streakFlight.ts).
import { Container, Point, Sprite } from "pixi.js";
import { runAhead, drawAhead, type Step } from "../../core/ahead";
import { acquire, release, warm } from "../../core/assets";
import { onFrame } from "../../core/loop";
import { probeHook } from "../../core/probe";
import { soundFor } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { streakLook } from "../../design/parts/streak";
import { D2R, grey } from "../../fx/curves";
import { flare, glow as softGlow, haloNight, rays, ring, white } from "../../fx/textures";
import { couponLeft, type StreakGift } from "../../services/game";
import { time as clockText } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { capsule } from "../../ui/pixi/frames";
import { sourcesOf } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { Sheet } from "./base";
import { tk } from "./flows";
import { richLine } from "./parts";
import { glintMark } from "../../ui/pixi/glint";
import { Flight } from "./streakFlight";
import { giftName, giftOn, giftPic, type Gift, type Landing } from "./streakGift";
import { DAYS, WeekStrip } from "./streakWeek";

const K = sheetsLook, Y = streakLook, B = K.layout.border;
const TAU = Math.PI * 2; // not-look: a full turn
const DAY = 86400; // not-look: the coupon's day in seconds (the demo)
const wave = (t: number, period: number, lag = 0): number => Math.sin(((t + lag) / period) * TAU);

/** prize: today gave a gift; play: played yesterday, not yet today; start: no days yet; lost: a day was missed */
export type StreakState = "prize" | "play" | "start" | "lost";
/** `days` in a row so far (today is in them once it is played); `end`: when the coupon burns; `bigger`: the percent of a discount the player has that is
 *  bigger than the coupon: the shop takes that one first */
export interface Streak { days: number; state: StreakState; gift?: Gift; end?: number; bigger?: number }

/** The demo's `?streak=1` … `14`, `4:bigger`, `3:play`, `lost`, `start`. */
export function streakOf(ask: string): Streak {
  if (ask === "lost" || ask === "start") return { days: 0, state: ask };
  const [n, how] = ask.split(":"), days = Math.max(1, Math.floor(Number(n)) || 1);
  if (how === "play") return { days, state: "play" };
  const gift = giftOn(days);
  return { days, state: "prize", gift, ...(gift.kind === "coupon" ? how === "bigger" ? { bigger: 50 } : { end: performance.now() / 1000 + DAY } : {}) }; // not-look: milliseconds; the demo's discount
}

/** what the window says of the gift the server gave with a play */
const streakFrom = (g: StreakGift): Streak => ({ days: g.days, state: "prize", gift: { kind: g.kind, n: g.n }, end: g.end, bigger: g.bigger });

/** The window's lines: made in steps, ahead of its opening or in one go. */
class Lines {
  readonly rows: Container[] = [];
  readonly ticks: ((t: number) => void)[] = [];
  readonly hero = new Container({ label: "streakHero" });
  /** the gift in the middle, and its picture */
  readonly stand = new Container({ label: "stand" });
  readonly gift: Gift;
  readonly art: Container;
  week!: WeekStrip;
  private fan!: Sprite;
  private timer: Container | null = null;
  h = 0;
  onTap: (() => void) | null = null;
  constructor(readonly now: Streak, readonly key: string) {
    this.gift = now.gift ?? giftOn(now.days + 1);
    this.art = giftPic(this.gift, Y.hero.art.w * (now.gift ? 1 : Y.hero.art.sleepK));
  }
  /** the picture, the big words, the line, the button: each a step of its own */
  steps(s: Sheet): Step[] {
    const { days, state, gift } = this.now, cx = s.bw / 2, cw = s.inner, won = state === "prize";
    let big: Sticker, line: ReturnType<typeof richLine>, cta: LampButton;
    return [
      () => this.picture(cw),
      () => {
        const words = gift ? giftName(gift) : days ? tk("streak.big.days", { n: days }) : tk(state === "lost" ? "streak.big.lost" : "streak.big.start");
        this.rows.push((big = new Sticker({ text: words, role: "big", fit: cw * Y.big.fit })));
      },
      () => this.strip(cw),
      () => {
        line = richLine(this.said().split("*").map((p, i) => [p, i % 2 === 1] as const), cw);
        this.rows.push(line.node);
      },
      () => {
        cta = new LampButton(tk(won ? "streak.take" : "wheel.spin"), s.ctaW(Y.cta.w), { onTap: () => this.onTap?.() });
        this.ticks.push((t) => cta.update(t));
        this.rows.push(cta);
        // on a low screen the picture gives up its height, the words and the button keep theirs
        const under = Y.big.h + Y.week.h + line.h + s.gap * 3 + Y.cta.top + cta.h + Y.cta.bottom + B; // not-look: the gaps between the lines
        const k = Math.max(Y.hero.min, Math.min(1, cw / Y.hero.w, (s.maxH - s.top - under) / Y.hero.h));
        let y = s.top + Y.hero.h * k;
        this.hero.scale.set(k);
        this.hero.position.set(cx, s.top + (Y.hero.h * k) / 2);
        big.position.set(cx, y + Y.big.h / 2);
        y += Y.big.h + s.gap;
        this.week.position.set(cx, y);
        y += Y.week.h + s.gap;
        line.node.position.set(B, y);
        y += line.h + s.gap + Y.cta.top;
        cta.position.set(cx, y + cta.h / 2);
        this.h = y + cta.h + Y.cta.bottom + B;
      },
    ];
  }
  /** the gift the player goes to: asleep in the shade while it is far, awake on its day */
  private picture(cw: number): void {
    const { state, end } = this.now, won = state === "prize", H = Y.hero, { hero, stand, art, ticks } = this;
    const fan = new Sprite(rays("g1", "gold3", 0.5)), halo = new Sprite(haloNight()); // not-look: the home's own ray picture
    fan.anchor.set(0.5);
    fan.blendMode = "add";
    fan.alpha = won ? H.rays.alpha : 0;
    fan.width = fan.height = H.rays.size;
    halo.anchor.set(0.5);
    halo.alpha = state === "lost" ? H.halo.lost : H.halo.alpha;
    const lies = art.rotation, hk = H.halo.size / halo.texture.width;
    ticks.push((t) => {
      fan.rotation = (t / H.rays.spin) * TAU;
      halo.scale.set(hk * (1 + H.halo.amp * wave(t, H.halo.period)));
      if (won) art.rotation = lies + H.art.turn * wave(t, H.art.period, 1) * D2R;
      art.y = -H.art.rise * wave(t, H.art.period);
    });
    stand.position.y = won && end ? Y.coupon.y : H.art.y;
    stand.addChild(art);
    // asleep until today is played
    if (!won) art.tint = grey(H.art.asleep);
    this.fan = fan;
    hero.addChild(fan, halo, stand);
    if (state !== "lost") for (const g of H.glints) {
      const m = glintMark(g.size, g.lag);
      m.position.set(cw * g.x, H.h * g.y);
      hero.addChild(m);
      ticks.push(m.tick);
    }
    if (won && end) hero.addChild((this.timer = this.countdown(end)));
    this.rows.push(hero);
  }
  /** the coupon's clock under it: a stopwatch and the time to its end in a dark pill */
  private countdown(end: number): Container {
    const T = Y.coupon.timer, node = new Container({ label: "timer" }), watch = new Stopwatch(T.watch), clock = new DigitClock("num");
    const left = (): string => clockText(couponLeft(end));
    clock.text = left();
    const w = T.pad + T.padR + T.watch.size + T.gap + clock.span, pill = capsule(w, T.h);
    pill.position.set(-w / 2, -T.h / 2);
    watch.position.x = T.pad + (T.watch.size - w) / 2;
    clock.position.x = (w - clock.span) / 2 - T.padR;
    node.position.y = T.y;
    node.addChild(pill, watch, clock);
    this.ticks.push((t) => watch.tick(t), () => (clock.text = left()));
    return node;
  }
  /** the week the player is in */
  private strip(cw: number): void {
    const { days, state } = this.now, played = state === "prize", from = Math.floor((days - (played ? 1 : 0)) / DAYS) * DAYS;
    this.week = new WeekStrip({
      first: from + 1, lit: days - from, fresh: played, lost: state === "lost",
      gift: (i) => giftPic(giftOn(from + i + 1), Y.week.gift),
    }, cw, this.stand, this.art);
    this.ticks.push((t) => this.week.tick(t));
    this.rows.push(this.week);
  }
  /** how the day comes (streakWeek.ts) */
  enter(): gsap.core.Timeline {
    const tl = this.week.enter(this.fan, Y.hero.rays.alpha), T = Y.coupon.timer;
    if (this.timer) tl.fromTo(this.timer.scale, { x: 0, y: 0 }, { ...K.rest, duration: T.pop, ease: K.ease.pop }, T.at);
    return tl;
  }
  private said(): string {
    const { days, state, end, bigger } = this.now, next = giftOn(days + 1), gift = tk(`streak.next.${next.kind}`, { n: next.n });
    if (state === "prize") return bigger ? tk("streak.bigger", { n: bigger }) : tk(end ? "streak.coupon" : days === 1 ? "streak.first" : "streak.prize", { d: days, gift });
    if (state === "play") return tk("streak.play", { gift });
    return tk(state === "lost" ? "streak.lost" : "streak.start", { gift });
  }
  tick(t: number): void {
    for (let i = 0; i < this.ticks.length; i++) this.ticks[i](t);
  }
  destroy(): void {
    this.ticks.length = 0;
    for (const r of [...this.rows, this.stand]) if (!r.destroyed) r.destroy({ children: true });
  }
}

const opts = () => ({ title: tk("streak.title"), tone: "legend", home: true, dim: K.layout.dim.light }) as const;
const keyOf = (now: Streak): string => `${JSON.stringify(now)}:${Sheet.screen()}`;
/** the window made ahead for the gift that waits */
let ready: Lines | null = null;
/** gives up what is being made: the window opens before it is ready, or another gift has come */
let stopMaking: (() => void) | null = null;
/** which making is the last one asked for: its pictures may come after the window has opened without it */
let making = 0;
const AHEAD = "streakAhead";
/** the gifts' big pictures: on the graphics card from the making ahead (or the opening) until the gift is in its place, no longer */
const PICS = "streak";
let shows = 0;

/** The window of the gift `g` and the pictures of its flight, made while the wheel turns and the win window stands: a piece now and then
 *  (a turning wheel hides one late frame, not a row of them). */
export async function streakAhead(g: StreakGift): Promise<void> {
  stopMaking?.();
  const mine = ++making;
  await Promise.all([acquire("win", AHEAD, undefined, true), acquire(PICS, AHEAD, undefined, true)]);
  if (mine !== making) return;
  const now = streakFrom(g), made = new Lines(now, keyOf(now)), dry = Sheet.dry(opts()), stand = new Container({ label: "streakStand" });
  const draw = (i: number) => (): void => {
    made.tick(0);
    drawAhead(made.rows[i], stand);
  };
  const q: Step[] = [...dry.frameSteps(), ...made.steps(dry), ...[0, 1, 2, 3, 4].map(draw)]; // not-look: the five lines
  q.push(() => {
    const seen = new Set(dry.frameSources());
    for (const r of made.rows) sourcesOf(r, seen);
    q.push(...[...seen].map((s) => () => warm([s])));
    q.push(...[flare, ring, softGlow, white].map((f) => () => warm([f().source])));
    q.push(() => {
      stand.destroy();
      dry.drop();
      ready?.destroy();
      ready = made;
    });
  });
  let n = 0;
  await new Promise<void>((over) => {
    const stop = onFrame(() => {
      if (++n % 8) return; // not-look: frames between two pieces
      if (!runAhead(q, 0)) return;
      stop();
      stopMaking = null;
      over();
    });
    stopMaking = () => {
      stop();
      stopMaking = null;
      made.destroy();
      dry.drop();
      stand.destroy();
      over();
    };
  });
}
probeHook("streak", () => ({ made: ready !== null }));
/** The home is left while its gift still waits: nothing more is made under the other scene, and the pictures go off the card (the home
 *  asks for the window again when the player is back). */
export function streakAway(): void {
  making++;
  stopMaking?.();
  release(PICS, AHEAD, true);
}

/** Opens the window of the gift the server gave; resolves when the gift is in its place. */
export const openGift = (g: StreakGift, land: Landing): Promise<boolean> => openStreak(streakFrom(g), land);

/** Resolves true when the player chose to spin; a gift is in its place by then. */
export async function openStreak(now: Streak, land: Landing): Promise<boolean> {
  const id = `streak-${++shows}`;
  await acquire(PICS, id, undefined, true);
  release(PICS, AHEAD);
  try {
    soundFor("streak", true);
    return await openWindow(now, land);
  } finally {
    release(PICS, id, true);
    soundFor("", true);
  }
}
async function openWindow(now: Streak, land: Landing): Promise<boolean> {
  const s = await Sheet.open(opts()), won = now.state === "prize", key = keyOf(now);
  making++;
  release("win", AHEAD);
  stopMaking?.();
  const m = ready?.key === key ? ready : new Lines(now, key);
  if (m !== ready) {
    ready?.destroy();
    for (const step of m.steps(s)) step();
  }
  ready = null;
  const { gift, stand, art, hero } = m;
  let go = false, enter: gsap.core.Timeline | null = null, flown: Promise<void> | null = null;
  const wide = Y.hero.art.w * hero.scale.x; // read now: after the sheet is closed its lines are gone
  const fly = async (from: Point): Promise<void> => {
    const show = new Flight(gift, from, wide, land);
    try {
      await show.play();
    } catch (e) {
      console.error(e);
      show.drop();
      land.landed(gift);
    }
  };
  m.onTap = () => {
    if (flown) return;
    if (won) {
      // «ЗАБРАТЬ»: the window falls, its gift goes on over the screen
      haptic("press");
      enter?.progress(1, true);
      flown = fly(art.getGlobalPosition());
      stand.visible = false;
    } else go = true;
    s.close();
  };
  s.content.addChild(...m.rows);
  s.tick((t) => m.tick(t));
  s.present(m.h, m.rows);
  if (!s.isClosed) s.loop((enter = m.enter())); // (closed: another sheet took its place before it came up)
  await s.done;
  // closed by the cross: the gift is the player's all the same (the server gave it with the play)
  if (won && !flown) land.landed(gift);
  else await flown;
  return go;
}
