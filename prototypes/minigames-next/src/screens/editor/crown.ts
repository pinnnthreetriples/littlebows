// The way back to the list of screens (screens.ts): a small crown at the screen's edge over everything, while the owner's practice is
// on. A tap closes whatever is open and brings the list. Only the owner's file of the build has it.
import { Container } from "pixi.js";
import { app } from "../../core/app";
import { activeScene, back, navBusy, shut, top } from "../../core/nav";
import { onFrame } from "../../core/loop";
import { layout, onLayout } from "../../core/viewport";
import { editorLook } from "../../design/parts/editor";
import { stage } from "../../scenes/stage";
import { inPractice, onPractice } from "../../services/game";
import { notice } from "../../ui/notice";
import { capsule } from "../../ui/pixi/frames";
import { pic, pressable } from "../../ui/pixi/kit";
import { tk } from "./kit";

const C = editorLook.px.crown;
/** what the crown does; its part of the screen: a page over the canvas (the previews) takes the taps itself */
let tap = (): void => undefined;
export const tapCrown = (): void => tap();
export const onCrown = (x: number, y: number): boolean => !!crown?.visible && x < C.shown && Math.abs(y - crown.y) <= C.h / 2;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** the scene on the screen has nothing going on (a wheel that turns is seen to its end) */
function free(): boolean {
  const s = activeScene();
  if (s?.id === "home") return stage.home?.free() ?? true;
  if (s?.id === "room") return stage.room?.free() ?? true;
  return !s?.holdsBack?.();
}

let crown: Container | null = null;
let busy = false;

/** Closes every window, then opens the list; a game under way is waited for a little. */
async function leaveTo(open: () => unknown): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (let i = 0, all = 0; i < C.tries && all < C.most; all++) {
      if (!navBusy()) {
        i++;
        // the chests ask «точно закрыть?» on Back: their screen is closed from under the question
        if (!shut("deck")) {
          if (top()?.kind !== "scene") back();
          else if (free()) return void open();
        }
      }
      await wait(C.stepMs);
    }
    notice("alert", tk("editor.crownWait"));
  } finally {
    busy = false;
  }
}

/** Puts the crown on the page, for as long as the practice is on. `open`: opens the list of screens. */
export function wearCrown(open: () => unknown): void {
  if (crown) return;
  const c = (crown = new Container({ label: "crown" }));
  const glass = capsule(C.w, C.h), sign = pic("ch_crown", C.sign);
  glass.position.set(-(C.w - C.shown), -C.h / 2);
  sign.position.set(C.signX, 0);
  c.addChild(glass, sign);
  tap = () => void leaveTo(open);
  pressable(c, tap, { hit: { x: 0, y: -C.h / 2, w: C.shown, h: C.h } });
  const place = (): void => {
    const l = layout();
    c.position.set(0, Math.round(l.safe.top + (l.height - l.safe.top - l.safe.bottom) * C.at));
  };
  onLayout(place);
  place();
  const show = (): void => {
    c.visible = inPractice() && activeScene()?.id !== "editor";
    // over what came to the page after it (the sheets make their layer when the first of them opens)
    if (c.visible && app.stage.children[app.stage.children.length - 1] !== c) app.stage.addChild(c);
  };
  onFrame(show);
  onPractice(show);
  show();
}
