// What every tab of the editor is made of: a page drawn again from its state after each change (its pieces are cached, so this
// is cheap), with one open hint, a card of settings, and the two kinds of a setting (a number, a switch).
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { plate } from "../../ui/pixi/frames";
import { askNumber } from "./ask";
import { clear, errorBlock, hintBlock, reveal, settingRow, titleBlock, toggle, valueBox, type Block } from "./kit";

const E = editorLook.px;

/** What a tab asks of the screen it stands on. */
export interface Host {
  /** the finger is dragging the page: its lift is not a tap */
  moved(): boolean;
  /** a finger is on the page: `fn` is called once it is lifted, after its tap; false: there is none, and `fn` is not called */
  held(fn: () => void): boolean;
  /** the tab's height or its unsaved changes changed */
  changed(): void;
  /** the owner is about to be taken off the editor: false when he stays with what is not saved */
  mayLeave(): Promise<boolean>;
  /** everything is asked for again and every tab is built anew: a change here reaches the others */
  reload(): void;
  /** brings the piece at `y`, `h` tall (the tab's own px) into view */
  show(y: number, h: number): void;
}
export interface Tab {
  root: Container;
  readonly h: number;
  setW(w: number): void;
  /** it holds changes that are not saved yet */
  dirty(): boolean;
  /** it is shown again: what it tells of may have been changed on another tab */
  shown?(): void;
}

export interface Column { put(b: Block, fresh?: boolean): Block; space(d: number): void; readonly y: number; readonly h: number }
/** Blocks one under another, `gap` apart, `x` from the side; `space` adds room before the next one; a block that has just opened fades in. */
export function column(into: Container, x: number, gap: number, top = 0): Column {
  let y = top;
  return {
    put(b, fresh = false) {
      b.root.position.set(x, y);
      into.addChild(b.root);
      if (fresh) reveal(b.root);
      y += b.h + gap;
      return b;
    },
    space(d) {
      y += d;
    },
    get y() {
      return y;
    },
    get h() {
      return y > top ? y - gap : y;
    },
  };
}

/** A card `w` wide: `fill` puts its lines into a column that keeps the grid's padding on every side. */
export function card(w: number, fill: (col: Column, rw: number) => void, look: Parameters<typeof plate>[2] = E.card): Block {
  const root = new Container({ label: "card" }), col = column(root, E.pad, 0, E.pad);
  fill(col, w - 2 * E.pad);
  const h = col.h + E.pad;
  root.addChildAt(plate(w, h, look), 0);
  return { root, h };
}

export class Page implements Tab {
  readonly root = new Container({ label: "tab" });
  /** what is drawn again: `root` itself is faded in by the screen, and an answer that comes meanwhile must not stop that */
  private body = this.root.addChild(new Container({ label: "tabBody" }));
  h = 0;
  /** the open hint, and what has just opened (it fades in) */
  hint: string | null = null;
  fresh: string | null = null;
  constructor(public w: number, readonly host: Host, private draw: (col: Column) => void, readonly dirty: () => boolean = () => false) {}

  /** a tap that is not the end of a drag */
  tap = (fn: () => void) => (): void => void (!this.host.moved() && fn());
  /** drawn again after the tap is over: the tapped piece is taken apart by it */
  again = (): void => queueMicrotask(this.render);
  /** An answer may come while a finger is on a button: drawn anew now, the page would lose that tap. */
  render = (): void => {
    if (this.root.destroyed || this.host.held(this.render)) return;
    clear(this.body);
    const col = column(this.body, 0, E.gap);
    this.draw(col);
    this.h = col.h;
    this.fresh = null;
    this.host.changed();
  };
  setW(w: number): void {
    if (w === this.w) return;
    this.w = w;
    this.render();
  }
  /** saving: the page is dimmed and takes no taps */
  busy(on: boolean): void {
    this.root.alpha = on ? E.busyAlpha : 1;
    this.root.interactiveChildren = !on;
  }

  /** the «?» of the setting `id` */
  help(id: string): { on: boolean; tap: () => void } {
    return {
      on: this.hint === id,
      tap: this.tap(() => {
        this.hint = this.hint === id ? null : id;
        this.fresh = this.hint && `hint:${id}`;
        this.again();
      }),
    };
  }
  /** the hint of `id`, when open, under what was just put */
  hintOf(col: Column, id: string, text: string, w: number): void {
    if (this.hint === id) col.put(hintBlock(w, text), this.fresh === `hint:${id}`);
  }

  /** a group: its name (with a «?» when it has a hint of its own), one card with its lines, the server's refusal under it */
  group(col: Column, title: string, fill: (c: Column, rw: number) => void, o: { hint?: string; err?: string | null } = {}): void {
    const id = `group:${title}`;
    col.put(titleBlock(this.w, title, o.hint ? this.help(id) : undefined));
    if (o.hint) this.hintOf(col, id, o.hint, this.w);
    col.put(card(this.w, fill));
    if (o.err) col.put(errorBlock(this.w, o.err));
    col.space(E.group - E.gap);
  }

  /** a number: its name, a note, the value's box (a tap opens the keys), the «?» and its hint. `sheet`: a shorter name for the keys' ribbon */
  number(col: Column, rw: number, o: { id: string; title: string; sheet?: string; hint: string; value: number; min: number; max: number; note?: string; mid?: boolean; set: (n: number) => void }): void {
    const ask = this.tap(() => void askNumber({ title: o.sheet ?? o.title, value: o.value, min: o.min, max: o.max }).then((n) => n !== null && n !== o.value && o.set(n)));
    col.put(settingRow(rw, { title: o.title, help: this.help(o.id), note: o.note, control: valueBox(String(o.value), ask, o.mid ? "mid" : "num") }));
    this.hintOf(col, o.id, o.hint, rw);
  }
  /** a switch: its name, the switch, the «?» and its hint */
  toggle(col: Column, rw: number, o: { id: string; title: string; hint: string; value: boolean; set: (on: boolean) => void }): void {
    col.put(settingRow(rw, { title: o.title, help: this.help(o.id), control: toggle(o.value, this.tap(() => o.set(!o.value))) }));
    this.hintOf(col, o.id, o.hint, rw);
  }
}
