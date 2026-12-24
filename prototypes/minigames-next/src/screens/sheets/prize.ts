// The windows of the home's two saving cards (scenes/homeMore.ts, owner 2026-12-22): «СУПЕР-ПРИЗ», 50 videos as a gift, and
// «ПОЛНЫЙ ДОСТУП», the link to the 100 GB archive. One picture in layers, what the player gets in big letters, one line, one
// button: «КРУТИТЬ» while the stars are being spent, «ЗАБРАТЬ» once the goal is reached (the server gives the gift, once), then the
// way to what was given: the chat with the bot, the archive. The screen behind is dimmed lightly.
// Nothing is made in the frame it opens (docs/CODE-RULES.md): the home makes both windows while it rests (`prizesAhead`) and
// they are kept between openings; one is made anew only when what it says changed (the stars left, its state) or the screen its size.
import { Container, Sprite } from "pixi.js";
import { aheadAtRest, drawAhead, type Step } from "../../core/ahead";
import { warm } from "../../core/assets";
import { probeHook } from "../../core/probe";
import { layout } from "../../core/viewport";
import { homeLook } from "../../design/parts/home";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { D2R } from "../../fx/curves";
import { haloNight, rays } from "../../fx/textures";
import { ChestRig } from "../../games/chest/rig";
import type { PrizeKind } from "../../scenes/homeMore";
import type { GiftState } from "../../services/api";
import { giftOf, giftsSpent, onWallet, refresh, takeGift, telegramOnly } from "../../services/game";
import { sfx } from "../../core/sound";
import { closeApp, haptic, openPage } from "../../core/telegram";
import { notice, noticeError } from "../../ui/notice";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { Sheet, stopTree } from "./base";
import { tk } from "./flows";
import { glintMark, richLine } from "./parts";
import { openTelegramOnly } from "./telegramOnly";

const K = sheetsLook, Y = sheetsLateLook.prize, B = K.layout.border;
const KINDS = ["super", "full"] as const;
const TAU = Math.PI * 2; // not-look: a full turn
const wave = (t: number, period: number, lag = 0): number => Math.sin(((t + lag) / period) * TAU);
type Tick = (t: number) => void;

/** «СУПЕР-ПРИЗ»: the game's own chest, open, its videos and coins flying */
function chestHero(ticks: Tick[]): Container {
  const c = new ChestRig(Y.chest.size);
  c.s.open = true;
  c.s.born = Y.chest.born;
  c.y = Y.chest.y;
  let was = 0;
  ticks.push((t) => {
    // the clock ran on while the window was shut: the chest goes on from where it stood
    const dt = was ? Math.min(Y.chest.maxDt, t - was) : 0;
    was = t;
    c.update(dt * 1000, t * 1000);
  });
  return c;
}

/** «ПОЛНЫЙ ДОСТУП»: a fan of videos under the card's lock; the lock stands open once the stars are saved */
function archiveHero(ticks: Tick[], ready: boolean): Container {
  const node = new Container({ label: "archive" }), F = Y.fan, L = homeLook.more.lock, I = homeLook.more.head.icon;
  F.at.forEach(([x, y, w, deg], i) => {
    const v = pic("ic_video", w);
    v.position.set(x, y);
    node.addChild(v);
    ticks.push((t) => {
      const u = wave(t, F.period, i * F.lag);
      v.y = y - F.rise * u;
      v.rotation = (deg + F.sway * u) * D2R;
    });
  });
  const lock = new Container({ label: "lock" });
  const shackle = pic("lk_shackle", L.shackle.w, 0.5, 1), body = pic("lk_body", L.body.w, 0, 0), hole = pic("lk_hole", L.hole.w);
  const foot = L.shackle.y + shackle.height;
  shackle.position.set(L.shackle.x + L.shackle.w / 2 + (ready ? Y.lock.open.x : 0), foot + (ready ? Y.lock.open.y : 0));
  shackle.rotation = ready ? Y.lock.open.deg * D2R : 0;
  body.position.set(L.body.x, L.body.y);
  hole.position.set(L.hole.x + L.hole.w / 2, L.hole.y + hole.height / 2);
  lock.addChild(shackle, body, hole);
  lock.pivot.set(I.w / 2, I.h * L.rock.pivotY);
  lock.scale.set(Y.lock.k);
  lock.position.set(0, Y.lock.y);
  node.addChild(lock);
  const hw = hole.scale.x;
  ticks.push((t) => {
    lock.rotation = L.rock.deg * D2R * wave(t, L.rock.period);
    hole.scale.set(hw * (1 + L.hole.amp * wave(t, L.hole.period)));
  });
  return node;
}

/** what a window says: the gift's state, the stars left to its goal, the videos it gives */
interface Now { state: GiftState; left: number; count: number }

/** One window's lines, made once and shown by every sheet that opens it. */
class Lines {
  readonly rows: Container[] = [];
  h = 0;
  onGo: (() => void) | null = null;
  private ys: number[] = [];
  private ticks: Tick[] = [];
  constructor(private kind: PrizeKind, readonly now: Now, readonly key: string) {}

  /** the line in its parts: the picture, the big words, the line under them, the button; each a step of its own */
  steps(s: Sheet): Step[] {
    const { kind } = this, { state, left: n, count: v } = this.now, cx = s.bw / 2, cw = s.inner;
    const put = (c: Container): void => void this.rows.push(c);
    let big: Sticker, line: ReturnType<typeof richLine>, cta: LampButton;
    return [
      () => put((big = new Sticker({ text: tk(`prize.${kind}.big`, { v }), role: "big", fit: cw * Y.big.fit }))),
      () => {
        // the words between asterisks are the gold ones
        const parts = tk(`prize.${kind}.${state}`, { n, v }).split("*");
        line = richLine(parts.map((p, i) => [p, i % 2 === 1] as const), cw);
        put(line.node);
      },
      () => {
        const act = state === "ready" ? "take" : "open";
        const words = state === "save" ? { full: tk("wheel.spin"), short: undefined } : { full: tk(`prize.${kind}.${act}`), short: tk(`prize.${kind}.${act}.short`) };
        cta = new LampButton(words.full, s.ctaW(Y.cta.w), { short: words.short, onTap: () => this.onGo?.() });
        this.ticks.push((t) => cta.update(t));
        put(cta);
      },
      () => {
        const hero = new Container({ label: "prizeHero" });
        const fan = new Sprite(rays("g1", "gold3", 0.5)); // not-look: the home's own ray picture (scenes/home.ts), on the card already
        fan.anchor.set(0.5);
        fan.blendMode = "add";
        fan.alpha = Y.rays.alpha;
        fan.width = fan.height = Y.rays.size;
        const halo = new Sprite(haloNight());
        halo.anchor.set(0.5);
        const hk = Y.halo.size / halo.texture.width;
        this.ticks.push((t) => {
          fan.rotation = (t / Y.rays.spin) * TAU;
          halo.scale.set(hk * (Y.halo.base + Y.halo.amp * wave(t, Y.halo.period)));
        });
        hero.addChild(fan, halo, kind === "super" ? chestHero(this.ticks) : archiveHero(this.ticks, state !== "save"));
        for (const g of Y.glints) {
          const m = glintMark(g.size, g.lag);
          m.position.set(cw * g.x, Y.h * g.y);
          hero.addChild(m);
          this.ticks.push(m.tick);
        }
        this.rows.unshift(hero);
        // the places: the picture gives up its height on a low screen, the words and the button keep theirs
        const under = Y.big.h + s.gap + line.h + s.gap + Y.cta.top + cta.h + Y.cta.bottom + B;
        const k = Math.max(Y.min, Math.min(1, (s.maxH - s.top - under) / Y.h));
        let y = s.top + Y.h * k;
        hero.scale.set(k);
        hero.position.set(cx, s.top + (Y.h * k) / 2);
        big.position.set(cx, y + Y.big.h / 2);
        y += Y.big.h + s.gap;
        line.node.position.set(B, y);
        y += line.h + s.gap + Y.cta.top;
        cta.position.set(cx, y + cta.h / 2);
        this.h = y + cta.h + Y.cta.bottom + B;
        this.ys = this.rows.map((r) => r.y);
      },
    ];
  }
  /** a sheet that closed while a line was still rising, or while the button was held, left them so */
  rest(): void {
    this.rows.forEach((r, i) => {
      r.alpha = 1;
      r.y = this.ys[i];
    });
    this.rows[this.rows.length - 1].scale.set(1); // not-look: the button's own size
  }
  tick = (t: number): void => {
    for (let i = 0; i < this.ticks.length; i++) this.ticks[i](t);
  };
  destroy(): void {
    this.ticks.length = 0;
    for (const r of this.rows) {
      stopTree(r); // a line may still wait for its turn to rise
      r.removeFromParent();
      r.destroy({ children: true });
    }
  }
}

const kept = new Map<PrizeKind, Lines>();
/** null: the owner has not set the gift up, it has no window */
function nowOf(kind: PrizeKind): Now | null {
  const g = giftOf(kind);
  return g && { state: g.state, left: g.state === "save" ? g.goal - giftsSpent() : 0, count: g.count };
}
const keyOf = (n: Now): string => `${n.state}:${n.left}:${n.count}:${layout().width}x${layout().height}`;
const opts = (kind: PrizeKind) => ({ title: tk(kind === "super" ? "home.superPrize" : "home.fullAccess"), tone: "legend", home: true, dim: K.layout.dim.light }) as const;

/** Both windows in small steps, put at the end of the queue `q` (the home runs them while it rests): what is made and still true stays. */
export function prizesAhead(q: Step[]): void {
  for (const kind of KINDS)
    q.push(() => {
      const now = nowOf(kind);
      if (!now) return;
      const key = keyOf(now);
      if (kept.get(kind)?.key === key || opened) return;
      const dry = Sheet.dry(opts(kind)), made = new Lines(kind, now, key), stand = new Container({ label: "prizeStand" });
      const draw = (i: number) => (): void => {
        made.tick(0);
        drawAhead(made.rows[i], stand);
      };
      q.unshift(...dry.frameSteps(), ...made.steps(dry), ...[0, 1, 2, 3].map(draw), () => {
        const frame = dry.frameSources();
        q.unshift(...frame.map((s) => () => warm([s])));
        stand.destroy();
        dry.drop();
        // a window may have been opened meanwhile: its lines are on the screen (they are made again once it is shut)
        if (opened || kept.get(kind)?.key === key) return made.destroy();
        kept.get(kind)?.destroy();
        kept.set(kind, made);
      });
    });
}
/** the windows made ahead are the ones a tap would open now (the opening check waits for it) */
export const prizesReady = (): boolean => KINDS.every((k) => {
  const now = nowOf(k);
  return !now || kept.get(k)?.key === keyOf(now);
});

probeHook("prizes", () => ({ made: prizesReady() }));

/** the windows on the screen, a falling one too (it may be opened again before it is gone): what is on them is not made anew */
let opened = 0;
/** the lines as the gift is now, made in one go when they were not made ahead */
function linesOf(kind: PrizeKind, now: Now, s: Sheet): Lines {
  const key = keyOf(now), have = kept.get(kind);
  if (have?.key === key) return have;
  have?.destroy();
  const made = new Lines(kind, now, key);
  kept.set(kind, made);
  for (const step of made.steps(s)) step();
  return made;
}

/** Resolves true when the player chose to spin. */
export async function openPrize(kind: PrizeKind): Promise<boolean> {
  const asked = nowOf(kind);
  if (!asked) return false;
  const s = await Sheet.open(opts(kind)), now = nowOf(kind) ?? asked;
  opened++;
  let m = linesOf(kind, now, s), spin = false, asking = false;
  /** the window says what the gift is now */
  const turn = (n: Now): void => {
    // the old lines leave the sheet before they are taken apart
    s.content.removeChildren();
    show(linesOf(kind, n, s));
    s.swap(m.h, m.rows);
  };
  /** the gift changed under the window: another one took it (closed before the answer came), the owner took it away */
  const follow = (): void => {
    if (asking || s.isClosed) return;
    const n = nowOf(kind);
    if (!n) s.close();
    else if (n.state !== m.now.state) turn(n);
  };
  /** the gift is given: the archive opens, the window says where it is */
  const take = async (): Promise<void> => {
    if (asking) return;
    asking = true;
    s.busy(true);
    try {
      const got = await takeGift(kind);
      if (s.isClosed) return notice("done", tk("prize.done"));
      haptic("win");
      sfx("money");
      turn(nowOf(kind)!);
      if (got.url) openPage(got.url);
    } catch (e) {
      // the gift stays: the button can be pressed again; the server may know more than the page (the goal was raised)
      noticeError(e);
      void refresh().catch(() => undefined);
    } finally {
      asking = false;
      if (!s.isClosed) s.busy(false);
    }
  };
  const go = (): void => {
    const gift = giftOf(kind);
    if (gift?.state === "ready") {
      if (!telegramOnly()) return void take();
      s.close();
      return void openTelegramOnly("wallet");
    }
    if (gift?.state === "taken" && gift.url) return openPage(gift.url);
    spin = gift?.state === "save";
    s.close();
    if (gift?.state === "taken") closeApp(); // the videos are in the chat
  };
  function show(lines: Lines): void {
    m = lines;
    m.onGo = go;
    m.rest();
  }
  show(m);
  s.content.addChild(...m.rows);
  s.keep(...m.rows);
  s.tick((t) => m.tick(t));
  s.present(m.h, m.rows);
  const off = onWallet(follow);
  await s.done;
  off();
  if (--opened === 0 && !prizesReady()) aheadAtRest(prizesAhead);
  return spin;
}
