// The editor's head and ground (old admin/screen.js: the «РЕДАКТОР» ribbon over the sunset), drawn by the app's one canvas
// under the see-through DOM screen: the day backdrop with its rays and dust, and the ribbon that waves. The ribbon stands
// in an empty slot of the DOM header and follows it as the screen scrolls (the header scrolls away, as in the old page).
import { Container } from "pixi.js";
import { layers } from "../../core/app";
import { onFrame } from "../../core/loop";
import { layout, onLayout } from "../../core/viewport";
import { editorLook } from "../../design/parts/editor";
import { Backdrop } from "../../ui/pixi/backdrop";
import { Ribbon } from "../../ui/pixi/ribbon";

const H = editorLook.head;

/** Draws the head under `slot`; returns what takes it away. */
export function editorHead(slot: HTMLElement, title: string): () => void {
  const root = new Container({ label: "editorHead" });
  const bd = new Backdrop();
  const rib = new Ribbon(title, "legend");
  rib.scale.set(H.scale);
  root.addChild(bd, rib);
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
  });
  return () => {
    offFrame();
    offLayout();
    root.destroy({ children: true, context: true });
  };
}
