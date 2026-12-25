// What «Барабаны» send to the graphics card while they are played: the pictures of a rare show go there with the spin that brings it, one a frame while the reels run
// (scenes/reels.ts `raise`). Once they stand nothing is sent, in none of the shows, to its end. Counts what tests/perf/recorder.ts (`install`) has seen.
import type { Page } from "@playwright/test";

interface Sent { /** the most pictures in one frame of the running reels */ crowd: number; /** those that went while the reels stood */ standing: string[]; /** all of them */ all: number }
interface Win { __probe: { hook(n: string): { still: boolean } | undefined }; __rec: { ups: { w: number; h: number }[] }; __sent: Sent }

/** From now on; it needs the reels on the screen. */
export const watchSent = (page: Page): Promise<void> => page.evaluate(() => {
  const w = window as unknown as Win, sent: Sent = (w.__sent = { crowd: 0, standing: [], all: 0 });
  let seen = w.__rec.ups.length;
  const look = (): void => {
    const now = w.__rec.ups.slice(seen);
    seen += now.length;
    sent.all += now.length;
    if (w.__probe.hook("reels")?.still) sent.standing.push(...now.map((u) => `${u.w}×${u.h}`));
    else sent.crowd = Math.max(sent.crowd, now.length);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
export const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as Win).__sent);
