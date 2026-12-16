// A short message (DOM: real text, any script, read by screen readers). One at a time. It lives `shellLook.toast.life`
// seconds by the wall clock (CSS transitions and a timer, not GSAP: a slow page whose frames GSAP stretches kept it
// over the tiles for more than 10 s). At the bottom; `avoid` (screen px, e.g. the tapped tile) moves it off that box;
// "top": at the top instead, for a message that comes with a sheet rising from the bottom (it would cover its button).
import { shellLook } from "../../design/parts/shell";
import { cssEase } from "../../design/css";
import { time } from "../../design/tokens";

const T = shellLook.toast;
let el: HTMLDivElement | null = null;
let hide = 0;
let gone = 0;
const MOVE = `opacity ${time.medium2}s ${cssEase.out},transform ${time.medium2}s ${cssEase.out}`;

export function toast(text: string, avoid?: { y: number; height: number } | "top"): void {
  if (!el) {
    el = document.createElement("div");
    el.setAttribute("role", "status");
    el.style.cssText =
      "position:fixed;left:0;right:0;margin-inline:auto;width:fit-content;max-width:calc(100% - 48px);" +
      "padding:var(--sp-3) var(--sp-5);border-radius:var(--r-pill);background:var(--c-violet16);color:var(--c-white);" +
      "font:var(--fw-body-strong) var(--fs-body-strong)/var(--lh-body-strong) var(--ff-text);text-align:center;" +
      "box-shadow:0 0 0 1.5px var(--c-gold6),0 6px 14px rgb(var(--rgb-ink6) / .55);z-index:var(--z-toast);pointer-events:none;opacity:0";
    document.getElementById("ui")!.appendChild(el);
  }
  const box = el;
  box.textContent = text;
  clearTimeout(hide);
  clearTimeout(gone);
  // at the bottom; over a box to avoid it goes just above it, or under it when there is no room above
  box.style.top = box.style.bottom = "";
  const bottom = `calc(var(--safe-bottom,0px) + ${T.bottom}px)`;
  if (!avoid) box.style.bottom = bottom;
  else if (avoid === "top") box.style.top = `calc(var(--safe-top,0px) + ${T.top}px)`;
  else if (avoid.y - T.gap - box.offsetHeight > T.minTop) box.style.bottom = `${innerHeight - avoid.y + T.gap}px`;
  else box.style.top = `${avoid.y + avoid.height + T.gap}px`;
  // from below into its place, then away
  box.style.transition = "none";
  box.style.opacity = "0";
  box.style.transform = `translateY(${T.enterY}px)`;
  void box.offsetHeight;
  box.style.transition = MOVE;
  box.style.opacity = "1";
  box.style.transform = "none";
  hide = window.setTimeout(() => {
    box.style.opacity = "0";
    box.style.transform = `translateY(${T.leaveY}px)`;
  }, (T.life - time.medium2) * 1000);
  gone = window.setTimeout(() => (box.textContent = ""), T.life * 1000);
}
