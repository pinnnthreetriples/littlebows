// Styles of the DOM screens (profile, sheets). Only variables from design/css.ts; logical properties, so dir="rtl"
// mirrors everything; numbers carry direction:ltr. Injected once.
import { shellLook } from "../../design/parts/shell";
const css = `
.dm-screen{position:fixed;inset:0;z-index:var(--z-hud);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;color:var(--c-white);
  background:radial-gradient(${shellLook.css.glowW}% 60% at ${shellLook.css.glowX}% 0,var(--c-violet9),transparent ${shellLook.css.glowEnd}%),linear-gradient(var(--c-violet13),var(--c-night4));
  font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text);
  padding:calc(var(--safe-top,0px) + var(--sp-3)) var(--sp-4) calc(var(--safe-bottom,0px) + ${shellLook.css.screenPadBottom})}
.dm-screen[hidden]{display:none}
.dm-screen::-webkit-scrollbar,.dm-sheet ::-webkit-scrollbar{display:none}
.dm-col{max-inline-size:var(--dm-col,560px);margin-inline:auto;display:grid;gap:var(--sp-3)}
.dm-top{display:flex;align-items:center;gap:var(--sp-2);min-block-size:var(--tap)}
.dm-top h1{flex:1;margin:0;text-align:center;font:var(--fw-screen-title) var(--fs-screen-title)/var(--lh-screen-title) var(--ff-display);
  color:var(--c-gold5);text-shadow:0 2px 0 var(--c-violet13);overflow-wrap:anywhere}
.dm-rib{flex:1;block-size:${shellLook.pageHead.box.h * shellLook.pageHead.scale}px;margin-block:calc(var(--sp-3) * -1) calc(var(--sp-2) * -1)}
.dm-top .dm-vh{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(${shellLook.css.hideClip});white-space:nowrap}
.dm-slot{inline-size:var(--tap);block-size:var(--tap);flex:none}
.dm-card{border-radius:var(--r-xl);padding:var(--sp-4);display:grid;gap:var(--sp-2);
  background:linear-gradient(rgb(var(--rgb-violet7) / ${shellLook.css.cardFillTop}),rgb(var(--rgb-violet14) / ${shellLook.css.cardFillBottom}));
  box-shadow:inset 0 0 0 2px var(--c-gold5),inset 0 0 0 4px rgb(var(--rgb-ink6) / ${shellLook.css.cardRingAlpha}),0 5px 10px rgb(var(--rgb-ink6) / ${shellLook.css.cardDropAlpha})}
.dm-h{margin:0;font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);color:var(--c-gold5);text-align:start;overflow-wrap:anywhere}
.dm-cap{margin:0;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text);color:var(--c-violet2);overflow-wrap:anywhere}
.dm-note{margin:0;text-align:center;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text);color:var(--c-violet2)}
.dm-num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.dm-btn{appearance:none;border:0;cursor:pointer;min-block-size:var(--tap);min-inline-size:var(--tap);padding:var(--sp-2) ${shellLook.css.btnPadX};
  border-radius:var(--r-pill);color:var(--c-white);font:var(--fw-button) var(--fs-label)/var(--lh-label) var(--ff-display);text-align:center;
  overflow-wrap:anywhere;display:inline-flex;align-items:center;justify-content:center;gap:var(--sp-2);
  background:linear-gradient(var(--c-green3),var(--c-green6) ${shellLook.css.btnGreenMid}%,var(--c-green8));color:var(--c-green11);
  box-shadow:inset 0 0 0 2px var(--c-gold3),inset 0 3px 4px rgb(var(--rgb-white) / ${shellLook.css.btnGlossAlpha}),inset 0 -3px 5px rgb(var(--rgb-green11) / ${shellLook.css.btnShadeAlpha}),0 4px 8px rgb(var(--rgb-ink6) / .5);
  transition:transform var(--t-short4) var(--e-out),opacity var(--t-medium2) var(--e-out);-webkit-tap-highlight-color:transparent}
.dm-btn:active{transform:scale(${shellLook.css.pressScale})}
.dm-btn.violet{background:linear-gradient(var(--c-violet5),var(--c-violet9) ${shellLook.css.violetMid}%,var(--c-violet14));color:var(--c-white);
  box-shadow:inset 0 0 0 2px var(--c-violet3),inset 0 3px 4px rgb(var(--rgb-white) / ${shellLook.css.violetGlossAlpha}),0 4px 8px rgb(var(--rgb-ink6) / .5)}
.dm-btn.gold{background:linear-gradient(var(--c-gold4),var(--c-gold9) ${shellLook.css.goldMid}%,var(--c-gold10));color:var(--c-orange9)}
.dm-btn.wide{inline-size:100%}
.dm-btn[disabled],.dm-busy .dm-btn,.dm-busy .dm-pack{opacity:${shellLook.css.busyOpacity};pointer-events:none}
.dm-icon{inline-size:var(--tap);block-size:var(--tap);padding:0;border-radius:${shellLook.css.iconRound}%;flex:none;
  background:linear-gradient(var(--c-violet5),var(--c-violet14));color:var(--c-white);
  box-shadow:inset 0 0 0 2px var(--c-violet3),0 3px 6px rgb(var(--rgb-ink6) / .5)}
.dm-icon.gold{background:linear-gradient(var(--c-gold4),var(--c-gold9));color:var(--c-orange9);box-shadow:inset 0 0 0 2px var(--c-gold3),0 3px 6px rgb(var(--rgb-ink6) / .5)}
.dm-icon svg{inline-size:24px;block-size:24px;fill:none;stroke:currentColor;stroke-width:${shellLook.styles.iconStroke};stroke-linecap:round;stroke-linejoin:round}
.dm-back{inline-size:var(--tap);block-size:var(--tap);padding:0;flex:none;border:0;background:none;cursor:pointer}
.dm-btn:focus-visible,.dm-pack:focus-visible,.dm-sheet:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
.dm-star{inline-size:1.1em;block-size:1.1em;flex:none;vertical-align:-.15em}
.dm-star path{fill:var(--c-gold5);stroke:var(--c-gold10);stroke-width:${shellLook.styles.starStroke};stroke-linejoin:round}
/* profile */
.dm-me{grid-template-columns:auto 1fr;align-items:center;gap:var(--sp-4)}
.dm-av{inline-size:64px;block-size:64px;border-radius:${shellLook.css.avatarRound}%;overflow:hidden;display:grid;place-items:center;
  background:linear-gradient(var(--c-violet5),var(--c-violet13));box-shadow:0 0 0 3px var(--c-gold5),0 3px 6px rgb(var(--rgb-ink6) / .5);
  font:var(--fw-balance) var(--fs-balance)/1 var(--ff-display);color:var(--c-gold5)}
.dm-av img{inline-size:100%;block-size:100%;object-fit:cover}
.dm-name{margin:0;font:var(--fw-balance) var(--fs-balance)/var(--lh-balance) var(--ff-display);overflow-wrap:anywhere}
.dm-bal{display:grid;gap:var(--sp-2);justify-items:center;text-align:center}
.dm-big{display:flex;align-items:center;justify-content:center;gap:var(--sp-2);font:var(--fw-win-huge) var(--fs-ribbon)/var(--lh-ribbon) var(--ff-display);
  color:var(--c-gold5);text-shadow:0 3px 0 var(--c-violet13)}
.dm-big .dm-star{inline-size:36px;block-size:36px}
.dm-bump{animation:dm-bump var(--t-xlong2) var(--e-pop)}
@keyframes dm-bump{from{transform:scale(${shellLook.css.bumpFrom})}to{transform:scale(1)}}
.dm-row3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--sp-2)}
.dm-mini{text-align:center;justify-items:center;padding:var(--sp-3) var(--sp-2)}
.dm-mini b{font:var(--fw-balance) var(--fs-balance)/var(--lh-balance) var(--ff-display);color:var(--c-gold5)}
.dm-list{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2)}
.dm-hr{display:flex;align-items:center;gap:var(--sp-3);min-block-size:var(--tap);padding:var(--sp-2) var(--sp-3);border-radius:var(--r-lg);
  background:linear-gradient(rgb(var(--rgb-violet13) / ${shellLook.css.rowFillTop}),rgb(var(--rgb-violet13) / .5));box-shadow:inset 0 0 0 1.5px rgb(var(--rgb-gold5) / ${shellLook.css.rowRingAlpha});
  content-visibility:auto;contain-intrinsic-size:auto 56px}
.dm-hr .tx{flex:1;min-inline-size:0;display:grid;gap:2px}
.dm-hr .tx b{font:var(--fw-body-strong) var(--fs-caption)/var(--lh-caption) var(--ff-text);overflow-wrap:anywhere}
.dm-hr .tx small{font:var(--fw-small) var(--fs-small)/var(--lh-small) var(--ff-text);color:var(--c-violet2)}
.dm-amt{font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);white-space:nowrap;display:inline-flex;align-items:center;gap:var(--sp-1)}
.dm-amt.plus{color:var(--c-green2)}.dm-amt.minus{color:var(--c-red1)}
.dm-empty{display:grid;justify-items:center;gap:var(--sp-1);padding:var(--sp-3);text-align:center}
.dm-empty b{font:var(--fw-sheet-title) var(--fs-label)/var(--lh-label) var(--ff-display);color:var(--c-gold1)}
.dm-steps{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2);counter-reset:s}
.dm-steps li{counter-increment:s;display:flex;gap:var(--sp-3);align-items:center;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text)}
.dm-steps li::before{content:counter(s);flex:none;inline-size:28px;block-size:28px;border-radius:${shellLook.css.stepRound}%;display:grid;place-items:center;
  background:var(--c-gold5);color:var(--c-orange9);font:var(--fw-label) var(--fs-caption)/1 var(--ff-display)}
/* sheets */
.dm-dim{position:fixed;inset:0;z-index:var(--z-dim);background:rgb(var(--rgb-ink6) / ${shellLook.css.dimAlpha});opacity:0;transition:opacity var(--t-medium2) var(--e-out)}
.dm-dim.on{opacity:1}
.dm-sheet{position:fixed;inset-inline:0;inset-block-end:0;z-index:var(--z-sheet);max-inline-size:480px;margin-inline:auto;max-block-size:92dvh;
  display:flex;flex-direction:column;border-start-start-radius:var(--r-xxl);border-start-end-radius:var(--r-xxl);color:var(--c-white);
  background:linear-gradient(var(--c-violet7) -${shellLook.css.sheetFromStop}%,var(--c-violet14) ${shellLook.css.sheetMidStop}%,var(--c-night4));
  box-shadow:inset 0 3px 0 var(--c-gold5),inset 0 0 0 2px rgb(var(--rgb-gold5) / .5),0 -8px 24px rgb(var(--rgb-ink6) / ${shellLook.css.sheetShadowAlpha});
  transform:translateY(${shellLook.css.sheetHide}%);transition:transform var(--t-sheet-out) var(--e-in);outline:0}
.dm-sheet.violet{background:linear-gradient(var(--c-violet5) -${shellLook.css.violetSheetFromStop}%,var(--c-violet12) ${shellLook.css.violetSheetMidStop}%,var(--c-night4))}
.dm-sheet.on{transform:translateY(0);transition:transform var(--t-sheet-in) var(--e-pop)}
.dm-sheet.drag{transition:none}
.dm-head{flex:none;display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3) 0 ${shellLook.css.headPadStart};cursor:grab;touch-action:none;position:relative}
.dm-head::before{content:"";position:absolute;inset-block-start:var(--sp-2);inset-inline:0;margin-inline:auto;inline-size:40px;block-size:4px;border-radius:2px;background:rgb(var(--rgb-white) / ${shellLook.css.grabAlpha})}
.dm-head h2{flex:1;margin:var(--sp-4) 0 0;font:var(--fw-sheet-title) var(--fs-sheet-title)/var(--lh-sheet-title) var(--ff-display);color:var(--c-gold5);text-align:start;overflow-wrap:anywhere}
.dm-head .dm-icon{margin-block-start:var(--sp-2)}
.dm-body{overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:var(--sp-3) ${shellLook.css.bodyPadX} calc(var(--safe-bottom,0px) + ${shellLook.css.bodyPadBottom});display:grid;gap:var(--sp-3)}
.dm-packs:has(> :nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr))}
.dm-packs:has(> :nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}
.dm-packs{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:var(--sp-2)}
.dm-pack{appearance:none;border:0;cursor:pointer;min-block-size:var(--tap);padding:var(--sp-3) var(--sp-2);border-radius:var(--r-lg);color:var(--c-white);
  display:grid;justify-items:center;align-content:center;gap:var(--sp-1);text-align:center;font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text);
  background:linear-gradient(rgb(var(--rgb-violet7) / ${shellLook.css.packFillTop}),rgb(var(--rgb-violet14) / ${shellLook.css.packFillBottom}));box-shadow:inset 0 0 0 2px rgb(var(--rgb-gold5) / .5);
  transition:transform var(--t-medium2) var(--e-pop),box-shadow var(--t-medium2) var(--e-out)}
.dm-pack b{font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);overflow-wrap:anywhere}
.dm-pack .pr{display:inline-flex;align-items:center;gap:var(--sp-1);padding:2px var(--sp-3);border-radius:var(--r-pill);background:rgb(var(--rgb-ink5) / ${shellLook.css.priceAlpha});color:var(--c-gold3);font-weight:${shellLook.css.priceWeight}}
.dm-pack[aria-checked=true]{transform:translateY(-3px);background:linear-gradient(var(--c-green3),var(--c-green6) ${shellLook.css.packOnMid}%,var(--c-green8));color:var(--c-green11);
  box-shadow:inset 0 0 0 2px var(--c-gold3),0 0 12px rgb(var(--rgb-gold4) / ${shellLook.css.packOnGlowAlpha})}
.dm-pack[aria-checked=true] .pr{background:rgb(var(--rgb-green11) / ${shellLook.css.packOnPriceAlpha});color:var(--c-gold2)}
.dm-pay{display:grid;gap:var(--sp-1);padding:var(--sp-3) var(--sp-4);border-radius:var(--r-lg);background:rgb(var(--rgb-ink5) / ${shellLook.css.payFillAlpha});box-shadow:inset 0 0 0 1.5px rgb(var(--rgb-gold5) / ${shellLook.css.payRingAlpha})}
.dm-pay div{display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-3);font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text)}
.dm-pay div span{color:var(--c-violet2);min-inline-size:0;overflow-wrap:anywhere}
.dm-pay div b{font:var(--fw-label) var(--fs-caption)/var(--lh-caption) var(--ff-display);color:var(--c-white);text-align:end;overflow-wrap:anywhere}
.dm-pay .short b{color:var(--c-gold5)}
.dm-err{margin:0;padding:var(--sp-2) var(--sp-3);border-radius:var(--r-md);background:rgb(var(--rgb-red8) / ${shellLook.css.errAlpha});text-align:center;font:var(--fw-body-strong) var(--fs-caption)/var(--lh-caption) var(--ff-text)}
.dm-err[hidden]{display:none}
.dm-bar{block-size:16px;border-radius:var(--r-pill);background:rgb(var(--rgb-ink6) / ${shellLook.css.barTrackAlpha});box-shadow:inset 0 0 0 2px rgb(var(--rgb-gold5) / .5);overflow:hidden}
.dm-bar i{display:block;block-size:100%;inline-size:100%;transform-origin:left center;transform:scaleX(var(--p,0));border-radius:inherit;
  background:linear-gradient(var(--c-gold4),var(--c-gold9));transition:transform var(--t-xlong3) var(--e-out)}
[dir=rtl] .dm-bar i{transform-origin:right center}
.dm-hero{display:grid;justify-items:center;gap:var(--sp-2);padding:var(--sp-2) 0}
.dm-hero svg{inline-size:96px;block-size:96px}
.dm-tag{font:var(--fw-win-huge) var(--fs-ribbon)/var(--lh-ribbon) var(--ff-display);color:var(--c-gold5);text-shadow:0 3px 0 var(--c-violet13)}
@media (prefers-reduced-motion:reduce){.dm-sheet,.dm-sheet.on,.dm-dim,.dm-btn,.dm-pack{transition-duration:${shellLook.styles.reducedMs}ms}.dm-bump{animation:none}}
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
