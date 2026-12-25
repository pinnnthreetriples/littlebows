// Work done ahead of the moment it shows. A window that makes its letters, its baked pictures and its lines in the frame it opens
// stops the picture for 100–500 ms on a cheap phone (measured 2026-12-21: «КАК ИГРАТЬ» of «Сапёр», 476 ms of work in two frames at a
// processor 4 times slower). Instead the window is cut into steps of a millisecond or two, and the steps run here: a few a frame, for
// a small share of the frame, while something else is on the screen. The window then finds everything made.
// How to use it: docs/CODE-RULES.md, «A new window or screen».
import { Container, RenderTexture } from "pixi.js";
import { app } from "./app";
import { fullPace, nextFrame, onFrame } from "./loop";
import { activeScene, navBusy } from "./nav";
import { probeHook } from "./probe";

export type Step = () => void;
/** what one frame gives to work ahead, ms: a step that began is finished, so the steps themselves must be small */
const SLICE = 2.5; // not-look: a share of the 16.7 ms frame

/** Runs steps of `q` from its start for about `ms` (one at least); a step may put more steps in the queue. True when the queue is done.
 *  A step that fails is dropped with a line in the console: what it was to make ahead is then made when it is needed. */
export function runAhead(q: Step[], ms = SLICE): boolean {
  const end = performance.now() + ms;
  do {
    const step = q.shift();
    if (!step) return true;
    try {
      step();
    } catch (e) {
      console.error(e);
    }
  } while (performance.now() < end);
  return q.length === 0;
}

const resting: Step[] = [];
let hooked = false;
probeHook("ahead", () => ({ left: resting.length }));
/** Steps for the frames in which the home rests (drawn at the idle pace: nobody touches it and nothing decisive moves): `fill` puts
 *  them into the queue it is given (a step may put its next ones there too). On another screen they wait: a player quick to enter
 *  «Сапёр» had the rest of them made under its «КАК ИГРАТЬ» (CI 2026-12-22). */
export function aheadAtRest(fill: (q: Step[]) => void): void {
  fill(resting);
  if (hooked) return;
  hooked = true;
  onFrame(() => {
    if (resting.length && !fullPace() && !navBusy() && activeScene()?.id === "home") runAhead(resting);
  });
}

let scrap: RenderTexture | null = null;
/** Draws `node` once where nobody sees it (a 1 px picture), so what its first drawing makes — the letters' meshes, the shapes'
 *  triangles, its pictures on the graphics card — is made now and kept with it. `node` must have no parent. `stand`: what it is drawn
 *  on, a container the caller keeps for this alone (Pixi turns what it is told to draw into a group of its own, for good: the stand
 *  takes that, not the node, which would then never batch with its neighbours). */
export function drawAhead(node: Container, stand: Container): void {
  scrap ??= RenderTexture.create({ width: 1, height: 1 }); // not-look: a picture nobody sees
  stand.addChild(node);
  try {
    app.renderer.render({ container: stand, target: scrap });
  } finally {
    stand.removeChild(node);
  }
}

/** What a scene can show, hidden parts too, is drawn once where nobody sees it, `ms` of it a frame: its pictures and letters are on the graphics card. */
export async function drawAll(all: Container[], turn = (): Promise<unknown> => nextFrame().then(() => true), ms = (): number => 0): Promise<void> {
  let end = performance.now() + ms();
  const stand = new Container();
  for (const c of all) {
    const p = c.parent!, at = p.getChildIndex(c);
    const hid: Container[] = [];
    const show = (n: Container): void => {
      if (!n.visible) hid.push(n);
      n.visible = true;
      for (const k of n.children) show(k);
    };
    show(c);
    drawAhead(c, stand);
    for (const n of hid) n.visible = false;
    p.addChildAt(c, at);
    if (performance.now() < end) continue;
    if (!(await turn())) break;
    end = performance.now() + ms();
  }
  stand.destroy();
}
