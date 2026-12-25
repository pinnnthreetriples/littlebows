// The discount's page (page.ts) on the screen of a game that has no theatre of its own, the wheel's and «Сапёр»: what the reels' stage gives it there (the hall, the sparks,
// the blow that shakes it all, the running lamps) is here, and its pictures come and go with it. The page itself, its look and its words are the same everywhere.
import { Container } from "pixi.js";
import { runAhead, type Step } from "../../core/ahead";
import { drawAll } from "../../core/drawAll";
import { acquire, addLazyBundles, drop, warm } from "../../core/assets";
import { dropLater, fetchLater, putLater, sizeLater } from "../../core/later";
import type { Layout } from "../../core/layout";
import { nextFrame, onFrame, setWaiting } from "../../core/loop";
import { probeHook } from "../../core/probe";
import { SALE_SHEETS } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { winLook } from "../../design/parts/reelsWin";
import type { Purchase, SaleTerms } from "../../services/reels";
import { openPages } from "../../ui/pixi/atlas";
import type { Piece } from "../../ui/pixi/peekFilm";
import { Acts } from "../reels/acts";
import { crossAt, seatOf } from "../reels/fit";
import { dropParts } from "../reels/parts";
import { Quake } from "../reels/quake";
import { walls, Walled } from "../reels/walled";
import { pillared } from "../reels/wings";
import { Hall } from "./hall";
import { Sale } from "./page";

const S = reelsLook.stage, OWNER = "salePage", SLICE = 8, LONGEST = 100; // not-look: ms of a frame its making may take; the longest step of its clocks, ms

export interface StandHost {
  /** the word of the way out, asked for when it shows */
  exit: () => string;
  buy: (chests: readonly number[], price: number) => Promise<Purchase>;
  topup: (need: number) => Promise<boolean>;
  taken: () => readonly number[];
  balance: () => number;
  /** the velvet is shut over the page for the last time: what it opens on may be seen again */
  hidden: () => void;
}

/** Its pictures, all of them on the graphics card: asked for while the win's window still waits for its tap (chest/open.ts). */
let here: Promise<void> | null = null;
export const salePictures = (): Promise<void> =>
  (here ??= (async () => {
    await addLazyBundles();
    await acquire("sale", OWNER, undefined, true, true);
    sizeLater(SALE_SHEETS);
    await fetchLater(SALE_SHEETS);
    for (const name of SALE_SHEETS) {
      await nextFrame();
      warm([putLater(name)]);
    }
  })().catch((e: unknown) => {
    here = null;
    throw e;
  }));
/** The page has gone, or nobody opened it. */
export function dropSalePictures(): void {
  const had = here;
  here = null;
  void had?.then(() => {
    // asked for again meanwhile: they stay
    if (here) return;
    dropParts();
    dropLater(SALE_SHEETS);
    drop("sale", OWNER);
  }).catch(() => undefined);
}

export class SaleStand {
  readonly root = new Container({ label: "sale" });
  readonly page: Sale;
  private readonly acts = new Acts();
  private readonly sparks = new Walled(true, true);
  private readonly coins = new Walled(false, true);
  private readonly quake = new Quake(this.root, S.w / 2, () => undefined); // not-look: the middle
  private clock = 0;
  private blaze = 0;
  private stop: (() => void) | null = null;
  constructor(h: StandHost) {
    const none = (): void => undefined, lights = new Container({ label: "lights" });
    this.page = new Sale({
      ...h, hall: new Hall(), acts: this.acts, sparks: this.sparks, coins: this.coins, shake: none, camera: none, arch: none, cloak: none,
      quake: (a) => this.quake.hit(a), lamps: (k) => void (this.blaze = Math.max(this.blaze, k)),
    });
    const { page } = this;
    lights.eventMode = "none";
    lights.addChild(page.runs, page.air.over, page.crownLights, page.reveal.lights, this.sparks);
    this.root.addChild(page.root, page.curtain, page.crown, page.reveal.back, page.reveal.body, this.coins, lights);
  }
  /** What it is made of, a few pieces a frame. */
  async make(l: Layout): Promise<void> {
    const steps: Step[] = this.page.steps();
    while (!runAhead(steps, SLICE)) await nextFrame();
    this.place(l);
    await drawAll(this.page.layers);
    warm(openPages());
  }
  place(l: Layout): void {
    const seat = seatOf(l), { x, y, h, s } = seat, tall = h / s, wide = l.width / s, cross = crossAt(l, seat);
    walls(pillared(wide));
    this.quake.seat(x, y, s);
    this.quake.tall = tall;
    this.page.seat(cross.x, cross.y);
    this.page.place(reelsLook.top, tall, (l.height - y - h) / s, y / s);
  }
  /** Resolves with how many chests are his once the velvet has gone. */
  async open(percent: number, terms: SaleTerms): Promise<number> {
    const run = onFrame((ms) => this.step(ms)), rest = setWaiting(() => this.page.answers && !this.sparks.count && !this.coins.count);
    this.stop = () => (run(), rest());
    probeHook("sale", () => this.page.report());
    return this.page.open(percent, terms);
  }
  load(pieces: readonly (Piece | null)[]): void {
    warm(pieces.flatMap((p) => (p ? [p.frames[0].source] : [])));
    this.page.load(pieces);
  }
  private step(ms: number): void {
    const { page, quake } = this, dt = quake.step(Math.min(ms, LONGEST) / 1000);
    this.acts.hold(quake.holds);
    if (quake.holds) return;
    this.clock += dt;
    this.blaze = Math.max(0, this.blaze - dt * winLook.lamps.fade);
    page.shine(this.clock, this.blaze);
    page.step(dt);
    this.sparks.step(dt * 1000); // not-look: ms
    this.coins.step(dt * 1000); // not-look: ms
  }
  dispose(): void {
    if (this.root.destroyed) return;
    this.stop?.();
    probeHook("sale", null);
    this.acts.kill();
    walls(false);
    this.root.destroy({ children: true });
  }
}
