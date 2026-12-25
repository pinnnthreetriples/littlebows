// The window over the discount's page that asks before a discount nobody used is given up: the app's gold-framed panel, as the machine's own boards (games/reels/states/board.ts), with the sign's
// crest on its upper edge; what is lost, and two buttons one under the other: to stay is the green one, the first. Built ahead with the page.
import { Container, type RenderLayer, type Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { marqueeLook } from "../../design/parts/reelsMarquee";
import { ease, touch } from "../../design/tokens";
import { t as tr } from "../../services/i18n";
import { panel } from "../../ui/pixi/frames";
import { screenHit } from "../../ui/pixi/hit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sheen } from "../../ui/pixi/sheen";
import { sameSize, Sticker } from "../../ui/pixi/sticker";
import type { Acts } from "../reels/acts";
import { spr } from "../reels/parts";

const A = reelsLook.sale.ask, PX = reelsLook.sale.px, B = A.btn;

export class Ask extends Container {
  /** what leaps in; px of the main screen */
  private readonly body = new Container({ label: "askBody" });
  private readonly lamps: LampButton[] = [];
  private gem!: Sprite;
  private t = 0;
  /** `runs`, `over`: the page's layers for what runs over a button and for its glints: with the page's other lights they cost no draw call of their own */
  constructor(private readonly acts: Acts, private readonly lights: { runs: RenderLayer; over: RenderLayer }, private readonly answer: (stays: boolean) => void) {
    super({ label: "ask" });
    // a finger beside the buttons goes no farther than the window
    this.eventMode = "static";
    this.addChild(this.body);
    this.visible = false;
  }
  /** a piece a step; `shown`: how big a px of the main screen is on the screen here */
  steps(shown: number): (() => void)[] {
    const { body } = this, top = -A.h / 2, fit = A.w - 2 * A.padX;
    return [
      () => {
        const frame = panel(A.w, A.h, A.border), { crest } = marqueeLook, k = A.crest.k / PX;
        frame.position.set(-A.w / 2, top);
        this.gem = spr("rl_sc_gem", 0, top + A.crest.y + crest.gem.y * k, k);
        body.addChild(frame, spr("rl_sc_crest", 0, top + A.crest.y, k), this.gem);
      },
      () => {
        const title = new Sticker({ text: tr("sale.askTitle"), role: "btn", fit, shown });
        title.y = top + A.title;
        body.addChild(title);
      },
      () => {
        const line = new Sticker({ text: tr("sale.askLine"), role: "text", fit, shown });
        line.y = top + A.line;
        body.addChild(line);
      },
      ...[true, false].map((stays) => () => {
        const lamp = new LampButton(tr(stays ? "sale.stay" : "sale.close"), B.w, { h: B.h, tall: true, violet: !stays, shown, at: stays ? 0 : B.next, onTap: () => this.say(stays) });
        lamp.label = stays ? "stay" : "closeSale";
        lamp.y = top + B.y + (stays ? 0 : B.dy);
        screenHit(lamp, { x: -B.w / 2, y: -B.h / 2, w: B.w, h: B.h }, { y: (B.dy - B.h) / 2 });
        this.lamps.push(lamp);
        body.addChild(lamp);
        const [low, ...rest] = lamp.children.filter((c) => c.blendMode === "add");
        // the light under a button would be a draw call of its own between the panel and the button
        low.renderable = false;
        for (const c of rest) (c instanceof Sheen ? this.lights.runs : this.lights.over).attach(c);
        if (stays) return;
        sameSize(this.lamps.map((l) => l.word));
      }),
    ];
  }
  /** `top`: its upper edge on the stage at the highest, `mid`: its middle if there is room; `unit`: px of the screen a unit is.
   *  It does not shrink with the stage on a low screen: its words are read and a finger has to hit one of its buttons */
  place(x: number, mid: number, top: number, unit: number): void {
    const own = Math.max(PX, touch.min / (B.dy * unit));
    this.position.set(x, Math.max(mid, top + (A.h / 2) * own));
    this.scale.set(own);
  }
  open(): void {
    const { body, acts } = this;
    this.visible = true;
    this.eventMode = "static";
    this.t = 0;
    acts.to(body, { alpha: 1, duration: A.inS / 2, overwrite: true });
    acts.fromTo(body.scale, { x: A.from, y: A.from }, { ...ONE, duration: A.inS, ease: ease.pop, overwrite: true });
  }
  close(): void {
    const { body, acts } = this;
    this.eventMode = "none";
    acts.to(body.scale, { x: A.from, y: A.from, duration: A.outS, ease: ease.in, overwrite: true });
    acts.to(body, { alpha: 0, duration: A.outS, ease: ease.in, overwrite: true, onComplete: () => void (this.visible = false) });
  }
  /** it is not there, at once */
  hide(): void {
    this.visible = false;
    this.body.alpha = 0;
  }
  /** its buttons, for the checks */
  get buttons(): readonly LampButton[] {
    return this.lamps;
  }
  private say(stays: boolean): void {
    if (this.eventMode !== "static") return;
    haptic("press");
    this.answer(stays);
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    this.gem.rotation = A.crest.turn * Math.sin(this.t * A.crest.hz);
    for (const l of this.lamps) l.update(this.t);
  }
}
