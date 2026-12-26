// The board: the machine's own words over the reels. A discount or gears that came by themselves wait here for one tap, its pictures are on their way, the prizes are
// over, the days of the withdrawal have begun, several videos are chosen for at once. One panel, made ahead in steps with the words of every face, so
// nothing is made in the frame it opens.
import { Container, Rectangle, RenderLayer } from "pixi.js";
import { sfx } from "../../../core/sound";
import { haptic } from "../../../core/telegram";
import type { Step } from "../../../core/ahead";
import { reelsLook } from "../../../design/parts/reels";
import { type Blow, boardLook } from "../../../design/parts/reelsBoard";
import { statesLook } from "../../../design/parts/reelsStates";
import { words } from "../../../i18n/reels/ru";
import { type Frame, panel } from "../../../ui/pixi/frames";
import { lampBakes, LampButton, violetGlassSteps } from "../../../ui/pixi/lampButton";
import { Sheen } from "../../../ui/pixi/sheen";
import { Sticker } from "../../../ui/pixi/sticker";
import { BoardMoves, type Manner, type Parts } from "./boardMoves";

const B = statesLook.board, PX = reelsLook.sale.px, MID = reelsLook.stage.w / 2, ROWS = 4;
export type Face = keyof typeof words.boards;
/** `main`: its green button, or a tap on a board with one button; `other`: the second button; null: it was put away */
export type Answer = "main" | "other" | null;
/** one tap anywhere on them, or on the emerald, starts what waits */
const CALLS: readonly Face[] = ["sale", "gears"];
const manner = (f: Face): Manner => (f === "coming" ? "soon" : f === "over" || f === "saved" ? "sad" : "glad");
interface Made extends Parts { lamps: LampButton[]; tall: boolean }

export class Board extends Container {
  private readonly faces = {} as Record<Face, Made>;
  private readonly body = new Container({ label: "boardBody" });
  /** all that shines under the buttons, then all that shines over them: two buttons cost no more draw calls than one */
  private readonly under = new RenderLayer();
  private readonly over = new RenderLayer();
  private readonly frames: Frame[] = [];
  private face: Face | null = null;
  /** what is seen of it: it is still there on its way out, and as it turns over */
  private seen: Face | null = null;
  private turned: Face | null = null;
  private readonly moves: BoardMoves;
  private done: ((a: Answer) => void) | null = null;
  /** s since it came, or since it goes */
  private t = 0;
  /** s since it came: the lights over its buttons */
  private clock = 0;
  private from = 0;
  private tall = 0;
  private at: number = B.at.mid;
  /** `feel`: its blow, for the theatre to answer */
  constructor(feel: (b: Blow) => void) {
    super({ label: "board" });
    this.body.addChild(this.under, this.over);
    this.body.scale.set(PX);
    this.addChild(this.body);
    this.moves = new BoardMoves(this.body, B.w, feel);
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
        head = new Sticker({ text: title, role: "btn", fit, shown, letters: true });
        head.y = top + B.title;
      },
      () => {
        under = new Sticker({ text: line, role: "text", fit, shown });
        under.y = top + B.line;
      },
      ...btns.flatMap((text, i) => [...lampBakes(w, i > 0), () => {
        const lamp = new LampButton(text, w, { small: two, violet: i > 0, shown, at: B.light.at + i * B.light.next, onTap: () => this.answer(i ? "other" : "main") });
        lamp.label = i ? "boardOther" : "boardMain";
        lamps.push(lamp);
      }]),
      () => {
        const at = lamps.map((_, i) => ({ x: two ? (i ? B.btn.side : -B.btn.side) : 0, y: -top - B.btn.up }));
        const seats = lamps.map((lamp, i) => {
          const seat = new Container({ label: "seat", position: at[i] });
          seat.addChild(lamp);
          return seat;
        });
        node.addChild(head, under, ...seats);
        this.body.addChildAt(node, this.body.getChildIndex(this.over));
        const shine = lamps.flatMap((l) => l.children.filter((c) => c.blendMode === "add")), lows = lamps.map((l) => l.children[0]);
        this.under.attach(...lows);
        for (const run of [false, true]) this.over.attach(...shine.filter((c) => !lows.includes(c) && c instanceof Sheen === run));
        this.faces[name] = { node, title: head, line: under, lineY: under.y, lamps, seats, at, tall: btns.length > 0, manner: manner(name) };
      },
    ];
  }
  /** The words with a number in them, before the board is asked for. */
  write(face: Face, part: "title" | "line" | "main" | "other", text: string): void {
    const f = this.faces[face], word = part === "main" ? f.lamps[0].word : part === "other" ? f.lamps[1].word : f[part];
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
    const was = this.face, f = this.faces[face], look = boardLook.faces[face];
    this.end(null);
    this.face = face;
    this.t = this.clock = 0;
    for (const l of f.lamps) l.scale.set(1); // not-look: its own size, a press may have been cut
    const mean = rows.reduce((a, r) => a + r, 0) / (rows.length || 1), h = f.tall ? B.tall : B.low;
    this.hitArea = new Rectangle((-B.w / 2) * PX, (-h / 2) * PX, B.w * PX, h * PX);
    this.at = !rows.length ? B.at.mid : mean < (ROWS - 1) / 2 ? B.at.down : B.at.up;
    this.seat();
    // one board after another: it turns over
    this.turned = was;
    this.show(was ?? face);
    this.moves.enter(f, was ? boardLook.ways.flip : boardLook.ways[look.in]);
    this.visible = true;
    return new Promise((done) => (this.done = done));
  }
  /** its words and the panel they stand on */
  private show(face: Face): void {
    const { tall } = this.faces[face];
    if (this.seen && this.seen !== face) this.moves.settle(this.faces[this.seen]);
    this.seen = face;
    for (const n of Object.keys(this.faces) as Face[]) this.faces[n].node.visible = n === face;
    this.frames.forEach((f, i) => (f.visible = tall === i > 0));
  }
  /** The emerald, or a tap beside the button of a prize that waits. */
  press(): void {
    if (this.calls) this.answer("main");
  }
  private answer(a: Answer): void {
    if (!this.face || this.t < statesLook.deafS) return;
    sfx("tap");
    haptic("press");
    this.end(a);
  }
  close(): void {
    this.end(null);
  }
  private end(a: Answer): void {
    const { face, done } = this;
    if (!face) return;
    this.show(face);
    this.face = this.turned = null;
    this.done = null;
    this.t = 0;
    const f = this.faces[face];
    this.moves.settle(f);
    this.moves.leave(boardLook.outs[boardLook.faces[face][a ?? "none"]], a ? Math.min(f.seats.length - 1, a === "other" ? 1 : 0) : -1);
    done?.(a);
  }
  /** something of it moves: the picture may not rest */
  get moving(): boolean {
    return this.visible && this.moves.moving;
  }
  /** the field, units */
  place(top: number, bottom: number): void {
    this.from = top;
    this.tall = bottom - top;
    this.seat();
  }
  private seat(): void {
    this.position.set(MID, this.from + this.tall * this.at);
    this.moves.room(this.face && this.faces[this.face].tall ? B.tall : B.low, (this.tall * this.at) / PX, (this.tall * (1 - this.at)) / PX);
  }
  step(dt: number): void {
    const { face, seen } = this;
    if (!seen || !this.visible) return;
    this.t += dt;
    this.clock += dt;
    if (this.turned && this.t >= boardLook.ways.flip.swap) {
      this.turned = null;
      this.show(face!);
    }
    if (this.moves.step(this.faces[face ?? seen], this.t)) return void (this.visible = false);
    // as it goes no light runs any more: what comes next has its own
    const { lamps } = this.faces[seen];
    for (let i = 0; i < lamps.length; i++) lamps[i].update(this.clock, !face);
  }
}
