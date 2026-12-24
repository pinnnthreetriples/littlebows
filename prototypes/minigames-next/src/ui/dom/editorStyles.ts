// Styles of the owner's tools of «🎞 Пробники» (screens/editor/samples.ts) and of «НАБОР ЦЕЛИКОМ» (screens/editor/set.ts): the text
// field, the on/off choice, the question, the rows of buttons and the list of changes. Only the design system's variables and
// editorLook; logical properties, so dir="rtl" mirrors everything. The rest of the editor is drawn in Pixi (screens/editor.ts) and has
// no CSS.
import { editorLook } from "../../design/parts/editor";

const C = editorLook.css, P = editorLook.peekCss;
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
/* «было → станет»: a long list scrolls by itself, the buttons stay in sight; its lower edge fades, so that what is under it is not missed */
.ed-changes{display:grid;gap:var(--sp-1);max-block-size:${C.listMaxH}vh;max-block-size:${C.listMaxH}dvh;overflow-y:auto;overscroll-behavior:contain;padding-block-end:var(--sp-4);-webkit-mask-image:linear-gradient(var(--c-white) calc(100% - var(--sp-4)),transparent);mask-image:linear-gradient(var(--c-white) calc(100% - var(--sp-4)),transparent)}
.ed-changes[hidden]{display:none}
.ed-change{display:flex;justify-content:space-between;gap:var(--sp-3);margin:0;font:var(--fw-body) var(--fs-caption)/var(--lh-caption) var(--ff-text);color:var(--c-white)}
.ed-change b{flex:none;color:var(--c-gold5);direction:ltr}
.ed-change+.dm-h{margin-block-start:var(--sp-2)}
/* video preview studio (screens/editor/peekStudio.ts, peekTimeline.ts) */
.pk-root{position:fixed;inset:0;z-index:${P.zStudio};display:grid;grid-template-rows:auto 1fr auto;
  background:var(--c-violet16);color:var(--c-white);font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text);
  padding:max(var(--safe-top,0px),var(--sp-2)) var(--sp-3) max(var(--safe-bottom,0px),var(--sp-3));
  box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.pk-wrap{inline-size:100%;max-inline-size:${P.maxW}px;margin:0 auto;display:grid;gap:var(--sp-2);align-content:start}
.pk-top{display:grid;grid-template-columns:var(--tap) 1fr var(--tap);align-items:center;gap:var(--sp-2)}
.pk-slot{inline-size:var(--tap);block-size:var(--tap);display:grid;place-items:center}
.pk-title{text-align:center;font:var(--fw-label) var(--fs-small)/var(--lh-small) var(--ff-display);color:var(--c-gold5);min-inline-size:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pk-filters{display:flex;gap:var(--sp-1);flex-wrap:wrap;justify-content:center}
.pk-chip{min-block-size:var(--tap);padding:0 var(--sp-2);border:0;border-radius:var(--r-pill);cursor:pointer;
  background:rgb(var(--rgb-ink5) / ${P.chipAlpha});color:var(--c-violet2);
  font:var(--fw-small) var(--fs-caption)/1 var(--ff-display);-webkit-tap-highlight-color:transparent}
.pk-chip[aria-pressed=true]{background:var(--c-gold5);color:var(--c-ink6)}
.pk-chip:disabled{opacity:${P.dimAlpha};pointer-events:none}
.pk-nav{display:grid;grid-template-columns:var(--tap) 1fr var(--tap);align-items:center;gap:var(--sp-2)}
.pk-info{text-align:center;display:grid;gap:var(--sp-1);min-inline-size:0}
.pk-id{font:var(--fw-label) var(--fs-body)/1 var(--ff-display);color:var(--c-white)}
.pk-badge{font:var(--fw-small) var(--fs-caption)/1 var(--ff-text);color:var(--c-gold4)}
.pk-stage-row{display:grid;justify-items:center;gap:var(--sp-2)}
.pk-stage{position:relative;inline-size:min(100%,${P.stageMax}px);aspect-ratio:1/1;border-radius:var(--r-lg);overflow:hidden;
  background:var(--c-ink6);box-shadow:inset 0 0 0 ${P.stageRim}px var(--c-gold5);cursor:pointer}
.pk-video{inline-size:100%;block-size:100%;object-fit:cover;display:block;background:var(--c-ink6)}
.pk-msg{position:absolute;inset:0;display:grid;place-items:center;padding:var(--sp-3);text-align:center;
  background:rgb(var(--rgb-ink6) / ${P.barBgAlpha});color:var(--c-violet2);font-size:var(--fs-small)}
.pk-msg[hidden]{display:none}
.pk-time-row{display:flex;align-items:center;justify-content:space-between;gap:var(--sp-2);inline-size:100%}
.pk-time{font:var(--fw-small) var(--fs-caption)/1 ui-monospace,monospace;color:var(--c-violet2)}
.pk-saved-thumb{inline-size:${P.thumbSize}px;block-size:${P.thumbSize}px;border-radius:var(--r-sm);display:block;overflow:hidden;
  border:${P.trackRim}px solid var(--c-gold5);background:var(--c-ink6)}
.pk-saved-thumb[hidden]{display:none}
.pk-saved-thumb img{display:block;max-inline-size:none}
.pk-panel{display:grid;gap:var(--sp-2);padding:var(--sp-3);border-radius:var(--r-lg);
  background:rgb(var(--rgb-ink6) / ${P.cardBgAlpha});box-shadow:inset 0 0 0 ${P.trackRim}px rgb(var(--rgb-gold5) / ${P.dimAlpha})}
.pk-track-wrap{padding-inline:${P.handleW}px;touch-action:none;user-select:none}
.pk-track{position:relative;block-size:${P.trackH}px;border-radius:var(--r-md);overflow:visible;touch-action:none;user-select:none;
  background-color:var(--c-ink6);background-size:100% 100%;background-repeat:no-repeat;
  box-shadow:inset 0 0 0 ${P.trackRim}px rgb(var(--rgb-gold5) / ${P.dimAlpha})}
.pk-dim{position:absolute;inset:0;border-radius:var(--r-md);background:rgb(var(--rgb-ink6) / ${P.dimAlpha});pointer-events:none}
.pk-clips{position:absolute;inset:0;overflow:visible}
.pk-clip{position:absolute;inset-block:0;box-sizing:border-box;border:${P.clipRim}px solid var(--c-violet4);border-radius:var(--r-sm);
  background:rgb(var(--rgb-violet4) / ${P.clipAlpha});cursor:grab;touch-action:none}
.pk-clip.on{border-color:var(--c-gold5);background:rgb(var(--rgb-gold5) / ${P.clipOnAlpha});z-index:2}
.pk-handle{position:absolute;inset-block:0;inline-size:${P.handleW}px;background:var(--c-gold5);cursor:ew-resize;touch-action:none;
  display:grid;place-items:center;color:var(--c-ink6);font-weight:var(--fw-label)}
.pk-handle.l{right:100%;border-radius:var(--r-sm) 0 0 var(--r-sm)}
.pk-handle.r{left:100%;border-radius:0 var(--r-sm) var(--r-sm) 0}
.pk-head{position:absolute;inset-block:0;inline-size:${P.headW}px;margin-inline-start:-${P.headHalf}px;background:var(--c-white);pointer-events:none;z-index:3}
.pk-clip-meta{display:flex;align-items:center;justify-content:space-between;gap:var(--sp-2);font-size:var(--fs-caption);color:var(--c-violet2)}
.pk-clip-meta .bad{color:var(--c-gold5);font-weight:var(--fw-label)}
.pk-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--sp-2)}
.pk-tools .dm-btn{padding-inline:var(--sp-2);font-size:var(--fs-caption)}
.pk-slider-row{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:var(--sp-2);font-size:var(--fs-caption);color:var(--c-violet2)}
.pk-slider{inline-size:100%;accent-color:var(--c-gold5)}
.pk-actions{display:grid;gap:var(--sp-2)}
.pk-sub-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-2)}
.pk-sub-actions .dm-btn{padding-inline:var(--sp-2);font-size:var(--fs-caption)}
.pk-busy{opacity:${P.dimAlpha};pointer-events:none}
.pk-toast{position:fixed;inset-inline:0;inline-size:fit-content;margin-inline:auto;bottom:max(var(--safe-bottom,0px),${P.toastBottom}px);
  padding:${P.toastPadY}px ${P.toastPadX}px;border-radius:var(--r-pill);background:var(--c-ink6);color:var(--c-gold5);
  border:${P.trackRim}px solid var(--c-gold5);font:var(--fw-label) var(--fs-small)/1 var(--ff-display);
  pointer-events:none;z-index:4;white-space:nowrap}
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
