// THE FIRST-VISIT LESSON over the home: when it opens and what of the home it lights (the lesson itself: ui/intro/intro.ts).
import gsap from "gsap";
import type { Container } from "pixi.js";
import { RO } from "../games/wheel/geometry";
import type { WheelView } from "../games/wheel/view";
import { wheelClosed } from "../services/game";
import { introWanted } from "../services/intro";
import type { Spot } from "../ui/intro/lit";
import type { HomeNow } from "./homeNow";
import type { HomeRoom } from "./homeRoom";
import type { Ticket } from "./homeTicket";

export class HomeIntro {
  introTried = false;

  /** `apart`: the ticket stands away from the wheel, in the panel at its side; `refit`: the lesson came or went, the home makes room for its card */
  constructor(private now: HomeNow, private root: Container, private wheel: WheelView, private badge: Ticket, private apart: () => boolean, private room: HomeRoom, private refit: () => void) {}

  /** Opens the tutorial for a newcomer who has not seen it, once the home's entrance has played. */
  async maybeIntro(): Promise<void> {
    if (this.introTried || wheelClosed()) return; // it teaches the wheel: it waits for one that turns
    this.introTried = true;
    if (!(await introWanted().catch(() => false))) return;
    // the tutorial's code is a piece of its own: only a newcomer downloads it, while the home's entrance plays
    // (its look and its shapes come with it: nothing of it is in the first download)
    const asked = performance.now();
    const { Intro, introLook, lit } = await import("../ui/intro/intro");
    await new Promise<void>((r) => gsap.delayedCall(Math.max(0, introLook.openDelay - (performance.now() - asked) / 1000), r));
    // a deck waiting, a game under way or another screen: the tutorial stays out of the way (the flag is not set)
    if (!this.now.here() || this.now.mode !== "home" || this.now.busy || this.now.win || this.now.chestOpen || this.now.resuming || this.now.intro) return;
    const W = introLook.window;
    this.now.intro = new Intro({
      parent: this.root,
      wheel: () => this.wheelSpot(lit, W.padWheel, W.pad),
      night: async () => (void this.room.maybeNight(), true),
      nightSpot: () => {
        const spots = this.room.night ? this.room.night.spots() : this.room.tabSpots();
        return spots.length ? spots.map((r) => lit.box(r, W.padTab)) : null;
      },
      toDoor: async () => {
        const n = await this.room.maybeNight(true);
        if (!n || !this.now.here()) return false;
        await n.goTo(1);
        return true;
      },
      doorSpot: () => (this.room.night ? [lit.arch(this.room.night.doorSpot(), W.padDoor)] : null),
      closed: () => {
        this.now.intro = null;
        this.refit();
        // the player starts at the wheel
        if (this.room.night && !this.room.night.atDay) void this.room.night.goTo(0);
      },
    });
    this.refit();
    this.now.intro.open();
  }

  /** the wheel's rim and its ticket on the screen now (the wheel springs, the ticket hops, the page may be scrolled); a ticket in the panel
   *  is left in the shade: the card stands there */
  private wheelSpot(lit: typeof import("../ui/intro/lit"), padRim: number, padTicket: number): Spot {
    const c = this.wheel.root.getGlobalPosition(), rim = lit.ring(c.x, c.y, RO * this.wheel.root.worldTransform.a, padRim);
    if (this.apart()) return [rim];
    const a = this.badge.badgeBody.getBounds(), g = this.badge.badgeTag.getBounds();
    const x = Math.min(a.x, g.x), y = Math.min(a.y, g.y), b = { x, y, width: Math.max(a.x + a.width, g.x + g.width) - x, height: Math.max(a.y + a.height, g.y + g.height) - y };
    return [rim, lit.box({ x: b.x, y: b.y, w: b.width, h: b.height }, padTicket)];
  }
}
