// One visit to «Барабаны» for the owner's numbers: everything is counted here and goes as one event when the player leaves the reels or
// the page hides (not an event a spin: there are too many of them). A visit without a spin sends nothing.
import { track } from "../../services/events";
import type { ReelsPlay } from "../../services/reels";
import type { Fate } from "./film";

const NONE = {
  spins: 0, runs: 0, fast: 0, auto: 0, taps: 0, free: 0, bonus: 0, bought: 0, n_empty: 0, n_stars: 0, n_videos: 0, n_tries: 0, n_discount: 0, n_coupon: 0,
  cost: 0, stars: 0, videos: 0, tries: 0, kept: 0, sold: 0, burned: 0, bonus_offered: 0, bonus_done: 0, caught: 0,
};
const FATE = { keep: "kept", sell: "sold", gone: "burned" } as const satisfies Record<Fate, keyof typeof NONE>;

export class Visit {
  private n = { ...NONE };
  private since = performance.now();
  constructor() {
    // on the way down to the document: before services/events.ts sends what waits
    addEventListener("visibilitychange", this.hidden, true);
    addEventListener("pagehide", this.send, true);
  }
  /** a spin the server took; `first`: it began a row */
  spin(show: ReelsPlay, first: boolean, fast: boolean, auto: boolean): void {
    const { n } = this;
    n.spins++;
    if (first) n.runs++;
    if (fast) n.fast++;
    if (auto) n.auto++;
    n[show.ticket ?? "free"]++;
    n.cost += show.cost ?? 0;
    n.stars += show.stars;
    n.tries += show.tries ?? 0;
    if (show.video) n.videos++;
    n[show.video ? "n_videos" : show.sale ? "n_discount" : show.coupon ? "n_coupon" : show.stars ? "n_stars" : show.tries ? "n_tries" : "n_empty"]++;
  }
  tapped(taps: number): void {
    this.n.taps += taps;
  }
  fate(f: Fate): void {
    this.n[FATE[f]]++;
  }
  offered(): void {
    this.n.bonus_offered++;
  }
  played(caught: number): void {
    this.n.bonus_done++;
    this.n.caught += caught;
  }
  private hidden = (): void => {
    if (document.visibilityState === "hidden") this.send();
  };
  private send = (): void => {
    const now = performance.now();
    if (this.n.spins) track("reels_visit", { ms: Math.round(now - this.since), ...this.n });
    this.n = { ...NONE };
    this.since = now;
  };
  end(): void {
    this.send();
    removeEventListener("visibilitychange", this.hidden, true);
    removeEventListener("pagehide", this.send, true);
  }
}
