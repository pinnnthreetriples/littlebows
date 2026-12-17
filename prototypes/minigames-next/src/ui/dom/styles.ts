// Styles of the DOM screens (the owner's editor, «🎞 Пробники», the DOM sheet they open). Only variables from design/css.ts
// and numbers of design/parts/shell.ts (`css`); logical properties, so dir="rtl" mirrors everything; numbers carry
// direction:ltr. Injected once.
import { shellLook } from "../../design/parts/shell";
import { grid } from "../../design/tokens";

const C = shellLook.css, px = (v: number): string => `${v}px`;
/** the small drop shadow under a button or an icon: [dy, blur] */
const drop = ([dy, blur]: readonly [number, number]): string => `0 ${px(dy)} ${px(blur)} rgb(var(--rgb-ink6) / ${C.shadowAlpha})`;
const ring = (color: string): string => `inset 0 0 0 ${px(C.ring)} ${color}`;
const css = `
.dm-screen{position:fixed;inset:0;z-index:var(--z-hud);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;color:var(--c-white);
  background:radial-gradient(${C.glowW}% ${C.glowH}% at ${C.glowX}% 0,var(--c-violet9),transparent ${C.glowEnd}%),linear-gradient(var(--c-violet13),var(--c-night4));
  font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text);
  padding:calc(var(--safe-top,0px) + var(--sp-3)) var(--sp-4) calc(var(--safe-bottom,0px) + ${C.screenPadBottom})}
.dm-screen[hidden]{display:none}
.dm-screen::-webkit-scrollbar,.dm-sheet ::-webkit-scrollbar{display:none}
.dm-col{max-inline-size:var(--dm-col,${px(grid.tabletColumn)});margin-inline:auto;display:grid;gap:var(--sp-3)}
.dm-top{display:flex;align-items:center;gap:var(--sp-2);min-block-size:var(--tap)}
.dm-top h1{flex:1;margin:0;text-align:center;font:var(--fw-screen-title) var(--fs-screen-title)/var(--lh-screen-title) var(--ff-display);
  color:var(--c-gold5);text-shadow:0 ${px(C.titleDrop)} 0 var(--c-violet13);overflow-wrap:anywhere}
.dm-rib{flex:1;block-size:${shellLook.pageHead.box.h * shellLook.pageHead.scale}px;margin-block:calc(var(--sp-3) * -1) calc(var(--sp-2) * -1)}
.dm-top .dm-vh{position:absolute;inline-size:${px(C.hideBox)};block-size:${px(C.hideBox)};overflow:hidden;clip-path:inset(${C.hideClip});white-space:nowrap}
.dm-slot{inline-size:var(--tap);block-size:var(--tap);flex:none}
.dm-card{border-radius:var(--r-xl);padding:var(--sp-4);display:grid;gap:var(--sp-2);
  background:linear-gradient(rgb(var(--rgb-violet7) / ${C.cardFillTop}),rgb(var(--rgb-violet14) / ${C.cardFillBottom}));
  box-shadow:${ring("var(--c-gold5)")},inset 0 0 0 ${px(C.cardRing2)} rgb(var(--rgb-ink6) / ${C.cardRingAlpha}),0 ${px(C.cardDrop[0])} ${px(C.cardDrop[1])} rgb(var(--rgb-ink6) / ${C.cardDropAlpha})}
.dm-h{margin:0;font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);color:var(--c-gold5);text-align:start;overflow-wrap:anywhere}
.dm-cap{margin:0;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text);color:var(--c-violet2);overflow-wrap:anywhere}
.dm-note{margin:0;text-align:center;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text);color:var(--c-violet2)}
.dm-num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.dm-btn{appearance:none;border:0;cursor:pointer;min-block-size:var(--tap);min-inline-size:var(--tap);padding:var(--sp-2) ${C.btnPadX};
  border-radius:var(--r-pill);color:var(--c-white);font:var(--fw-button) var(--fs-label)/var(--lh-label) var(--ff-display);text-align:center;
  overflow-wrap:anywhere;display:inline-flex;align-items:center;justify-content:center;gap:var(--sp-2);
  background:linear-gradient(var(--c-green3),var(--c-green6) ${C.btnGreenMid}%,var(--c-green8));color:var(--c-green11);
  box-shadow:${ring("var(--c-gold3)")},inset 0 ${px(C.btnGloss[0])} ${px(C.btnGloss[1])} rgb(var(--rgb-white) / ${C.btnGlossAlpha}),inset 0 -${px(C.btnShade[0])} ${px(C.btnShade[1])} rgb(var(--rgb-green11) / ${C.btnShadeAlpha}),${drop(C.btnDrop)};
  transition:transform var(--t-short4) var(--e-out),opacity var(--t-medium2) var(--e-out);-webkit-tap-highlight-color:transparent}
.dm-btn:active{transform:scale(${C.pressScale})}
.dm-btn.violet{background:linear-gradient(var(--c-violet5),var(--c-violet9) ${C.violetMid}%,var(--c-violet14));color:var(--c-white);
  box-shadow:${ring("var(--c-violet3)")},inset 0 ${px(C.btnGloss[0])} ${px(C.btnGloss[1])} rgb(var(--rgb-white) / ${C.violetGlossAlpha}),${drop(C.btnDrop)}}
.dm-btn.gold{background:linear-gradient(var(--c-gold4),var(--c-gold9) ${C.goldMid}%,var(--c-gold10));color:var(--c-orange9)}
.dm-btn.wide{inline-size:100%}
.dm-btn[disabled],.dm-busy .dm-btn{opacity:${C.busyOpacity};pointer-events:none}
.dm-icon{inline-size:var(--tap);block-size:var(--tap);padding:0;border-radius:${C.iconRound}%;flex:none;
  background:linear-gradient(var(--c-violet5),var(--c-violet14));color:var(--c-white);
  box-shadow:${ring("var(--c-violet3)")},${drop(C.iconDrop)}}
.dm-icon.gold{background:linear-gradient(var(--c-gold4),var(--c-gold9));color:var(--c-orange9);box-shadow:${ring("var(--c-gold3)")},${drop(C.iconDrop)}}
.dm-icon svg{inline-size:${px(C.iconSvg)};block-size:${px(C.iconSvg)};fill:none;stroke:currentColor;stroke-width:${shellLook.styles.iconStroke};stroke-linecap:round;stroke-linejoin:round}
.dm-back{inline-size:var(--tap);block-size:var(--tap);padding:0;flex:none;border:0;background:none;cursor:pointer}
.dm-btn:focus-visible,.dm-sheet:focus-visible{outline:${px(C.focus)} solid var(--focus);outline-offset:${px(C.focus)}}
.dm-star{inline-size:${C.star.size}em;block-size:${C.star.size}em;flex:none;vertical-align:-${C.star.drop}em}
.dm-star path{fill:var(--c-gold5);stroke:var(--c-gold10);stroke-width:${shellLook.styles.starStroke};stroke-linejoin:round}
.dm-list{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2)}
/* sheets */
.dm-dim{position:fixed;inset:0;z-index:var(--z-dim);background:rgb(var(--rgb-ink6) / ${C.dimAlpha});opacity:0;transition:opacity var(--t-medium2) var(--e-out)}
.dm-dim.on{opacity:1}
.dm-sheet{position:fixed;inset-inline:0;inset-block-end:0;z-index:var(--z-sheet);max-inline-size:${px(C.sheet.maxW)};margin-inline:auto;max-block-size:${C.sheet.maxH}dvh;
  display:flex;flex-direction:column;border-start-start-radius:var(--r-xxl);border-start-end-radius:var(--r-xxl);color:var(--c-white);
  background:linear-gradient(var(--c-violet7) -${C.sheetFromStop}%,var(--c-violet14) ${C.sheetMidStop}%,var(--c-night4));
  box-shadow:inset 0 ${px(C.sheet.top)} 0 var(--c-gold5),${ring(`rgb(var(--rgb-gold5) / ${C.ringAlpha})`)},0 -${px(C.sheet.drop[0])} ${px(C.sheet.drop[1])} rgb(var(--rgb-ink6) / ${C.sheetShadowAlpha});
  transform:translateY(${C.sheetHide}%);transition:transform var(--t-sheet-out) var(--e-in);outline:0}
.dm-sheet.violet{background:linear-gradient(var(--c-violet5) -${C.violetSheetFromStop}%,var(--c-violet12) ${C.violetSheetMidStop}%,var(--c-night4))}
.dm-sheet.on{transform:translateY(0);transition:transform var(--t-sheet-in) var(--e-pop)}
.dm-sheet.drag{transition:none}
.dm-head{flex:none;display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3) 0 ${C.headPadStart};cursor:grab;touch-action:none;position:relative}
.dm-head::before{content:"";position:absolute;inset-block-start:var(--sp-2);inset-inline:0;margin-inline:auto;inline-size:${px(C.grab.w)};block-size:${px(C.grab.h)};border-radius:${px(C.grab.h / 2)};background:rgb(var(--rgb-white) / ${C.grabAlpha})}
.dm-head h2{flex:1;margin:var(--sp-4) 0 0;font:var(--fw-sheet-title) var(--fs-sheet-title)/var(--lh-sheet-title) var(--ff-display);color:var(--c-gold5);text-align:start;overflow-wrap:anywhere}
.dm-head .dm-icon{margin-block-start:var(--sp-2)}
.dm-body{overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:var(--sp-3) ${C.bodyPadX} calc(var(--safe-bottom,0px) + ${C.bodyPadBottom});display:grid;gap:var(--sp-3)}
.dm-err{margin:0;padding:var(--sp-2) var(--sp-3);border-radius:var(--r-md);background:rgb(var(--rgb-red8) / ${C.errAlpha});text-align:center;font:var(--fw-body-strong) var(--fs-caption)/var(--lh-caption) var(--ff-text)}
.dm-err[hidden]{display:none}
.dm-bar{block-size:${px(C.barH)};border-radius:var(--r-pill);background:rgb(var(--rgb-ink6) / ${C.barTrackAlpha});box-shadow:${ring(`rgb(var(--rgb-gold5) / ${C.ringAlpha})`)};overflow:hidden}
.dm-bar i{display:block;block-size:100%;inline-size:100%;transform-origin:left center;transform:scaleX(var(--p,0));border-radius:inherit;
  background:linear-gradient(var(--c-gold4),var(--c-gold9));transition:transform var(--t-xlong3) var(--e-out)}
[dir=rtl] .dm-bar i{transform-origin:right center}
.dm-tag{font:var(--fw-win-huge) var(--fs-ribbon)/var(--lh-ribbon) var(--ff-display);color:var(--c-gold5);text-shadow:0 ${px(C.tagDrop)} 0 var(--c-violet13)}
@media (prefers-reduced-motion:reduce){.dm-sheet,.dm-sheet.on,.dm-dim,.dm-btn{transition-duration:${shellLook.styles.reducedMs}ms}}
`;

let done = false;
export function installDomStyles(): void {
  if (done || typeof document === "undefined") return;
  done = true;
  const el = document.createElement("style");
  el.id = "dom-ui-styles";
  el.textContent = css;
  document.head.appendChild(el);
}
