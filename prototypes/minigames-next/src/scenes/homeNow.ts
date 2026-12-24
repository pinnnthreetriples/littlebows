// WHAT THE HOME IS DOING NOW: its parts read it before they open or start anything, and the one that begins something writes it here.
import type { Scene } from "../core/nav";
import { activeScene, top } from "../core/nav";
import type { WinWindow } from "../games/wheel/win";
import type { Intro } from "../ui/intro/intro";

export type Mode = "home" | "game";

export class HomeNow {
  mode: Mode = "home";
  busy = false;
  /** the camera is on its way from the home into the wheel's game (`busy` too, but so is a spin that waits for the server) */
  entering = false;
  win: WinWindow | null = null;
  chestOpen = false;
  /** an undecided deck is on its way */
  resuming = false;
  /** the first-visit tutorial while it is open (the page does not scroll, and nothing else answers a tap) */
  intro: Intro | null = null;

  constructor(private scene: Scene) {}

  /** no other scene stands over the home */
  here(): boolean {
    return activeScene() === this.scene;
  }
  /** something stands over the home or goes on in it: nothing opens by itself */
  taken(): boolean {
    return top()?.id !== this.scene.id || this.mode !== "home" || this.busy || !!this.win || this.chestOpen || this.resuming || !!this.intro;
  }
}
