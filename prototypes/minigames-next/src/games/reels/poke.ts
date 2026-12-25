// A finger on a symbol of the resting reels: it hops and does its small move, as in a line that calls (calls.ts). Nothing is started or changed by it.
import { Container } from "pixi.js";
import { sfx } from "../../core/sound";
import { reelMix } from "../../design/parts/reelsSound";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { endingsLook } from "../../design/parts/reelsEndings";
import type { Stage } from "./stage";

/** Over the reels of `stage`, under all that a show lays over them; it hears a finger only while they are at rest (`calm`). */
export function pokes(stage: Stage, calm: () => boolean): Container {
  const { reels } = stage, { edges } = reelsLook, zone = new Container({ label: "poke" }), HOP = endingsLook.here, till = reels.map(() => 0);
  zone.eventMode = "static";
  zone.hitArea = { contains: (x, y) => x >= 0 && x < reelsLook.stage.w && y >= reelsLook.top && y < stage.deskY };
  zone.on("pointerdown", (e) => {
    if (!calm()) return;
    const { x, y } = zone.toLocal(e.global);
    const c = reels.findIndex((_, i) => x < edges[i + 1]), row = Math.floor((y - reelsLook.top) / stage.cell), one = reels[c]?.row(row), now = performance.now();
    // a reel has one hop at a time: the next would cut the last one short
    if (!one || now < till[c]) return;
    till[c] = now + HOP.s * 1000;
    sfx("facet", 0, reelMix.cues.flash[1], reelMix.stop.rate[c], reelMix.stop.side[c]);
    haptic("tap");
    stage.life.act(one, false);
    // its reel may still take a loss, or call: that is not cut short
    if (!reels[c].plays) reels[c].take(HOP, 0, 1, c < reels.length / 2 ? 1 : -1, 1 << row);
  });
  return zone;
}
