// THE HOME'S SIDE TOWARDS THE SECRET ROOM: the edge tab on the day slide, the second slide with the door (scenes/homeSlide.ts), which
// comes a moment after the home, and the way in: through the door with a key, or to where a key is got without one.
import gsap from "gsap";
import { Container } from "pixi.js";
import { app } from "../core/app";
import { acquire, behind } from "../core/assets";
import type { Layout } from "../core/layout";
import { go, navBusy, ready } from "../core/nav";
import { slideLook } from "../design/parts/slide";
import type { Way } from "../fx/portal";
import { roomKnown } from "../games/chest/known";
import { openNoKey, openRoomLure } from "../screens/sheets";
import { dev } from "../services/api";
import { getWallet, pretending } from "../services/game";
import { EdgeTab } from "./homeNightCta";
import type { HomeNow } from "./homeNow";
import { NightSlide, type SlideFrame, type SlideHost } from "./homeSlide";

/** What this side uses of the home. */
export interface RoomHost {
  now: HomeNow;
  /** what the slide uses of the home (the way in is this side's own) */
  slide: Omit<SlideHost, "enter" | "noKey">;
  /** the slide just made takes its places among the home's layers */
  put(n: NightSlide): void;
  /** the home is on the screen (it was shown, and no other scene covers it) */
  shown(): boolean;
  layout(): Layout;
  enterGame(): Promise<void>;
}

/** the room is found with the first key (written as it always was: once the wallet has one, or the room is known) */
function markFound(): void {
  if (pretending() || (getWallet().keys <= 0 && !roomKnown())) return;
  try {
    localStorage.setItem("lbRoom.found", "1");
  } catch {
    /* fine */
  }
}

export class HomeRoom {
  /** the second slide: the secret room's night wheel (built once the room's pictures are in); the day is slide 0 */
  night: NightSlide | null = null;
  /** the right-edge tab to the secret room: shown from the first frame using core assets; handed to NightSlide once built */
  edgeLayer = new Container({ label: "nightTab" });
  edgeTab: EdgeTab;
  tabEnter = { k: 1 };
  private tabPending = false;
  /** true while returning from the secret room (so afterRoom greets only after the room, never after the profile) */
  fromRoom = false;
  /** skip the post-load build delay when the player tapped the tab before NightSlide was ready */
  private nightUrgent = false;
  /** its pictures leave the line of what nobody waits for (core/assets.ts `behind`) */
  private nightNow: () => void = () => undefined;
  private nightBuildWake: (() => void) | null = null;
  private slideFrame: SlideFrame | null = null;
  private nightStop: (() => void) | null = null;
  private nightLoading = false;
  private nightLoad: Promise<NightSlide | null> | null = null;
  /** the home has stood long enough: the night slide may be fetched (maybeNight) */
  nightDue = false;
  dueNight(): void {
    if (this.nightDue) return;
    this.nightDue = true;
    void this.maybeNight();
  }

  constructor(private host: RoomHost) {
    this.edgeTab = new EdgeTab(1, () => void this.tapEdgeTab());
    this.edgeLayer.addChild(this.edgeTab);
  }

  private get now(): HomeNow {
    return this.host.now;
  }

  layout(f: SlideFrame): void {
    this.slideFrame = f;
    if (this.night) this.night.layout(f);
    else {
      this.edgeTab.side = f.rtl ? -1 : 1;
      this.edgeTab.edge = f.tab.x;
      this.edgeTab.past = f.tab.past;
      this.edgeTab.y = f.tab.y;
    }
  }

  /** the swipe's listener on the canvas (it is made when the night is built, or at once if it is already) */
  listenNight(): void {
    this.nightStop?.();
    this.nightStop = this.night ? this.night.listen(app.canvas as HTMLCanvasElement) : null;
  }

  /** Tap on the right-edge tab: slides straight to the door, or loads NightSlide immediately if tapped before it finished. */
  private async tapEdgeTab(): Promise<void> {
    if (this.night) {
      void this.night.goTo(1);
      return;
    }
    if (this.tabPending) return;
    this.tabPending = true;
    try {
      const n = await this.maybeNight(true);
      if (n && this.now.here() && this.now.mode === "home" && !this.now.busy && !this.now.intro) void n.goTo(1);
    } finally {
      this.tabPending = false;
    }
  }

  /** The night slide (the secret room's door, a swipe from the day wheel; owner 2026-12-19) is there from the start, locked for
   *  a newbie (owner 2026-12-15: two newbies took a room that came only with the first key for a fault). The «room found» mark
   *  is written as before: once there is a key. Its promise is the slide's arrival (the tutorial's last step lights it). */
  maybeNight(urgent = false): Promise<NightSlide | null> {
    this.nightDue = true;
    if (urgent) {
      this.nightUrgent = true;
      this.nightNow();
      this.nightBuildWake?.();
    }
    if (this.night) {
      this.night.syncKeys();
      markFound();
      return Promise.resolve(this.night);
    }
    if (this.nightLoading) return this.nightLoad ?? Promise.resolve(null);
    this.nightLoading = true;
    const line = async (): Promise<void> => {
      await behind("night", "room", "portal");
      // the line stood while the player went into a game: these go to the graphics card on the home, not under his «КАК ИГРАТЬ»
      while (!this.now.here() || navBusy()) await new Promise<void>((r) => void gsap.delayedCall(slideLook.swipe.build, r));
    };
    const turn = urgent ? Promise.resolve() : Promise.race([line(), new Promise<void>((r) => (this.nightNow = r))]);
    this.nightLoad = turn.then(() => Promise.all([acquire("room", "home", undefined, true), acquire("night", "home"), acquire("portal", "home")])).then(async () => {
      markFound();
      // built a moment after the home, not on its first frames: the wheel's pictures are baked then (skipped on an explicit tap); and never
      // under another scene: a player quick to enter «Сапёр» had it built under its «КАК ИГРАТЬ» (CI 2026-12-23)
      if (!this.nightUrgent) {
        await new Promise<void>((r) => {
          const call = gsap.delayedCall(slideLook.swipe.build, () => {
            if (this.now.here() && !navBusy()) this.nightBuildWake?.();
            else call.restart(true);
          });
          this.nightBuildWake = () => {
            call.kill();
            this.nightBuildWake = null;
            r();
          };
        });
      }
      const n = new NightSlide({ ...this.host.slide, enter: () => void this.openRoom(), noKey: () => this.noKey() }, this.edgeTab);
      this.night = n;
      this.edgeLayer.visible = false;
      this.host.put(n);
      if (this.slideFrame) n.layout(this.slideFrame);
      if (dev("slide") === "night") n.jump(1);
      if (this.host.shown()) this.listenNight();
      return n;
    });
    return this.nightLoad;
  }

  /** the visible part of the edge tab on screen before NightSlide takes it over */
  tabSpots(): { x: number; y: number; w: number; h: number }[] {
    return this.slideFrame && this.edgeTab.visible ? [this.edgeTab.inSight()] : [];
  }

  /** The way into the room, the tap on the door with a key: the
   *  key flies to its lock, the lock opens, the leaves open, the blue tunnel carries the player in (fx/portal.ts). */
  async openRoom(): Promise<void> {
    const n = this.night;
    if (!n || this.now.busy || this.now.mode !== "home") return;
    this.now.busy = true;
    let way: Way | null = null;
    try {
      void ready("room", { portal: true });
      const spot = n.openDoor();
      try {
        way = await (await import("../fx/portal")).enterRoom(spot, this.host.layout());
      } catch (e) {
        // the way's pictures did not come: the door stands again
        n.closeDoor();
        throw e;
      }
      this.fromRoom = true;
      await go("room", { portal: true }, way);
    } finally {
      // the room failed to build, or the navigation refused: the door stands again, nothing is left hanging
      if (this.now.here()) this.fromRoom = false;
      way?.cancel();
      this.now.busy = false;
    }
  }

  /** The tap on the locked door (it has knocked): «НУЖЕН КЛЮЧ» says how a key is got (a video sold in the chest);
   *  once the room is known, it shows what it gives, and the way there leads through the game's wheel. */
  private async noKey(): Promise<void> {
    if (this.now.busy || this.now.mode !== "home") return;
    if (!roomKnown()) return openNoKey();
    if (await openRoomLure()) await this.host.enterGame();
  }

  leave(): void {
    this.nightStop?.();
    this.nightStop = null;
  }

  dispose(): void {
    gsap.killTweensOf(this.tabEnter);
    this.nightBuildWake?.();
    this.night?.dispose();
  }
}
