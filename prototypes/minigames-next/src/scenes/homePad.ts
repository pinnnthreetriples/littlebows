// THE FINGER ON THE WHEEL in its game: a tap on the ruby or a throw of the wheel spins it, a tap on a sector picks it in the owner's
// practice; the swipe hint waits for the first of them.
import { Container } from "pixi.js";
import { onCancel } from "../core/pointer";
import { accent } from "../core/sound";
import { haptic } from "../core/telegram";
import { homeLook as H } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { wheelLook } from "../design/parts/wheel";
import { RO } from "../games/wheel/geometry";
import { Grab, type SwipeHint } from "../games/wheel/play";
import type { WheelView } from "../games/wheel/view";
import { inertWhen } from "../services/events";
import { inPractice, nextSpin, pickSector } from "../services/game";
import type { HomeNow } from "./homeNow";
import type { HomePlay } from "./homePlay";

export class HomePad {
  /** a press on the ruby in the hub (it is the spin button, owner 2026-12-16: no «КРУТИТЬ» over it) */
  private hubDown: { x: number; y: number; heard: boolean } | null = null;
  /** where a finger came down on the glass: in practice a tap there picks the sector (services/game.ts) */
  private glassDown: { x: number; y: number } | null = null;
  /** a tap on the ruby or on the panel's ticket that came while the camera was still coming in: the wheel spins once it can */
  spinQueued = false;
  /** the queued tap has been heard */
  queuedHeard = false;
  /** the finger on the wheel (old input.js / hints.js): throw to spin, the swipe hint, the tap hint, the back arrow */
  grab: Grab;
  grabPad = new Container({ label: "grabPad" });

  /** `size`: the size of what goes with the wheel in the window now (games/wheel/fit.ts `u`) */
  constructor(private now: HomeNow, private wheel: WheelView, private page: Container, private play: HomePlay, private swipeHint: SwipeHint, private size: () => number) {
    this.wheel.root.addChild(this.swipeHint);
    // the pad under the game UI takes a finger on the wheel (the wallet sits above it; the ruby in the hub is taken here too)
    this.grabPad.eventMode = "static";
    // the pad covers the game's part of the screen; a tap off the wheel and its hub does nothing (the analytics' dead_tap)
    inertWhen(this.grabPad, (x, y) => !this.onHub(x, y) && !this.grab.over(x, y));
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => this.now.mode === "game" && !this.now.busy && !this.now.resuming && !this.wheel.S.spinning && !this.now.win && !this.now.chestOpen && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y + this.page.y, r: RO * this.wheel.root.scale.x, s: this.size() }),
      onThrow: (v) => void this.play.spin(v),
      onTouch: () => {
        this.swipeHint.seen(performance.now() / 1000);
      },
    });
    // a press on the wheel springs it (a lighter spring when the finger does not take it: spinning, busy)
    this.grabPad.on("pointerdown", (e) => {
      if (this.onHub(e.global.x, e.global.y)) {
        this.swipeHint.seen(performance.now() / 1000);
        this.wheel.press();
        this.hubDown = { x: e.global.x, y: e.global.y, heard: this.play.press() };
      } else if (this.grab.down(e.global.x, e.global.y)) {
        this.wheel.press();
        this.glassDown = { x: e.global.x, y: e.global.y };
        onCancel(e.pointerId, () => this.grab.cancel());
      } else if (this.grab.over(e.global.x, e.global.y)) this.wheel.press(wheelLook.view.press.light);
    });
    this.grabPad.on("globalpointermove", (e) => this.grab.move(e.global.x, e.global.y));
    this.grabPad.on("pointerup", (e) => {
      const d = this.hubDown, g = this.glassDown;
      this.hubDown = this.glassDown = null;
      if (d && Math.hypot(e.global.x - d.x, e.global.y - d.y) <= H.hub.slop && this.onHub(e.global.x, e.global.y)) this.press(d.heard);
      else if (g && inPractice() && Math.hypot(e.global.x - g.x, e.global.y - g.y) <= wheelLook.view.pick.slop) this.pickAt(e.global);
      this.grab.up();
    });
    this.grabPad.on("pointerupoutside", () => {
      this.hubDown = this.glassDown = null;
      this.grab.up();
    });
  }

  /** (x, y) of the screen is on the ruby in the hub of the game's wheel (at least a `hub.tapMin` px target) */
  private onHub(x: number, y: number): boolean {
    const r = Math.max(H.hub.tapMin, H.hub.tap * this.size());
    return this.now.mode === "game" && !this.wheel.S.spinning && !this.now.win && !this.now.chestOpen && this.wheel.S.z < playLook.swipe.zMax
      && Math.hypot(x - this.wheel.root.x, y - this.wheel.root.y - this.page.y) <= r;
  }

  /** The owner's practice: a tap on a sector of the waiting wheel picks it (another tap on it: chance again). */
  private pickAt(at: { x: number; y: number }): void {
    if (this.now.mode !== "game" || this.now.busy || this.wheel.S.spinning || this.now.win || this.now.chestOpen) return;
    const i = this.wheel.sectorAt(at);
    if (i === null) return;
    this.wheel.pick = pickSector("wheel", i) ?? -1;
    accent(this.wheel.pick < 0 ? "back" : "sparkle");
    haptic("tick");
  }

  /** a tap on the ruby spins; while the camera is still coming in it waits for it */
  private press(heard: boolean): void {
    if (this.now.entering) {
      this.spinQueued = true;
      this.queuedHeard = heard;
    } else void this.play.spin(0, heard);
  }

  /** A tap on the ticket in the panel. It stands in one place on the home and in the game, so the second tap of a double one finds it while
   *  the camera comes in: that one is kept for a try, never for stars. (The ticket has sounded as any button does.) */
  pressTicket(): void {
    if (!this.now.entering || nextSpin() === "try") this.press(true);
  }
}
