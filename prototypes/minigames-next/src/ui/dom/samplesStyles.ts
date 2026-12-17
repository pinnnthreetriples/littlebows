// Styles of the previews' page (src/screens/samples.ts), injected once with it. Only the design system's variables and samplesLook;
// logical properties, so dir="rtl" mirrors everything.
import { samplesLook } from "../../design/parts/samples";
import { shellLook } from "../../design/parts/shell";

const T = samplesLook.tile;
const css = `
.sm-hint{justify-self:center;padding:var(--sp-1) var(--sp-4);border-radius:var(--r-pill);background:rgb(var(--rgb-ink6) / ${samplesLook.tagAlpha});color:var(--c-white)}
.sm-list{display:grid;gap:var(--sp-3)}
.sm-item{display:grid;gap:var(--sp-2)}
.sm-tile{appearance:none;border:0;padding:0;cursor:pointer;position:relative;overflow:hidden;inline-size:100%;aspect-ratio:${T.aspect};border-radius:var(--r-xl);color:var(--c-white);
  background:linear-gradient(var(--c-violet7),var(--c-violet14));-webkit-tap-highlight-color:transparent;transition:transform var(--t-short4) var(--e-out)}
.sm-tile:active{transform:scale(${T.pressScale})}
.sm-tile::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 ${T.ring}px var(--c-gold5);pointer-events:none;
  background:linear-gradient(transparent ${T.shadeFrom}%,rgb(var(--rgb-ink6) / ${T.shadeAlpha}))}
.sm-tile:focus-visible{outline:${shellLook.css.focus}px solid var(--focus);outline-offset:${shellLook.css.focus}px}
.sm-tile img{position:absolute;inset:0;inline-size:100%;block-size:100%;object-fit:cover}
.sm-item.off .sm-tile{opacity:${T.offOpacity}}
.sm-mark{position:absolute;inset:0;margin:auto;z-index:1;inline-size:${T.mark}px;block-size:${T.mark}px;border-radius:var(--r-pill);display:grid;place-items:center;color:var(--c-orange9);
  background:linear-gradient(var(--c-gold4),var(--c-gold9));box-shadow:0 0 0 ${T.haloPx}px rgb(var(--rgb-gold5) / ${T.haloAlpha})}
.sm-mark svg{inline-size:${T.icon}px;block-size:${T.icon}px;fill:currentColor}
.sm-name{position:absolute;z-index:1;inset-inline:var(--sp-4);inset-block-end:var(--sp-3);text-align:start;font:var(--fw-label) var(--fs-label)/var(--lh-label) var(--ff-display);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sm-tag{position:absolute;z-index:1;inset-block-start:var(--sp-3);inset-inline-start:var(--sp-3);padding:var(--sp-1) var(--sp-3);border-radius:var(--r-pill);
  background:rgb(var(--rgb-ink6) / ${samplesLook.tagAlpha});font:var(--fw-label) var(--fs-small)/var(--lh-small) var(--ff-display);color:var(--c-gold5)}
.sm-tools{display:flex;justify-content:flex-end;gap:var(--sp-2)}
.sm-view{display:grid;gap:var(--sp-3)}
.sm-view video{display:block;inline-size:100%;max-block-size:${samplesLook.video.maxBlock};border-radius:var(--r-lg);background:var(--c-ink6)}
.sm-text{margin:0;font:var(--fw-body) var(--fs-body)/var(--lh-body) var(--ff-text);overflow-wrap:anywhere;white-space:pre-line}
`;

let done = false;
export function installSamplesStyles(): void {
  if (done) return;
  done = true;
  const el = document.createElement("style");
  el.id = "samples-styles";
  el.textContent = css;
  document.head.appendChild(el);
}
