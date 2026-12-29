// A generic bottom sheet: slides up (transform only), dim backdrop; closes by a backdrop tap, a drag down, Escape
// or Back (registered in the navigation history); by its cross where Telegram has no Back of its own (ui/pixi/back.ts). One sheet at a time.
import { shellLook } from "../../design/parts/shell";
import { popOverlay, pushOverlay } from "../../core/nav";
import { studio } from "../../design/parts/studio";
import { accent, sfx } from "../../core/sound";
import { hasBack, haptic } from "../../core/telegram";
import { t as tr, type Key } from "../../services/i18n";
import { installDomStyles } from "./styles";

const tk = (k: string, v?: Record<string, string | number>) => tr(k as Key, v);

export interface SheetOptions {
  title: string;
  body: HTMLElement;
  /** a main button under the body; no onClick = just closes */
  cta?: { label: string; onClick?: () => void | Promise<void> };
  /** the violet (secondary / night) variant */
  violet?: boolean;
}
export interface SheetHandle {
  close(): void;
  done: Promise<void>;
  /** the cta button, if any (to disable / relabel it) */
  cta: HTMLButtonElement | null;
  /** greys out the buttons while a request runs */
  busy(on: boolean): void;
}

let current: SheetHandle | null = null;
let seq = 0;

export const ui = (): HTMLElement => document.getElementById("ui") ?? document.body;

/** A jelly button: `kind` green (default), violet, gold, danger. */
export function button(label: string, kind: "" | "violet" | "gold" | "danger" = "", wide = true): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `dm-btn ${kind} ${wide ? "wide" : ""}`.trim();
  b.textContent = label;
  return b;
}

const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

export function openSheet(o: SheetOptions): SheetHandle {
  installDomStyles();
  current?.close();
  const id = `sheet-${++seq}`;
  const dim = document.createElement("div");
  dim.className = "dm-dim";
  const sheet = document.createElement("div");
  sheet.className = `dm-sheet${o.violet ? " violet" : ""}`;
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", o.title);
  sheet.tabIndex = -1;
  const head = document.createElement("div");
  head.className = "dm-head";
  const h = document.createElement("h2");
  h.textContent = o.title;
  head.append(h);
  const x = hasBack() ? null : document.createElement("button");
  if (x) {
    x.type = "button";
    x.className = "dm-icon";
    x.setAttribute("aria-label", tk("sheet.close"));
    x.innerHTML = CROSS;
    head.append(x);
  }
  const body = document.createElement("div");
  body.className = "dm-body";
  body.appendChild(o.body);
  let cta: HTMLButtonElement | null = null;
  if (o.cta) {
    cta = button(o.cta.label, o.violet ? "violet" : "");
    body.appendChild(cta);
  }
  sheet.append(head, body);
  ui().append(dim, sheet);

  const opener = document.activeElement as HTMLElement | null;
  let closed = false;
  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));

  const close = (): void => {
    if (closed) return;
    closed = true;
    popOverlay(id);
    document.removeEventListener("keydown", onKey, true);
    sheet.style.transform = "";
    sheet.classList.remove("on", "drag");
    dim.classList.remove("on");
    if (current === handle) current = null;
    let ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      dim.remove();
      sheet.remove();
      opener?.focus?.({ preventScroll: true });
      finish();
    };
    sheet.addEventListener("transitionend", end, { once: true });
    setTimeout(end, shellLook.sheet.closeFallbackMs);
  };
  const handle: SheetHandle = {
    close,
    done,
    cta,
    busy(on) {
      sheet.classList.toggle("dm-busy", on);
      sheet.setAttribute("aria-busy", String(on));
    },
  };

  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      const f = [...sheet.querySelectorAll<HTMLElement>("button:not([disabled]),[tabindex='0'],a[href],input,textarea,video")].filter((n) => n.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    }
  }
  document.addEventListener("keydown", onKey, true);

  dim.addEventListener("click", close);
  x?.addEventListener("click", close);
  if (cta && o.cta) {
    const act = o.cta.onClick;
    cta.addEventListener("click", () => {
      if (!act) return close();
      handle.busy(true);
      Promise.resolve(act()).finally(() => handle.busy(false));
    });
  }

  // drag down by the head
  let y0 = 0, t0 = 0, dy = 0, dragging = false;
  head.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragging = true;
    y0 = e.clientY;
    t0 = e.timeStamp;
    dy = 0;
    head.setPointerCapture(e.pointerId);
    sheet.classList.add("drag");
  });
  head.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const release = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove("drag");
    const fast = dy / Math.max(1, e.timeStamp - t0) > shellLook.sheet.flingSpeed;
    if (dy > 100 || (fast && dy > shellLook.sheet.flingMin)) close();
    else sheet.style.transform = "";
  };
  head.addEventListener("pointerup", release);
  head.addEventListener("pointercancel", release);

  pushOverlay("sheet", id, close);
  accent("lift");
  // Wait for a click so scrolling the sheet over a control stays silent.
  sheet.addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button:enabled");
    if (!b) return;
    const kind = b === x ? "close" : b.classList.contains("gold") ? "gold" : b.classList.contains("violet") ? "violet" : "green";
    const [name, gain, pitch] = studio.surfaces[kind];
    sfx(name, 0, gain, pitch);
  }, true);
  haptic("press");
  current = handle;
  // two frames: the closed position must be painted before the slide starts
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (closed) return;
      dim.classList.add("on");
      sheet.classList.add("on");
      sheet.focus({ preventScroll: true });
    }),
  );
  return handle;
}
