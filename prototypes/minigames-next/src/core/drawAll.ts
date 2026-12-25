// Apart from core/ahead.ts: only the scenes that come later draw themselves whole, and the game's first script stays small (tools/size-budget.mjs).
import { Container } from "pixi.js";
import { drawAhead } from "./ahead";
import { nextFrame } from "./loop";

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
