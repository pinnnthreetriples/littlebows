// «СВОЯ СУММА» of «ПОПОЛНИТЬ» (owner 2026-12-19): the number is typed with the phone's own digit keyboard. A field no one
// sees lies over the pill and takes the keys; the pill shows the number in the game's letters with a caret after it. The
// number stays in the bot's bounds (a bigger one stops at the top, a smaller one comes up to the bottom when the field is
// left); left empty, the pack picked before comes back. A press that changed the amount so does not pay it: the player sees the new one
// first. The keyboard covers the bottom of the screen: the sheet rises over it.
import { Graphics, Point, type Container, type Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { palette } from "../../design/tokens";
import { topupMax, topupMin } from "../../services/game";
import { ui } from "../../ui/dom/sheet";
import type { Sheet } from "./base";
import type { SmallButton } from "./parts";

const U = sheetsLateLook.topup, O = U.own, C = O.caret, LIFT = sheetsLook.motion.lift;

/** one amount on the sheet: its violet pill at rest, the green one when picked, the tick and the light under it */
export interface Cell { node: Container; rest: SmallButton; on: Container; tick: Sprite; halo: Sprite }

export interface OwnField {
  /** the pill was tapped: it is picked and the keyboard comes */
  start(): void;
  /** the field is left (the number is kept) */
  stop(): void;
  value(): number;
  /** the press going on now left the field and changed the amount (raised to the least one, or back to the pack picked before) */
  corrected(): boolean;
  tick(t: number): void;
}

interface Hooks {
  picked(): boolean;
  pick(): void;
  /** the green pill with this number (0: none yet) in place of the last one */
  show(v: number): SmallButton;
  empty(): void;
}

/** `cell`: the own amount's pill, `w` wide (`first`: the green one it shows now); `keep`: the panel's line (its own px) that
 *  must stay over the keyboard. */
export function ownField(s: Sheet, cell: Cell, first: SmallButton, w: number, keep: number, h: Hooks): OwnField {
  const min = topupMin(), max = topupMax();
  let v = 0, input: HTMLInputElement | null = null, backTimer = 0, fixed = false, fixedAt = 0;
  const caret = new Graphics().roundRect(0, 0, C.w, C.h, C.r).fill({ color: palette[C.color] });
  caret.visible = false;
  cell.node.addChild(caret);
  const place = (pill: SmallButton): void => {
    // right after the number; with no number yet, right before the star
    const x = v ? pill.word.x + pill.word.textWidth / 2 + C.gap : w / 2 - U.packs.star / 2 - C.gap - C.w;
    caret.position.set(x, (U.packs.h - C.h) / 2);
  };
  place(first);
  const set = (next: number): void => {
    v = next;
    place(h.show(v));
  };
  const box = (): { x: number; y: number; w: number; h: number } => {
    const a = cell.node.toGlobal(new Point(0, 0)), b = cell.node.toGlobal(new Point(w, U.packs.h));
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  };
  const vv = window.visualViewport;
  const fit = (): void => {
    if (input && vv) s.keepOver(keep, vv.offsetTop + vv.height);
  };
  const outside = (e: PointerEvent): void => {
    if (e.target === input) return;
    // a tap on the pill itself keeps the keyboard up
    const r = box();
    if (e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h) return;
    fixed = v < min;
    fixedAt = e.timeStamp;
    if (fixed) addEventListener("pointerdown", next, true);
    stop();
  };
  // (added while this very press is told of: it hears the next one)
  const next = (e: PointerEvent): void => {
    if (e.timeStamp === fixedAt) return;
    removeEventListener("pointerdown", next, true);
    fixed = false;
  };
  function stop(): void {
    const el = input;
    if (!el) return;
    input = null;
    removeEventListener("pointerdown", outside, true);
    el.remove();
    caret.visible = false;
    if (!v) h.empty();
    else if (v < min) set(min);
    // the panel comes down once the keyboard had time to go: a tap that left the field must not see its button slide away
    clearTimeout(backTimer);
    backTimer = window.setTimeout(() => input || s.lift(0), LIFT.back * 1000);
  }
  function start(): void {
    if (!h.picked()) h.pick();
    if (input) return input.focus();
    const el = (input = document.createElement("input"));
    el.type = "text";
    el.inputMode = "numeric";
    el.pattern = "[0-9]*";
    el.autocomplete = "off";
    el.enterKeyHint = "done";
    el.value = v ? String(v) : "";
    el.setAttribute("aria-label", cell.rest.word.text);
    // seen by no one (the pill shows the number); body-size letters: a smaller field makes iOS zoom the page in
    el.style.cssText = "position:fixed;opacity:0;margin:0;padding:0;border:0;background:none;z-index:var(--z-modal);" +
      "font:var(--fw-body) var(--fs-body)/1 var(--ff-body)";
    const r = box();
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    el.addEventListener("input", () => {
      // (no maxLength: it cut a pasted «10 000» before its space was gone)
      const n = Math.min(max, Number(el.value.replace(/\D/g, "").slice(0, O.digits)) || 0);
      el.value = n ? String(n) : "";
      if (n !== v) set(n);
    });
    el.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" || e.key === "Escape") el.blur();
    });
    el.addEventListener("blur", stop);
    ui().append(el);
    el.focus();
    caret.visible = true;
    addEventListener("pointerdown", outside, true);
  }
  vv?.addEventListener("resize", fit);
  vv?.addEventListener("scroll", fit);
  void s.done.then(() => {
    stop();
    removeEventListener("pointerdown", next, true);
    clearTimeout(backTimer);
    vv?.removeEventListener("resize", fit);
    vv?.removeEventListener("scroll", fit);
  });
  return {
    start,
    stop,
    value: () => v,
    corrected: () => fixed,
    tick(t) {
      if (!input) return;
      caret.alpha = Math.sin((t / C.period) * Math.PI * 2) > 0 ? 1 : 0;
      // the field follows the pill (the panel rises over the keyboard)
      const r = box();
      input.style.top = `${r.y}px`;
    },
  };
}
