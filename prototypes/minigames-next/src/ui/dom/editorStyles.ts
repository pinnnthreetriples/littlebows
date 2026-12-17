// Styles of the owner's editor (src/screens/editor.ts), injected once with its screen. Only the design system's variables and editorLook;
// logical properties, so dir="rtl" mirrors everything; numbers carry direction:ltr.
import { editorLook } from "../../design/parts/editor";

const C = editorLook.css;
const css = `
.ed-screen{outline:0;background:none}
.ed-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-2)}
.ed-tabs .dm-btn{inline-size:100%}
/* two buttons in a row of a narrow phone: the longest word stays whole */
.ed-tabs .dm-btn,.ed-pair .dm-btn{padding-inline:var(--sp-2);font-size:var(--fs-caption)}
.ed-sec{display:grid;gap:var(--sp-3)}
.ed-sec[hidden]{display:none}
.ed-in{animation:ed-in var(--t-long1) var(--e-out)}
@keyframes ed-in{from{opacity:0;transform:translateY(${C.enterY}px)}to{opacity:1;transform:none}}
.ed-hd{text-align:center}
.ed-count{margin-block-start:calc(var(--sp-2) * -1)}
.ed-count b{color:var(--c-gold5)}
.ed-list{display:grid;gap:var(--sp-3)}
.ed-add{display:grid;justify-items:center}
.ed-row{padding:${C.cardPad};gap:var(--sp-2)}
.ed-row.off{opacity:${C.offOpacity}}
.ed-row.ed-busy{opacity:${C.busyOpacity}}
.ed-row.ed-busy .ed-fld,.ed-row.ed-busy .ed-seg{pointer-events:none}
.ed-line{display:flex;align-items:center;gap:var(--sp-2)}
.ed-line .dm-bar{flex:1;min-inline-size:0}
.ed-n{flex:none;inline-size:${C.numW};text-align:center;font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);color:var(--c-gold5)}
.ed-pic{flex:none;display:flex;align-items:center;justify-content:center;inline-size:${C.picSize}px;block-size:${C.picSize}px}
.ed-pic canvas{max-inline-size:100%;max-block-size:100%}
.ed-pct{flex:none;min-inline-size:${C.pctMin}px;text-align:center;font:var(--fw-label) var(--fs-caption)/var(--lh-label) var(--ff-display);color:var(--c-gold5)}
.ed-btns{display:flex;gap:var(--sp-1);flex:none}
.ed-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-2)}
.ed-fields>:last-child:nth-child(odd){grid-column:1 / -1}
.ed-fld{display:grid;gap:var(--sp-1);min-inline-size:0;align-content:start}
.ed-fl{display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-1);font:var(--fw-small) var(--fs-small)/var(--lh-small) var(--ff-display);color:var(--c-violet2);overflow-wrap:anywhere}
.ed-fl .h{font-family:var(--ff-text);color:var(--c-gold3)}
.ed-box{display:flex;align-items:stretch;border-radius:var(--r-md);overflow:hidden;
  background:rgb(var(--rgb-ink5) / ${C.fieldFillAlpha});box-shadow:inset 0 0 0 ${C.fieldRing}px rgb(var(--rgb-gold5) / ${C.fieldRingAlpha})}
.ed-fld:focus-within .ed-box{box-shadow:inset 0 0 0 ${C.fieldRing}px var(--c-gold5)}
.ed-fld.err .ed-box{box-shadow:inset 0 0 0 ${C.fieldRing}px var(--c-red1)}
.ed-fb{flex:none;inline-size:var(--tap);min-block-size:var(--tap);padding:0;border:0;background:transparent;color:var(--c-gold5);cursor:pointer;
  display:grid;place-items:center;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.ed-fb:active{background:rgb(var(--rgb-gold5) / ${C.gripAlpha})}
.ed-fb:disabled{opacity:${C.offOpacity}}
.ed-fb svg{inline-size:${C.stepIcon}px;block-size:${C.stepIcon}px;fill:none;stroke:currentColor;stroke-width:${C.stepStroke};stroke-linecap:round;stroke-linejoin:round}
input.ed-in{flex:1;min-inline-size:0;inline-size:100%;border:0;border-radius:0;background:transparent;color:var(--c-white);text-align:center;outline:0;padding:0;
  font:var(--fw-balance) var(--fs-balance)/var(--lh-balance) var(--ff-display);appearance:textfield;-moz-appearance:textfield}
input.ed-in::-webkit-inner-spin-button,input.ed-in::-webkit-outer-spin-button{appearance:none;margin:0}
input.ed-in::placeholder{color:var(--c-violet2);opacity:${C.hintAlpha}}
.ed-tx{flex:1;min-inline-size:0;inline-size:100%;min-block-size:var(--tap);box-sizing:border-box;border:0;background:transparent;color:var(--c-white);outline:0;resize:none;
  padding:var(--sp-2) var(--sp-3);font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text)}
input.ed-in:read-only{opacity:${C.busyOpacity}}
.ed-fe{margin:0;font:var(--fw-small) var(--fs-small)/var(--lh-small) var(--ff-text);color:var(--c-red1)}
.ed-fe[hidden]{display:none}
.ed-seg{display:grid;grid-template-columns:repeat(auto-fit,minmax(${C.flowMin}px,1fr));border-radius:var(--r-xl);gap:var(--sp-1);padding:var(--sp-1);
  background:rgb(var(--rgb-ink5) / ${C.segFillAlpha})}
.ed-seg.off{opacity:${C.busyOpacity};pointer-events:none}
.ed-so{min-block-size:var(--tap);padding:0 var(--sp-2);border:0;border-radius:var(--r-pill);background:transparent;color:var(--c-violet2);cursor:pointer;
  font:var(--fw-label) var(--fs-small)/var(--lh-small) var(--ff-display);overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent;
  transition:background var(--t-medium2) var(--e-out),color var(--t-medium2) var(--e-out)}
.ed-so[aria-checked=true]{background:linear-gradient(var(--c-gold4),var(--c-gold9) ${C.segOnMid}%,var(--c-gold10));color:var(--c-orange9)}
.ed-seg.ed-two{grid-template-columns:repeat(2,minmax(0,1fr))}
.ed-seg.ed-three{grid-template-columns:repeat(3,minmax(0,1fr))}
.ed-block{gap:var(--sp-3)}
.ed-block[hidden]{display:none}
.ed-busy.ed-block,.ed-wait{opacity:${C.busyOpacity};pointer-events:none}
.ed-sums{gap:var(--sp-1);padding:${C.cardPad}}
.ed-sums b{color:var(--c-gold5)}
.ed-warn{color:var(--c-red1)}
.ed-warn[hidden]{display:none}
.ed-steps{display:grid;gap:var(--sp-3)}
.ed-step{display:grid;gap:var(--sp-1)}
.ed-grow{flex:1}
.ed-way{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--sp-1) var(--sp-2);color:var(--c-white)}
.ed-way bdi+bdi::before{content:"→";margin-inline-end:var(--sp-2);color:var(--c-gold5)}
[dir=rtl] .ed-way bdi+bdi::before{content:"←"}
.ed-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(${C.flowMin}px,1fr));gap:var(--sp-2)}
.ed-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--sp-2)}
.ed-chip{display:inline-flex;align-items:center;gap:var(--sp-1);padding-inline:var(--sp-3) var(--sp-1);border-radius:var(--r-pill);min-block-size:var(--tap);
  background:rgb(var(--rgb-ink5) / ${C.fieldFillAlpha});box-shadow:inset 0 0 0 ${C.fieldRing}px rgb(var(--rgb-gold5) / ${C.fieldRingAlpha});
  font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);color:var(--c-gold5)}
.ed-chip>span:nth-child(2){display:inline-flex}
.ed-x{flex:none;inline-size:var(--tap);block-size:var(--tap);padding:0;border:0;border-radius:var(--r-pill);background:transparent;color:var(--c-violet2);cursor:pointer;display:grid;place-items:center}
.ed-x:disabled{opacity:${C.offOpacity}}
.ed-x svg{inline-size:${C.stepIcon}px;block-size:${C.stepIcon}px;fill:none;stroke:currentColor;stroke-width:${C.stepStroke};stroke-linecap:round}
.ed-addrow{display:flex;align-items:flex-end;gap:var(--sp-2)}
.ed-addrow .ed-fld{flex:1}
.ed-dock{position:sticky;inset-block-end:calc(var(--safe-bottom,0px) + var(--sp-2));z-index:1;gap:var(--sp-2);padding:${C.cardPad};
  background:linear-gradient(rgb(var(--rgb-violet7) / ${C.dockFillTop}),rgb(var(--rgb-violet14) / ${C.dockFillBottom}))}
.ed-dock .dm-btn{inline-size:100%}
.ed-ask{display:grid;gap:var(--sp-3)}
.ed-plate{justify-items:center;gap:${C.plateGap};padding-block:${C.plateGap};text-align:center}
.ed-lock svg{inline-size:${C.lockSize}px;block-size:${C.lockSize}px;fill:none;stroke:var(--c-gold5);stroke-width:${C.lockStroke};stroke-linecap:round;stroke-linejoin:round}
.ed-plate .dm-tag{font-size:var(--fs-screen-title);line-height:var(--lh-screen-title)}
@media (prefers-reduced-motion:reduce){.ed-in{animation:none}.ed-so{transition-duration:${C.reducedMs}ms}}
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
