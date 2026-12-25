// A won video is rehearsed as well (see rehearsal.ts): its way in, the seconds of the choice and its going away ran for the first time in the frames that are the fullest already (the clappers' blows and the window's
// turn: 20–26 ms at a processor 4 times slower, once 48, up to a third of it the browser compiling 34 functions; 12–17 since, 25 Dec 2026). A second window, which nobody sees, plays all of it once.
import type { Step } from "../../core/ahead";
import { silently } from "../../core/telegram";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Film } from "./film";
import type { Reel } from "./reel";

const nothing = (): void => undefined;

/** Puts it at the head of `queue`, a small step at a time: the window is made, shown on the first line of `reels`, plays by `dt` s a step until its time is out, and is taken down. `floor`: where the console begins. */
export function filmAhead(queue: Step[], h: { acts: Acts; sparks: Emitter; coins: Emitter; reels: readonly Reel[]; floor: number; dt: number }): void {
  let film!: Film;
  const quiet = (s: Step): Step => () => silently(s);
  const play = quiet(() => {
    film.step(h.dt);
    queue.unshift(film.visible ? play : () => film.destroy({ children: true }));
  });
  queue.unshift(
    () => void (film = new Film({ acts: h.acts, sparks: h.sparks, flakes: h.coins, landed: nothing, gone: nothing, shake: nothing, quake: nothing, lamps: nothing, run: nothing, desk: nothing, camera: nothing })),
    quiet(() => void film.show(h.reels.map((r) => r.row(0)), h.reels.flatMap((r) => r.cells), h.floor, false)),
    play,
  );
}
