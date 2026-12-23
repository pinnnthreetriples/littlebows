// «БАРАБАНЫ»: the slot. The scene holds what is round the theatre (the page's colour, the way back) and its life: the theatre is built,
// with every window it can open, before the scene comes in, and is taken down with its pictures when the player goes. The theatre itself
// is games/reels/stage.ts, how it is played games/reels/machine.ts, every number of the look design/parts/reels.ts.
import { Container, Sprite, Texture } from "pixi.js";
import { drawAhead, runAhead } from "../core/ahead";
import { acquire, addLazyBundles, drop, park } from "../core/assets";
import type { Layout } from "../core/layout";
import { nextFrame, onFrame, quietFor, setIdle } from "../core/loop";
import { back, go, navBusy, popOverlay, pushOverlay, register, top, type Scene } from "../core/nav";
import { probeHook } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import { homeLook } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { reelsLook } from "../design/parts/reels";
import { dropPieces, loadPiece } from "../games/chest/peek";
import { Acts } from "../games/reels/acts";
import { Film } from "../games/reels/film";
import { lineAhead } from "../games/reels/line";
import { Machine } from "../games/reels/machine";
import { dropParts, setUnit } from "../games/reels/parts";
import { openShop, openTopup } from "../screens/sheets";
import { ApiError, DEMO } from "../services/api";
import { getWallet, onWallet } from "../services/game";
import { REELS_START, reelsBuy, reelsCaught, reelsPaid, reelsPlay, reelsSold, reelsVideo, reelsWant } from "../services/reels";
import { noticeError } from "../ui/notice";
import { backArrow } from "../ui/pixi/back";

const ID = "reels", S = reelsLook.stage, STAGED = "reelsSale";
/** how many different videos the window shows in turn, with the dull one */
const PIECES = 3;
/** the demo's piece that is not shown here: a figure in brown light, the reels are all gold and purple */
const DULL = 1;
/** what one frame of the making gives to it, ms: the home still moves under it */
const SLICE = 6; // not-look: a share of the 16.7 ms frame

class Reels implements Scene {
  id = ID;
  root = new Container({ label: ID });
  private acts!: Acts;
  private machine!: Machine;
  /** the page's colour round the reels: over them, under them, at both sides */
  private ground!: Sprite[];
  private arrow!: ReturnType<typeof backArrow>;
  private built = false;
  /** the home under the game has given the GPU back */
  private alone = false;
  private s = 1;
  private stops: (() => void)[] = [];

  async prepare(): Promise<void> {
    await addLazyBundles();
    await acquire("reels", ID, undefined, true);
    this.tearDown();
    this.fit(layout());
    // the window's moments: until the server sends the video's own piece, the drawn ones of the demo (never in the bot's build)
    const pieces = import.meta.env.MODE !== "bot" && DEMO ? (await Promise.all((await import("../lab/peekDemo")).demoPeeks(PIECES).filter((_, i) => i !== DULL).map(loadPiece))).filter((p) => p !== null) : [];
    const q = [...lineAhead(), ...Film.ahead(), () => this.build()];
    while (!runAhead(q, SLICE)) await nextFrame();
    this.machine.stage.film.load(pieces);
    const more = this.machine.stage.steps();
    while (!runAhead(more, SLICE)) await nextFrame();
    this.place(layout());
    await this.warm();
  }
  private build(): void {
    this.built = true;
    this.alone = false;
    this.acts = new Acts();
    this.ground = Array.from({ length: 4 }, () => { // not-look: four sides
      const s = new Sprite(Texture.WHITE);
      s.tint = S.back;
      return s;
    });
    this.machine = new Machine({
      acts: this.acts, start: REELS_START, play: reelsPlay, paid: reelsPaid, caught: reelsCaught, price: reelsVideo, buy: (price) => this.buy(price),
      wallet: getWallet, fate: (f) => f === "sell" && reelsSold(), failed: (e) => this.failed(e),
      shop: () => void openShop(), topup: () => void openTopup(), free: () => !document.hidden && !navBusy() && top()?.id === ID,
      staged: (on) => {
        // the cross is the way out of the discount: no arrow beside it
        this.arrow.visible = !on;
        if (on) this.staged();
        else popOverlay(STAGED);
      },
    });
    this.arrow = backArrow(() => back());
    this.root.addChild(...this.ground, this.machine.stage.root, this.arrow);
  }
  /** Everything the theatre can show is drawn once where nobody sees it: its pictures and letters are on the graphics card. */
  private async warm(): Promise<void> {
    const { sale, film, wind, big, gears, spin, tense, win, life } = this.machine.stage, stand = new Container();
    for (const c of [sale.root, sale.curtain, sale.crown, sale.air.over, sale.reveal.back, sale.reveal.body, sale.reveal.lights, film, wind.words, big, big.over, big.near, gears.veil, gears.root, gears.over, spin.behind, spin.over, spin.glare, spin.air, tense.frame, tense.glare, win.dark, win.under, win.mid, win.over, life.shine]) {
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
    }
    // and what stands there from the first frame: that frame sends nothing
    for (const c of [this.machine.stage.root, this.arrow]) {
      const at = this.root.getChildIndex(c);
      drawAhead(c, stand);
      this.root.addChildAt(c, at);
      await nextFrame();
    }
    stand.destroy();
  }

  enter(): void {
    const touch = (): void => this.machine.stage.wind.touch();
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
  }
  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.tearDown();
  }
  private tearDown(): void {
    if (!this.built) return;
    this.built = false;
    popOverlay(STAGED);
    this.machine.quit();
    this.acts.kill();
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    dropParts();
    dropPieces();
    drop("reels", ID);
  }

  // ---- the place ----
  private fit(l: Layout): { x: number; y: number; h: number } {
    const top = l.safe.top, foot = Math.max(0, l.safe.bottom - S.foot), h = l.height - top - foot;
    this.s = Math.min(l.width, h * S.ratio) / S.w;
    setUnit(this.s);
    return { x: (l.width - S.w * this.s) / 2, y: top, h };
  }
  private place(l: Layout): void {
    const { x, y, h } = this.fit(l), { root } = this.machine.stage, BK = playLook.back;
    root.position.set(x, y);
    root.scale.set(this.s);
    this.machine.stage.place(h / this.s, (l.height - y - h) / this.s, y / this.s);
    // not under the reels: a phone pays for every pixel drawn, and there it was a whole screen of them in every frame
    const { from, to } = this.machine.stage.solid, y0 = y + from * this.s, y1 = y + to * this.s;
    this.ground.forEach((g, i) => {
      if (i < 2) {
        g.y = i ? y1 : 0;
        g.setSize(l.width, i ? l.height - y1 : y0);
      } else {
        g.position.set(i > 2 ? x + S.w * this.s : 0, y0);
        g.setSize(Math.max(0, x), y1 - y0);
      }
    });
    this.arrow.position.set(l.rtl ? l.width - l.margin - BK.edge : l.margin + BK.edge, y + homeLook.comp.topInset + homeLook.starsChip.h / 2);
    this.machine.stage.sale.seat((l.width - this.arrow.x - x) / this.s, (this.arrow.y - y) / this.s);
    this.arrow.arrow.scale.x = l.rtl ? -1 : 1;
  }

  // ---- what the machine asks for ----
  private async buy(price: number): Promise<boolean> {
    if (await reelsBuy(price)) return true;
    void openTopup(price - getWallet().stars);
    return false;
  }
  private failed(e: unknown): void {
    if (e instanceof ApiError && e.code === "no_tries") return void openShop();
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
  private frame = (dt: number): void => {
    this.machine.step(dt);
    if (this.alone || navBusy()) return;
    this.alone = true;
    park(this.root); // frame-ok: once, in the first frame after the way in
  };
  /** for the checks (tests/) */
  private report(): Record<string, unknown> {
    const { stage } = this.machine;
    return {
      s: this.s, busy: this.machine.busy, quiet: this.machine.quiet, sale: stage.sale.on, bought: stage.sale.sold, film: stage.film.visible, catch: stage.gears.on, big: stage.big.visible, still: stage.reels.every((r) => r.still),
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
