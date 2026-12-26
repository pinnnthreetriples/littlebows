// «Скидка сгорит!»: the window over the discount's page before it is given up. The number, what happens to it, one line under it; to stay is the green button, the first one. A tap
// beside the panel and Back both stay. One column, every gap from the spacing scale: design/parts/sale.ts `ask`.
import gsap from "gsap";
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import { stopTweens } from "../../core/tweens";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { uiLook } from "../../design/parts/ui";
import { ease, palette } from "../../design/tokens";
import { typeSet } from "../../design/type-set";
import { note } from "../../screens/sheets/parts";
import { panel } from "../../ui/pixi/frames";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";

const A = saleLook.ask, M = A.motion;
/** the height of capitals `px` tall in name: the gaps are measured between the letters themselves */
const caps = (px: number): number => 2 * uiLook.sticker.midK * px; // not-look: both halves

export class SaleAsk extends Container {
  readonly lamps: LampButton[];
  private readonly veil = new Sprite(Texture.WHITE);
  private readonly body = new Container({ label: "askBody" });
  constructor(W: number, H: number, percent: number, stay: () => void, close: () => void) {
    super({ label: "saleAsk" });
    // a narrow window takes the padding first, then the column: the letters and the buttons keep their size
    const { veil, body } = this, room = W - 2 * A.side, pad = room < A.column + 2 * A.pad ? A.narrow : A.pad, fit = Math.min(A.column, room - 2 * pad), w = fit + 2 * pad;
    // over the notch and the home bar too
    veil.tint = palette[A.veil];
    veil.setSize(3 * W, 3 * H); // not-look: more than the screen
    veil.position.set(-W, -H);
    veil.eventMode = "static";
    veil.on("pointertap", stay);
    const sum = new Sticker({ text: tk("sale.sum", { n: percent }), role: "win", zoom: A.zoom, fit }), title = new Sticker({ text: tk("sale.askTitle"), role: "big", fit });
    const line = note(tk("sale.askLine"), fit), lamp = (text: string, violet: boolean, onTap: () => void) => new LampButton(text, fit, { violet, h: A.button, onTap });
    this.lamps = [lamp(tk("sale.stay"), false, stay), lamp(tk("sale.close"), true, close)];
    const frame = A.button * uiLook.lampButton.frame.h, rows: [Container, number, number][] = [
      [sum, caps(typeSet.win.size * A.zoom), A.after.sum], [title, caps(typeSet.big.size), A.after.title], [line, line.height, A.after.line], [this.lamps[0], frame, A.between], [this.lamps[1], frame, 0],
    ];
    const h = rows.reduce((sumH, [, own, gap]) => sumH + own + gap, 2 * pad), back = panel(w, h, A.border);
    back.position.set(-w / 2, -h / 2);
    let y = pad - h / 2;
    for (const [node, own, gap] of rows) {
      node.y = y + own / 2;
      y += own + gap;
    }
    body.addChild(back, sum, title, line, ...this.lamps);
    body.position.set(W / 2, H / 2);
    // a finger on the panel itself is no tap beside it
    body.eventMode = "static";
    body.hitArea = new Rectangle(-w / 2, -h / 2, w, h);
    this.addChild(veil, body);
    this.visible = false;
  }
  open(): void {
    const { body, veil } = this;
    stopTweens(body, body.scale, veil);
    this.visible = true;
    this.interactiveChildren = true;
    body.alpha = 1;
    gsap.fromTo(veil, { alpha: 0 }, { alpha: A.veilAlpha, duration: M.outS, ease: ease.out });
    gsap.fromTo(body.scale, { x: M.from, y: M.from }, { ...trioLook.motion.unit, duration: M.inS, ease: ease.pop });
  }
  shut(): void {
    const { body, veil } = this;
    this.interactiveChildren = false;
    stopTweens(body, body.scale, veil);
    gsap.to(veil, { alpha: 0, duration: M.outS, ease: ease.out });
    gsap.to(body.scale, { x: M.from, y: M.from, duration: M.outS, ease: ease.in });
    gsap.to(body, { alpha: 0, duration: M.outS, ease: ease.in, onComplete: () => void (this.visible = false) });
  }
  update(t: number): void {
    if (this.visible) for (const l of this.lamps) l.update(t);
  }
}
