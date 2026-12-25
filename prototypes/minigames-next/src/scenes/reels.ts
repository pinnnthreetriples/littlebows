// «БАРАБАНЫ»: the slot. The scene holds what is round the theatre (the page's colour, the way back) and its life: the theatre is built,
// with every window it can open, before the scene comes in, and is taken down with its pictures when the player goes. The theatre itself
// is games/reels/stage.ts, how it is played games/reels/machine.ts, every number of the look design/parts/reels.ts.
import { Container, Sprite, Texture } from "pixi.js";
import { drawAhead, runAhead, type Step } from "../core/ahead";
import { acquire, addLazyBundles, drop, park, warm } from "../core/assets";
import { dropLater, fetchLater, putLater, sizeLater } from "../core/later";
import type { Layout } from "../core/layout";
import { nextFrame, onFrame, quietFor, setIdle } from "../core/loop";
import { back, go, navBusy, popOverlay, pushOverlay, register, top, type Scene, type Show } from "../core/nav";
import { probeHook } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import { LATER_SHEETS } from "../design/art";
import { ease, time } from "../design/tokens";
import { reelsLook } from "../design/parts/reels";
import { couponLook } from "../design/parts/reelsCoupon";
import { shellLook } from "../design/parts/shell";
import { topLook } from "../design/parts/reelsTop";
import { uiLook } from "../design/parts/ui";
import { demoPeek, dropPieces, loadPiece } from "../games/chest/peek";
import { Acts } from "../games/reels/acts";
import { Film } from "../games/reels/film";
import { lightAhead } from "../games/reels/win/lights";
import { Machine } from "../games/reels/machine";
import { dropParts } from "../games/reels/parts";
import { rehearsal } from "../games/reels/rehearsal";
import { openShop, openTopup } from "../screens/sheets";
import { ApiError, DEMO, dev } from "../services/api";
import { demoTry, getWallet, onWallet } from "../services/game";
import { REELS_START, reelsCaught, reelsKeep, reelsPaid, reelsPlay, reelsSeen, reelsSold, reelsWaits, reelsWant } from "../services/reels";
import { noticeError } from "../ui/notice";
import { backArrow } from "../ui/pixi/back";
import { pic } from "../ui/pixi/kit";

const ID = "reels", S = reelsLook.stage, STAGED = "reelsSale";
/** how many different videos the window shows in turn, with the dull one */
const PIECES = 3;
/** the demo's piece that is not shown here: a figure in brown light, the reels are all gold and purple */
const DULL = 1;
/** what one frame of the making gives to it, ms: the home still moves under it */
const SLICE = 6; // not-look: a share of the 16.7 ms frame
/** what a frame of the resting reels gives to the rehearsal, ms */
const REHEARSE = 2; // not-look: a share of the 16.7 ms frame
/** the pictures of the rare shows go to the graphics card once the way in is over, s; if they did not come, they are asked for again after `again` s */
const LATER = { rest: 1.8, again: 2 }; // not-look: the network's times
/** the page's colour reaches so far over the screen's edge, units: it shakes with the theatre */
const BLEED = 90; // not-look: more than the strongest blow moves it
/** ms the tickets' window that a press on the emerald has opened hears no finger, and again after each tap in that time: who taps on buys nothing by it */
const DEAF = 600; // not-look: longer than the pause that opens it

/** What a video of the discount costs without it, in attempts (the owner's price; the server will say its own), and the demo's purchase: they are taken out of its
 *  wallet; false: there are too few. */
const VIDEO = 3;
async function inTries(price: number): Promise<boolean> {
  if (getWallet().tries < price) return false;
  for (let i = 0; i < price; i++) demoTry();
  return true;
}

class Reels implements Scene {
  id = ID;
  root = new Container({ label: ID });
  private acts!: Acts;
  private machine!: Machine;
  /** the page's colour round the reels, in the theatre: over them, under them, at both sides */
  private ground!: Sprite[];
  /** the way back, in the theatre too (it shares a batch with what flies there), and where it stands on the screen: no blow moves it */
  private arrow!: ReturnType<typeof backArrow>;
  /** what keeps it there: its own scale is the press of the finger */
  private perch!: Container;
  /** the light on it as a won coupon flies in (in the arrow's own batch: the clockwork of the next spin may be on already) */
  private glint!: Sprite;
  private glintK = 1;
  private arrowX = 0;
  private arrowY = 0;
  private built = false;
  /** the theatre is as wide as the screen; what of the page's colour over and under it is drawn: nothing where the arch and the console hide it */
  private narrow = false;
  private readonly seen = [true, true];
  /** the home under the game has given the GPU back */
  private alone = false;
  private s = 1;
  private stops: (() => void)[] = [];
  /** the pictures of the rare shows are here and drawn once */
  private made = false;
  /** a spin already waits for them */
  private hurry: (() => void) | null = null;
  /** s the screen has been drawn: they come after `LATER.rest` */
  private rested = 0;
  /** a press on the emerald has asked for the tickets' window; until when no finger is heard once it stands (`DEAF`) */
  private asked = false;
  private deaf = 0;
  /** a prize waits for the finger: neither the arrow nor Telegram's Back leads away from it */
  private kept = false;
  private scenery: Promise<void> = Promise.resolve();
  /** what is left of the rehearsal */
  private played: Step[] = [];

  async prepare(): Promise<void> {
    await addLazyBundles();
    await acquire("reels", ID, undefined, true);
    this.tearDown();
    sizeLater(LATER_SHEETS);
    this.fit(layout());
    // the window's moments: until the server sends the video's own piece, the reels' own pictures, as the players see them; `&peek`: the drawn ones of the demo (never in the bot's build)
    const pieces = import.meta.env.MODE !== "bot" && demoPeek() ? (await Promise.all((await import("../lab/peekDemo")).demoPeeks(PIECES).filter((_, i) => i !== DULL).map(loadPiece))).filter((p) => p !== null) : [];
    const q = [...lightAhead(), ...Film.ahead(), () => this.build()];
    while (!runAhead(q, SLICE)) await nextFrame();
    this.machine.stage.film.load(pieces);
    const { made, played } = rehearsal(), more = [...this.machine.stage.steps(), ...made];
    this.played = played;
    while (!runAhead(more, SLICE)) await nextFrame();
    this.place(layout());
    const { wind, spin, tense, magic, win, tally, tickets, life, root } = this.machine.stage;
    await this.warm([wind.words, spin.behind, spin.over, spin.glare, spin.air, magic.body, tense.frame, tense.glare, win.ground, win.dark, win.under, win.mid, win.over, tally.body, tally.shine, tickets.body, tickets.shine, life.shine]);
    // and what stands there from the first frame: that frame sends nothing
    const stand = new Container();
    drawAhead(root, stand);
    this.root.addChild(root);
    await nextFrame();
    stand.destroy();
  }
  /** The pictures of the big win, the video, the discount and the gears come once the reels stand: the way in does not wait for them.
   *  A spin that needs them runs its reels until they are here (`Machine`). */
  private async bring(): Promise<void> {
    const { machine } = this, gone = (): boolean => !this.built || this.machine !== machine;
    this.rested = 0;
    const rest = new Promise<void>((done) => (this.hurry = done));
    while (!(await fetchLater(LATER_SHEETS).then(() => true, () => false))) {
      await new Promise((done) => setTimeout(done, LATER.again * 1000));
      if (gone()) return;
    }
    await rest;
    for (const name of LATER_SHEETS) {
      await nextFrame();
      if (gone()) return;
      warm([putLater(name)]);
    }
    const { sale, film, big, gears, coupon } = machine.stage;
    await this.warm([sale.root, sale.curtain, sale.crown, sale.air.over, sale.reveal.back, sale.reveal.body, sale.reveal.lights, film, big, big.over, big.near, gears.veil, gears.root, gears.over, coupon.back, coupon.body, coupon.lights], gone);
    if (!gone()) this.made = true;
  }
  /** The code of a spin and of a win runs once before the player's own needs it (games/reels/rehearsal.ts): a little in every frame once the way in is over, under his first spin too: a quick player's first win finds it done. */
  private async rehearse(): Promise<void> {
    const { machine, played } = this;
    while (this.built && this.machine === machine && (navBusy() || !runAhead(played, REHEARSE))) await nextFrame();
  }
  private build(): void {
    /** `?late=6` in the demo: every answer comes so many seconds later */
    const late = Number(dev("late"));
    this.built = true;
    this.alone = this.kept = false;
    this.acts = new Acts();
    this.seen.fill(true);
    this.ground = Array.from({ length: 4 }, () => { // not-look: four sides
      const s = new Sprite(Texture.WHITE);
      s.tint = S.back;
      return s;
    });
    this.machine = new Machine({
      acts: this.acts, start: REELS_START, play: late ? () => new Promise((done) => setTimeout(done, late * 1000)).then(reelsPlay) : reelsPlay, paid: reelsPaid, seen: reelsSeen, waits: reelsWaits, keep: reelsKeep, caught: reelsCaught, price: () => VIDEO, buy: inTries,
      wallet: getWallet, fate: (f) => f === "sell" && reelsSold(), failed: (e) => this.failed(e),
      shop: (pressed) => void (pressed ? this.shop() : openShop()), topup: (need) => void openTopup(need), free: () => !document.hidden && !navBusy() && top()?.id === ID,
      scenery: () => {
        this.hurry?.();
        return this.made ? null : this.scenery;
      },
      staged: (on) => {
        if (on) this.staged();
        else popOverlay(STAGED);
      },
      // the cross is the way out of the discount: no arrow beside it; a won video and the gears are not left by a slip
      arrow: (on) => {
        this.kept = !on;
        this.arrow.interactiveChildren = on;
        const k = on ? 1 : reelsLook.flow.arrowK; // not-look: its own size
        this.acts.to(this.arrow, { alpha: on ? 1 : 0, duration: reelsLook.flow.arrowS, ease: on ? ease.out : ease.in, overwrite: true });
        this.acts.to(this.arrow.scale, { x: k, y: k, duration: reelsLook.flow.arrowS * (on ? 2 : 1), ease: on ? ease.popStrong : ease.out, overwrite: true });
      },
      home: () => this.taken(),
    });
    this.arrow = backArrow(() => back());
    this.glint = pic("fx_glint", couponLook.taken.glint.size);
    this.glintK = this.glint.scale.x;
    this.glint.visible = false;
    this.arrow.addChild(this.glint);
    this.ground.forEach((g, i) => this.machine.stage.root.addChildAt(g, i));
    (this.perch = new Container({ label: "perch" })).addChild(this.arrow);
    this.machine.stage.root.addChild(this.perch);
    this.root.addChild(this.machine.stage.root);
  }
  /** What the theatre can show is drawn once where nobody sees it, one a frame: its pictures and letters are on the graphics card. */
  private async warm(all: Container[], gone = (): boolean => false): Promise<void> {
    const stand = new Container();
    for (const c of all) {
      const p = c.parent!, at = p.getChildIndex(c);
      const hid: Container[] = [];
      const show = (n: Container): void => {
        if (!n.visible) hid.push(n);
        n.visible = true;
        for (const k of n.children) show(k);
      };
      show(c);
      drawAhead(c, stand);
      for (const n of hid) n.visible = false;
      p.addChildAt(c, at);
      await nextFrame();
      if (gone()) break;
    }
    stand.destroy();
  }

  enter(): void {
    const touch = (e: Event): void => {
      this.machine.stage.wind.touch();
      const now = performance.now();
      if (now > this.deaf) return;
      this.deaf = now + DEAF;
      e.stopPropagation();
    };
    addEventListener("pointerdown", touch, true);
    this.stops.push(() => removeEventListener("pointerdown", touch, true), onFrame(this.frame), onLayout((l) => this.place(l)), onWallet(() => this.machine.sync()), setIdle(this.quiet));
    if (DEMO) {
      // the demo page's own button
      const want = (): void => {
        if (this.machine.busy) return;
        reelsWant();
        this.machine.press();
      };
      addEventListener("lbVideo", want);
      this.stops.push(() => removeEventListener("lbVideo", want));
    }
    probeHook(ID, () => this.report());
    this.stops.push(() => probeHook(ID, null));
    this.machine.sync();
    this.machine.stage.arrive(time.sceneOut);
    this.scenery = this.bring().catch((e: unknown) => console.error(e));
    void this.rehearse();
  }
  holdsBack(): boolean {
    return this.kept;
  }
  /** The way home: the arch and the console part at once, the page's colour comes over the reels, and the home out of it. */
  outro(): Show | null {
    if (!this.built) return null;
    const { acts, root } = this, V = reelsLook.entry.veil, N = shellLook.nav, L = layout(), veil = this.ground[0];
    this.machine.stage.depart();
    return async (_, home) => {
      root.addChild(veil);
      veil.position.set(0);
      veil.setSize(L.width, L.height);
      await acts.end(acts.fromTo(veil, { alpha: 0 }, { alpha: 1, delay: V.at, duration: V.s, ease: ease.in }));
      for (const c of root.children) c.visible = c === veil;
      if (home) {
        const settle = (): void => void home.position.set((L.width / 2) * (1 - home.scale.x), (L.height / 2) * (1 - home.scale.y));
        home.alpha = 1;
        acts.fromTo(home.scale, { x: N.sceneInScale, y: N.sceneInScale }, { x: N.sceneRestScale, y: N.sceneRestScale, duration: time.sceneIn, ease: ease.out, onUpdate: settle });
        settle();
      }
      await acts.end(acts.to(veil, { alpha: 0, duration: time.sceneIn, ease: ease.out }));
    };
  }
  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.tearDown();
  }
  private tearDown(): void {
    if (!this.built) return;
    this.built = false;
    this.played = [];
    popOverlay(STAGED);
    this.machine.quit();
    this.acts.kill();
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    dropParts();
    dropPieces();
    this.made = false;
    dropLater(LATER_SHEETS);
    drop("reels", ID);
  }

  // ---- the place ----
  private fit(l: Layout): { x: number; y: number; h: number } {
    const top = l.safe.top, foot = Math.max(0, l.safe.bottom - S.foot), h = l.height - top - foot;
    this.s = Math.min(l.width, h * S.ratio) / S.w;
    return { x: (l.width - S.w * this.s) / 2, y: top, h };
  }
  private place(l: Layout): void {
    const { x, y, h } = this.fit(l), BK = topLook.back, one = (S.w * this.s) / BK.of;
    this.narrow = x <= 0;
    this.machine.stage.quake.seat(x, y, this.s);
    this.machine.stage.place(h / this.s, (l.height - y - h) / this.s, y / this.s, l.width / this.s);
    // not under the reels: a phone pays for every pixel drawn, and there it was a whole screen of them in every frame
    const { from, to } = this.machine.stage.solid, left = -x / this.s, over = y / this.s, wide = l.width / this.s, foot = (l.height - y) / this.s;
    this.ground.forEach((g, i) => {
      if (i < 2) {
        g.position.set(left - BLEED, i ? to : -over - BLEED);
        g.setSize(wide + 2 * BLEED, (i ? foot - to : over + from) + BLEED);
      } else {
        g.position.set(i > 2 ? S.w : left - BLEED, from);
        g.setSize(x > 0 ? BLEED - left : 0, to - from);
      }
    });
    const side = Math.max(BK.x * one, uiLook.back.size / 2 + BK.air);
    this.arrowX = l.rtl ? l.width - side : side;
    this.arrowY = y + (l.safe.top > 0 ? BK.under : Math.max(BK.y * one, side));
    this.still();
    this.machine.stage.coupon.seat((this.arrowX - x) / this.s, (this.arrowY - y) / this.s);
    // the cross belongs to the discount's stage: on a wide screen it does not hang alone in the far corner
    const { aside } = reelsLook.sale.cross, cross = (l.width - this.arrowX - x) / this.s;
    this.machine.stage.sale.seat(Math.max(-aside, Math.min(S.w + aside, cross)), (this.arrowY - y) / this.s);
    this.arrow.arrow.scale.x = l.rtl ? -1 : 1;
  }

  /** the arrow keeps its place and its size on the screen while the theatre shakes */
  private still(): void {
    const { x, y, scale } = this.machine.stage.root;
    this.perch.scale.set(1 / scale.x); // not-look: its own size
    this.perch.position.set((this.arrowX - x) / scale.x, (this.arrowY - y) / scale.x);
  }

  // ---- what the machine asks for ----
  /** a won coupon has flown into the way back: the arrow is struck, rings, and glints once and again: there it waits for him */
  private taken(): void {
    const { acts, glint, arrow: { arrow } } = this, T = couponLook.taken, G = T.glint, d = Math.sign(arrow.scale.x), k = this.glintK;
    acts.line().to(arrow.scale, { x: d * T.k, y: T.k, duration: T.downS, ease: ease.out }).to(arrow.scale, { x: d, y: 1, duration: T.s, ease: ease.spring }); // not-look: its own size
    acts.fromTo(arrow, { rotation: -T.turn }, { rotation: 0, duration: T.turnS, ease: ease.spring });
    glint.position.set(G.x, G.y);
    const tl = acts.line({ onComplete: () => void (glint.visible = false) });
    for (let i = 0; i < G.n; i++) {
      tl.set(glint, { visible: true, alpha: 1 }, i * G.lag).fromTo(glint.scale, { x: 0, y: 0 }, { x: k * G.k, y: k * G.k, duration: G.s / 2, ease: ease.out, yoyo: true, repeat: 1 }, i * G.lag)
        .fromTo(glint, { rotation: 0 }, { rotation: T.turnS * Math.PI, duration: G.s }, i * G.lag);
    }
  }
  private async shop(): Promise<void> {
    this.asked = true;
    await openShop();
    this.asked = false;
  }
  private failed(e: unknown): void {
    if (e instanceof ApiError && e.code === "no_tries") return void this.shop();
    console.error(e);
    noticeError(e);
  }
  /** Telegram's Back closes the discount's stage, or asks first: until it has gone it stays the thing Back speaks to */
  private staged(): void {
    pushOverlay("modal", STAGED, () => {
      const { sale } = this.machine.stage;
      if (sale.on) this.staged();
      sale.ask();
    });
  }

  // ---- every frame ----
  private quiet = (): boolean => this.machine.quiet && quietFor(0);
  private show(i: number, on: boolean): void {
    if (this.seen[i] !== on) this.ground[i].visible = this.seen[i] = on;
  }
  private frame = (dt: number): void => {
    const { stage } = this.machine;
    // counted in frames, not by the clock: a phone that draws few of them is still on its way in
    if (this.rested < LATER.rest && (this.rested += dt / 1000) >= LATER.rest) this.hurry?.();
    this.machine.step(dt);
    this.still();
    this.show(0, !this.narrow || !stage.roofed);
    this.show(1, !this.narrow || !stage.floored);
    if (this.asked && top()?.id !== ID) {
      this.asked = false;
      this.deaf = performance.now() + DEAF;
    }
    if (this.alone || navBusy()) return;
    this.alone = true;
    park(this.root); // frame-ok: once, in the first frame after the way in
  };
  /** for the checks (tests/) */
  private report(): Record<string, unknown> {
    const { stage } = this.machine;
    return {
      s: this.s, made: this.made, busy: this.machine.busy, quiet: this.machine.quiet, sale: stage.sale.on, answers: stage.sale.answers, bought: stage.sale.sold, film: stage.film.visible, catch: stage.gears.on, big: stage.big.visible, coupon: stage.coupon.on, still: stage.reels.every((r) => r.still),
      grid: [0, 1, 2, 3].map((r) => stage.reels.map((c) => c.row(r).id)), counter: stage.counter.value, sparks: stage.sparks.count, stars: stage.desk.stars, wallet: getWallet().stars,
    };
  }
}

let scene: Reels | null = null;
/** Into the slot from the home (its scene is a piece of the page of its own, fetched at the first visit). */
export async function goReels(): Promise<void> {
  if (!scene) register((scene = new Reels()));
  await go(ID);
}
