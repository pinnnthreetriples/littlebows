// The editor's head and ground (old admin/screen.js: the «РЕДАКТОР» ribbon over the sunset), drawn by the app's one canvas
// under the see-through DOM screen: the day backdrop with its rays and dust, and the ribbon that waves. The ribbon stands
// in an empty slot of the DOM header and follows it as the screen scrolls (the header scrolls away, as in the old page);
// the game's one back arrow (ui/pixi/back.ts) stands the same way under the header's empty back button.
import gsap from "gsap";
import { Container } from "pixi.js";
import { layers } from "../../core/app";
import { onFrame } from "../../core/loop";
import { layout, onLayout } from "../../core/viewport";
import { editorLook } from "../../design/parts/editor";
import { ease, time, touch } from "../../design/tokens";
import { Backdrop } from "../../ui/pixi/backdrop";
import { Ribbon } from "../../ui/pixi/ribbon";
import { backArrow } from "../../ui/pixi/back";

const H = editorLook.head;

/** Draws the head under `slot` and the back arrow under `back`; returns what takes it away. */
export function editorHead(slot: HTMLElement, back: HTMLElement, title: string): () => void {
  const root = new Container({ label: "editorHead" });
  const bd = new Backdrop();
  const rib = new Ribbon(title, "legend");
  rib.scale.set(H.scale);
  const arrow = backArrow();
  root.addChild(bd, rib, arrow);
  // the DOM button takes the tap; the arrow under it sinks and springs back like every canvas button
  const press = (down: boolean) => (): void => {
    const k = down ? touch.pressScale : 1;
    gsap.to(arrow.scale, { x: k, y: k, duration: down ? time.pressDown : time.pressUp, ease: down ? ease.out : ease.pop, overwrite: true });
  };
  const down = press(true), up = press(false);
  back.addEventListener("pointerdown", down);
  for (const e of ["pointerup", "pointerleave", "pointercancel"]) back.addEventListener(e, up);
  layers.flight.addChild(root);
  const fit = (): void => bd.resize(layout().width, layout().height);
  fit();
  const offLayout = onLayout(fit);
  const offFrame = onFrame((_dt, now) => {
    const t = now / 1000; // not-look: ms to s
    bd.update(t);
    rib.update(t);
    const r = slot.getBoundingClientRect();
    rib.position.set(r.left + r.width / 2 - (H.box.w * H.scale) / 2, r.top);
    const b = back.getBoundingClientRect();
    arrow.position.set(b.left + b.width / 2, b.top + b.height / 2);
    arrow.arrow.scale.x = layout().rtl ? -1 : 1;
  });
  return () => {
    back.removeEventListener("pointerdown", down);
    for (const e of ["pointerup", "pointerleave", "pointercancel"]) back.removeEventListener(e, up);
    gsap.killTweensOf(arrow.scale);
    offFrame();
    offLayout();
    root.destroy({ children: true, context: true });
  };
}
