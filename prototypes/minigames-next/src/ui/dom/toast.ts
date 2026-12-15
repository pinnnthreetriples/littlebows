// A short message at the bottom (DOM: real text, any script, read by screen readers). One at a time. `top`: at the top
// instead, for a message that comes with a sheet rising from the bottom (it would cover the sheet's button).
import gsap from "gsap";
import { shellLook } from "../../design/parts/shell";
import { ease, time } from "../../design/tokens";

let el: HTMLDivElement | null = null;
export function toast(text: string, top = false): void {
  if (!el) {
    el = document.createElement("div");
    el.setAttribute("role", "status");
    el.style.cssText =
      "position:fixed;left:50%;transform:translateX(-50%);max-width:calc(100% - 48px);" +
      "padding:var(--sp-3) var(--sp-5);border-radius:var(--r-pill);background:var(--c-violet16);color:var(--c-white);" +
      "font:var(--fw-body-strong) var(--fs-body-strong)/var(--lh-body-strong) var(--ff-text);text-align:center;" +
      "box-shadow:0 0 0 1.5px var(--c-gold6),0 6px 14px rgb(var(--rgb-ink6) / .55);z-index:var(--z-toast);pointer-events:none;opacity:0";
    document.getElementById("ui")!.appendChild(el);
  }
  el.style.top = top ? "calc(var(--safe-top,0px) + 96px)" : "auto";
  el.style.bottom = top ? "auto" : "calc(var(--safe-bottom,0px) + 96px)";
  el.textContent = text;
  gsap.killTweensOf(el);
  gsap.timeline()
    .fromTo(el, { opacity: 0, y: shellLook.toast.enterY }, { opacity: 1, y: 0, duration: time.medium2, ease: ease.out })
    .to(el, { opacity: 0, y: shellLook.toast.leaveY, duration: time.medium2, ease: ease.in }, `+=${time.toast}`);
}
