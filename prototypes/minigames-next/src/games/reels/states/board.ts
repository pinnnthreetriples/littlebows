// The board: the machine's own words over the reels. A prize that came by itself waits here for one tap, its pictures are on their way, the prizes are
// over, the days of the withdrawal have begun, several videos are chosen for at once. One panel, made ahead in steps with the words of every face, so
// nothing is made in the frame it opens.
import { Container, Rectangle } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { Step } from "../../../core/ahead";
import { reelsLook } from "../../../design/parts/reels";
import { statesLook } from "../../../design/parts/reelsStates";
import { ease } from "../../../design/tokens";
import { words } from "../../../i18n/reels/ru";
import { type Frame, panel } from "../../../ui/pixi/frames";
import { lampBakes, LampButton, violetGlassSteps } from "../../../ui/pixi/lampButton";
import { Sticker } from "../../../ui/pixi/sticker";
import type { Acts } from "../acts";

const B = statesLook.board, PX = reelsLook.sale.px, MID = reelsLook.stage.w / 2, ROWS = 4;
export type Face = keyof typeof words.boards;
/** `main`: its green button, or a tap on a board with one button; `other`: the second button; null: it was put away */
export type Answer = "main" | "other" | null;
/** one tap anywhere on them, or on the emerald, starts what waits */
const CALLS: readonly Face[] = ["video", "sale", "gears"];
interface Made { node: Container; title: Sticker; line: Sticker; lamps: LampButton[] }

export class Board extends Container {
  private readonly faces = {} as Record<Face, Made>;
  private readonly body = new Container({ label: "boardBody" });
  private readonly frames: Frame[] = [];
  private face: Face | null = null;
  private done: ((a: Answer) => void) | null = null;
  /** s since it came */
  private t = 0;
  private from = 0;
  private tall = 0;
  private at: number = B.at.mid;
  constructor(private readonly acts: Acts) {
    super({ label: "board" });
    this.body.scale.set(PX);
    this.addChild(this.body);
    this.visible = false;
    this.eventMode = "static";
    this.on("pointertap", () => this.press());
  }
  /** `shown`: how big one px of the main screen is here (the letters are drawn for it) */
  steps(shown: number): Step[] {
    const names = Object.keys(words.boards) as Face[];
    return [
      // (who comes in before the home has rested finds the violet glass not yet made: 200 ms in one frame of a slow phone)
      ...violetGlassSteps(),
      ...[B.low, B.tall].map((h) => () => {
        const f = panel(B.w, h, B.border);
        f.position.set(-B.w / 2, -h / 2);
        this.frames.push(f);
        this.body.addChildAt(f, 0);
      }),
      ...names.flatMap((name) => this.make(name, shown)),
    ];
  }
  /** a face: each of its lines, each picture of its buttons and each button is a step */
  private make(name: Face, shown: number): Step[] {
    const { title, line, btns } = words.boards[name], fit = B.w - 2 * B.padX, top = -(btns.length ? B.tall : B.low) / 2, two = btns.length > 1, w = two ? B.btn.half : B.btn.w;
    const node = new Container({ label: name }), lamps: LampButton[] = [];
    let head!: Sticker, under!: Sticker;
    node.visible = false;
    return [
      () => {
        head = new Sticker({ text: title, role: "btn", fit, shown });
        head.y = top + B.title;
      },
      () => {
        under = new Sticker({ text: line, role: "text", fit, shown });
        under.y = top + B.line;
      },
      ...btns.flatMap((text, i) => [...lampBakes(w, i > 0), () => {
        const lamp = new LampButton(text, w, { small: two, violet: i > 0, shown, at: B.light.at + i * B.light.next, onTap: () => this.answer(i ? "other" : "main") });
        lamp.label = i ? "boardOther" : "boardMain";
        lamp.position.set(two ? (i ? B.btn.side : -B.btn.side) : 0, -top - B.btn.up);
        lamps.push(lamp);
      }]),
      () => {
        node.addChild(head, under, ...lamps);
        this.body.addChild(node);
        this.faces[name] = { node, title: head, line: under, lamps };
      },
    ];
  }
  /** The words with a number in them, before the board is asked for. */
  write(face: Face, part: "title" | "line", text: string): void {
    const word = this.faces[face][part];
    if (word.text !== text) word.text = text;
  }
  /** what it says now (null: it is not there) */
  get says(): Face | null {
    return this.face;
  }
  /** a prize waits under it for one tap */
  get calls(): boolean {
    return !!this.face && CALLS.includes(this.face);
  }
  /** `rows`: where what is won stands (0: the top row): the board leaves it in sight. Resolves with the answer. */
  open(face: Face, rows: readonly number[] = []): Promise<Answer> {
    this.end(null);
    this.acts.to(this, { alpha: 0, duration: 0, overwrite: true });
    this.face = face;
    this.t = 0;
    const two = words.boards[face].btns.length > 0, h = two ? B.tall : B.low;
    for (const n of Object.keys(this.faces) as Face[]) this.faces[n].node.visible = n === face;
    this.frames.forEach((f, i) => (f.visible = two === i > 0));
    for (const l of this.faces[face].lamps) l.scale.set(1); // not-look: its own size, a press may have been cut
    this.hitArea = new Rectangle((-B.w / 2) * PX, (-h / 2) * PX, B.w * PX, h * PX);
    const mean = rows.reduce((a, r) => a + r, 0) / (rows.length || 1);
    this.at = !rows.length ? B.at.mid : mean < (ROWS - 1) / 2 ? B.at.down : B.at.up;
    this.seat();
    this.visible = true;
    this.acts.to(this, { alpha: 1, duration: B.in.fadeS, overwrite: true });
    this.acts.fromTo(this.scale, { x: B.in.k, y: B.in.k }, { x: 1, y: 1, duration: B.in.s, ease: ease.pop, overwrite: true }); // not-look: its own size
    haptic("land");
    return new Promise((done) => (this.done = done));
  }
  /** The emerald, or a tap beside the button of a prize that waits. */
  press(): void {
    if (this.calls) this.answer("main");
  }
  private answer(a: Answer): void {
    if (!this.face || this.t < statesLook.deafS) return;
    haptic("press");
    this.end(a);
  }
  close(): void {
    this.end(null);
  }
  private end(a: Answer): void {
    if (!this.face) return;
    this.face = null;
    const { done, acts } = this;
    this.done = null;
    acts.to(this.scale, { x: B.out.k, y: B.out.k, duration: B.out.s, ease: ease.in, overwrite: true });
    acts.to(this, { alpha: 0, duration: B.out.s, overwrite: true, onComplete: () => void (this.visible = false) });
    done?.(a);
  }
  /** the field, units */
  place(top: number, bottom: number): void {
    this.from = top;
    this.tall = bottom - top;
    this.seat();
  }
  private seat(): void {
    this.position.set(MID, this.from + this.tall * this.at);
  }
  step(dt: number): void {
    if (!this.face) return;
    this.t += dt;
    const { lamps } = this.faces[this.face];
    for (let i = 0; i < lamps.length; i++) lamps[i].update(this.t);
  }
}
