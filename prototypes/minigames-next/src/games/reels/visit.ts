// One visit to «Барабаны» for the owner's numbers: everything is counted here and goes as one event when the player leaves the reels or
// the page hides (not an event a spin: there are too many of them). A visit without a spin sends nothing.
import { took, track } from "../../services/events";
import type { ReelsPlay } from "../../services/reels";
import type { Fate } from "../../services/reels";

const NONE = {
  spins: 0, demo_spins: 0, runs: 0, fast: 0, auto: 0, taps: 0, free: 0, bonus: 0, bought: 0, n_empty: 0, n_stars: 0, n_videos: 0, n_tries: 0, n_discount: 0, n_coupon: 0,
  cost: 0, stars: 0, videos: 0, tries: 0, kept: 0, sold: 0, bonus_offered: 0, bonus_done: 0, caught: 0,
};
const KIND = { empty: "n_empty", stars: "n_stars", videos: "n_videos", tries: "n_tries", discount: "n_discount", coupon: "n_coupon" } as const satisfies Record<NonNullable<ReelsPlay["kind"]>, keyof typeof NONE>;
const FATE = { keep: "kept", sell: "sold" } as const satisfies Record<Fate, keyof typeof NONE>;

export class Visit {
  private n = { ...NONE };
  private since = performance.now();
  private demoSince = 0;
  constructor() {
    // on the way down to the document: before services/events.ts sends what waits
    addEventListener("visibilitychange", this.hidden, true);
    addEventListener("pagehide", this.send, true);
  }
  demoSpin(): void {
    if (this.n.demo_spins++ === 0) this.demoSince = performance.now();
  }
  demoBuy(): void {
    if (this.n.demo_spins) track("reels_demo_buy", { demo_spins: this.n.demo_spins, ms: took(this.demoSince) });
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
    // the server names the prize, one the reels cannot show too; the demo's written results are told by what they show
    const kind = show.kind ?? (show.video || show.videos ? "videos" : show.sale ? "discount" : show.coupon ? "coupon" : show.stars ? "stars" : show.tries ? "tries" : "empty");
    if (kind in KIND) n[KIND[kind]]++;
    if (kind === "videos") n.videos += show.amount ?? show.videos ?? 1; // not-look: one
    if (kind === "tries") n.tries += show.amount ?? show.tries ?? 1; // not-look: one
  }
  tapped(taps: number): void {
    this.n.taps += taps;
  }
  /** `videos`: how many had one choice */
  fate(f: Fate, videos = 1): void {
    this.n[FATE[f]] += videos;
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
    // The summary goes on exit, but in the funnel the first demo spin comes before the buy button.
    if (this.n.spins || this.n.demo_spins) track("reels_visit", { ms: Math.round(now - this.since), ...this.n }, this.n.demo_spins ? this.demoSince : undefined);
    this.n = { ...NONE };
    this.since = now;
  };
  end(): void {
    this.send();
    removeEventListener("visibilitychange", this.hidden, true);
    removeEventListener("pagehide", this.send, true);
  }
}
