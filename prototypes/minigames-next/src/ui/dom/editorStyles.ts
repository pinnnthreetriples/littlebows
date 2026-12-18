// Styles of the owner's tools of «🎞 Пробники» (screens/editor/samples.ts): the text field, the on/off choice, the question and the
// rows of buttons. Only the design system's variables and editorLook; logical properties, so dir="rtl" mirrors everything.
// The editor itself is drawn in Pixi (screens/editor.ts) and has no CSS.
import { editorLook } from "../../design/parts/editor";

const C = editorLook.css;
const css = `
/* two buttons in a row of a narrow phone: the longest word stays whole */
.ed-pair .dm-btn{padding-inline:var(--sp-2);font-size:var(--fs-caption)}
.ed-add{display:grid;justify-items:center}
.ed-fld{display:grid;gap:var(--sp-1);min-inline-size:0;align-content:start}
.ed-fl{display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-1);font:var(--fw-small) var(--fs-small)/var(--lh-small) var(--ff-display);color:var(--c-violet2);overflow-wrap:anywhere}
.ed-box{display:flex;align-items:stretch;border-radius:var(--r-md);overflow:hidden;
  background:rgb(var(--rgb-ink5) / ${C.fieldFillAlpha});box-shadow:inset 0 0 0 ${C.fieldRing}px rgb(var(--rgb-gold5) / ${C.fieldRingAlpha})}
.ed-fld:focus-within .ed-box{box-shadow:inset 0 0 0 ${C.fieldRing}px var(--c-gold5)}
.ed-tx{flex:1;min-inline-size:0;inline-size:100%;min-block-size:var(--tap);box-sizing:border-box;border:0;background:transparent;color:var(--c-white);outline:0;resize:none;
  padding:var(--sp-2) var(--sp-3);font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text)}
.ed-seg{display:grid;grid-template-columns:repeat(auto-fit,minmax(${C.flowMin}px,1fr));border-radius:var(--r-xl);gap:var(--sp-1);padding:var(--sp-1);
  background:rgb(var(--rgb-ink5) / ${C.segFillAlpha})}
.ed-seg.off{opacity:${C.busyOpacity};pointer-events:none}
.ed-so{min-block-size:var(--tap);padding:0 var(--sp-2);border:0;border-radius:var(--r-pill);background:transparent;color:var(--c-violet2);cursor:pointer;
  font:var(--fw-label) var(--fs-small)/var(--lh-small) var(--ff-display);overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent;
  transition:background var(--t-medium2) var(--e-out),color var(--t-medium2) var(--e-out)}
.ed-so[aria-checked=true]{background:linear-gradient(var(--c-gold4),var(--c-gold9) ${C.segOnMid}%,var(--c-gold10));color:var(--c-orange9)}
.ed-seg.ed-two{grid-template-columns:repeat(2,minmax(0,1fr))}
.ed-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(${C.flowMin}px,1fr));gap:var(--sp-2)}
.ed-ask{display:grid;gap:var(--sp-3)}
@media (prefers-reduced-motion:reduce){.ed-so{transition-duration:${C.reducedMs}ms}}
`;

let done = false;
export function installEditorStyles(): void {
  if (done || typeof document === "undefined") return;
  done = true;
  const el = document.createElement("style");
  el.id = "editor-styles";
  el.textContent = css;
  document.head.appendChild(el);
}
