// What «Барабаны» send to the graphics card while they are played: the pictures of a rare show go there with the spin that brings it, one a frame while the reels run
// (scenes/reels.ts `raise`). Once they stand nothing is sent, in none of the shows, to its end. Counts what tests/perf/recorder.ts (`install`) has seen.
import type { Page } from "@playwright/test";

interface Sent { /** the most pictures in one frame of the running reels */ crowd: number; /** those that went while the reels stood */ standing: string[]; /** the most draw calls of a frame of the reels and their own shows: the page of a discount hides them and has a budget of its own (tests/perf/openings.ts) */ draws: number; /** all of them */ all: number }
interface Win { __probe: { hook(n: string): { still: boolean } | undefined }; __rec: { ups: { w: number; h: number }[]; frames: { t: number; draws: number }[] }; __sent: Sent }

/** From now on; it needs the reels on the screen. */
export const watchSent = (page: Page): Promise<void> => page.evaluate(() => {
  const w = window as unknown as Win, sent: Sent = (w.__sent = { crowd: 0, standing: [], draws: 0, all: 0 });
  let seen = w.__rec.ups.length, bare = 0;
  const look = (): void => {
    const now = w.__rec.ups.slice(seen);
    seen += now.length;
    sent.all += now.length;
    const last = w.__rec.frames.at(-1);
    bare = w.__probe.hook("sale") ? 0 : bare + 1; // (its last frame is read once it has gone)
    if (last && bare > 2) sent.draws = Math.max(sent.draws, last.draws);
    if (w.__probe.hook("reels")?.still) sent.standing.push(...now.map((u) => `${u.w}×${u.h}`));
    else sent.crowd = Math.max(sent.crowd, now.length);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
export const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as Win).__sent);
