// The loading screen's CSS and markup (the look's numbers: design/parts/boot.ts). It is written into index.html by
// tools/boot-page.ts, so it may not use the game's CSS variables (they come with the script). Only transform and opacity
// move: the browser's compositor keeps them going while the game's script works. No `inset`, no `aspect-ratio`: Chrome 79.
// The arch: the home's foyer (the curtain and the gold portal) in the dark; its bulbs come on one after another as the game
// loads; when it is up everything flashes, brighter than at any step, and the curtains (two halves, each its own layers: the
// picture, its folds, the shadow of its edge) gather to the sides and show the home.
// What lights is whatever carries `data-at` (the light's way, 0..1, past which it comes on: src/boot/loader.js adds `on`).
import { backdropLook } from "./parts/backdrop";
import { bootLook as B } from "./parts/boot";
import { hex, rgba } from "./tokens";

const pc = (x: number): string => `${+(x * 100).toFixed(2)}%`;
const FILL = "position:absolute;left:0;top:0;width:100%;height:100%";

/** The bulbs of the portal in the order they come on, each with the share of the light's way it waits for. */
export const bootBulbs = backdropLook.portalBulbs
  .map((b) => {
    const G = B.bulb, S = B.shade;
    const at = b.v < G.garlandV ? G.garland[0] + (G.garland[1] - G.garland[0]) * (1 - Math.abs(b.u - 0.5) * 2) : (S.from - b.v - G.lag) / (S.from - S.to);
    return { u: b.u, v: b.v, at: +Math.max(0, at).toFixed(3) };
  })
  .sort((a, b) => a.at - b.at);

export function bootCss(): string {
  const { shade: S, bulb: L, ruby: R, finale: F, open: O, spot: P } = B;
  const ratio = B.pic.w / B.pic.h;
  const night = (a: number): string => rgba("night5", a);
  const fold = `repeating-linear-gradient(90deg,${night(0)} 0,${night(0.85)} ${pc(0.3 / O.foldCount)},${rgba("gold7", 0.1)} ${pc(0.6 / O.foldCount)},${night(0)} ${pc(1 / O.foldCount)})`;
  const spotCss = P.at.map(([u, v], i) => {
    const side = i ? 1 : -1;
    return `#lb-boot .s${i}{left:${pc(u - P.w / 2)};top:${pc(v)};animation-name:lbs${i}}
@keyframes lbs${i}{0%,100%{transform:rotate(${side * P.tilt[0]}deg)}50%{transform:rotate(${side * P.tilt[1]}deg)}}`;
  }).join("\n");
  return `#lb-boot{position:fixed;left:0;top:0;right:0;bottom:0;z-index:90;overflow:hidden;background:${hex(S.color)};transition:opacity ${B.end.fadeS}s ease-in;-webkit-tap-highlight-color:transparent}
#lb-boot.out{opacity:0;pointer-events:none}
#lb-boot.open{background:none}
#lb-boot .pic{position:absolute;transform-origin:0 0;transition:transform ${B.end.slideS}s ease-out}
#lb-boot img{${FILL};display:block}
#lb-boot .pre{filter:blur(${B.previewBlur}px);transform:scale(1.03)}
#lb-boot.fin .pre{display:none}
#lb-boot .full{opacity:0;transition:opacity .4s}
#lb-boot.art .full{opacity:1}
#lb-boot .ch{position:absolute;top:0;height:100%;width:50%;transition:transform ${O.s}s ${O.ease}}
#lb-boot .cl{left:0;transform-origin:0 50%}
#lb-boot .cr{left:50%;transform-origin:100% 50%}
#lb-boot.open .ch{transform:scaleX(${O.gather})}
#lb-boot .sk{${FILL}}
#lb-boot .cl .sk{transform-origin:0 100%}
#lb-boot .cr .sk{transform-origin:100% 100%}
#lb-boot.open .cl .sk{animation:lbkl ${O.s}s ease-in-out both}
#lb-boot.open .cr .sk{animation:lbkr ${O.s}s ease-in-out both}
@keyframes lbkl{40%{transform:skewX(${O.lead}deg)}}
@keyframes lbkr{40%{transform:skewX(${-O.lead}deg)}}
#lb-boot .sw{${FILL};overflow:hidden;animation:lbc ${O.sway.s}s ease-in-out infinite}
#lb-boot .cl .sw{transform-origin:0 50%}
#lb-boot .cr .sw{transform-origin:100% 50%}
@keyframes lbc{50%{transform:scaleX(${O.sway.grow})}}
#lb-boot .im{position:absolute;top:0;height:100%;width:200%}
#lb-boot .cl .im{left:0}
#lb-boot .cr .im{left:-100%}
#lb-boot .fd{${FILL};background:${fold};opacity:0;transition:opacity ${O.s}s ease-in}
#lb-boot.open .fd{opacity:${O.foldAlpha}}
#lb-boot .eg{position:absolute;top:0;height:100%;width:${pc(O.edge.w)};opacity:0;transition:opacity .3s}
#lb-boot .cl .eg{left:100%;background:linear-gradient(90deg,${night(O.edge.alpha)},${night(0)})}
#lb-boot .cr .eg{right:100%;background:linear-gradient(270deg,${night(O.edge.alpha)},${night(0)})}
#lb-boot.open .eg{opacity:1}
#lb-boot .spot{position:absolute;width:${pc(P.w)};height:${pc(P.h)};opacity:0;transform-origin:50% 0;background:radial-gradient(50% 100% at 50% 0,${hex(P.color)},${rgba(P.color, 0.45)} 35%,${rgba(P.color, 0)});animation:${P.swingS}s ease-in-out infinite;transition:opacity ${F.spotS}s ease-out}
${spotCss}
#lb-boot.fin .spot{opacity:${F.spotAlpha}}
#lb-boot.open .spot{opacity:0;transition-duration:${O.s / 2}s}
#lb-boot .shade{position:absolute;left:-10%;width:120%;top:-100%;height:200%;background:linear-gradient(${rgba(S.color, S.alpha)} ${pc(1 - S.soft / 2)},${rgba(S.color, 0)});transition:transform ${S.moveS}s cubic-bezier(.3,.6,.4,1)}
#lb-boot.open .shade{display:none}
#lb-boot .sp{${FILL};pointer-events:none}
#lb-boot .gls{${FILL}}
#lb-boot.fin .gls{display:none}
#lb-boot .grp{${FILL};animation:lbt ${L.twinkleS}s ease-in-out infinite}
@keyframes lbt{50%{opacity:${L.twinkle}}}
#lb-boot.fin .grp{animation:none}
#lb-boot.fin .sw{animation-play-state:paused}
#lb-boot .b{position:absolute;width:${pc(L.w)};height:${pc(L.w * ratio)};margin:${pc(-(L.w / 2))} 0 0 ${pc(-L.w / 2)};opacity:0;transform:scale(${L.popFrom});background:radial-gradient(closest-side,${hex("white")} 12%,${hex("gold4")} 24%,${rgba("gold6", 0.5)} 42%,${rgba("gold9", 0.16)} 70%,${rgba("gold9", 0)});transition:transform ${L.popS}s cubic-bezier(.3,1.8,.5,1),opacity ${L.popS / 2}s;transition-delay:var(--d,0s)}
#lb-boot .b.on{opacity:1;transform:none}
#lb-boot.fin .b{opacity:1;transform:scale(${F.settle});transition-delay:var(--w,0s);transition-duration:${F.bulbS}s,${F.bulbS / 2}s;animation:lbs ${F.swellS}s ease-out var(--w,0s) both}
@keyframes lbs{30%{transform:scale(${F.swell})}}
#lb-boot.fin .ch,#lb-boot.fin .sk{will-change:transform}
#lb-boot .wash{${FILL};opacity:0;background:radial-gradient(ellipse 95% 38% at 50% 14%,${rgba("white", 0.9)},${rgba("gold3", 0.75)} 22%,${rgba("gold5", 0.4)} 50%,${rgba("gold7", 0)})}
#lb-boot.fin .wash{animation:lbw ${F.wash.peakS + F.wash.restS}s ease-out both}
@keyframes lbw{${pc(F.wash.peakS / (F.wash.peakS + F.wash.restS))}{opacity:${F.wash.peak}}100%{opacity:${F.wash.rest}}}
#lb-boot .gl,#lb-boot .star{position:absolute;opacity:0;transform:scale(0);background:${hex("gold1")};-webkit-clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%);clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%)}
#lb-boot .gl{animation:lbg 3s ease-in-out infinite}
@keyframes lbg{0%,60%,100%{opacity:0;transform:scale(0)}30%{opacity:.9;transform:scale(1) rotate(45deg)}}
#lb-boot .star{width:${pc(R.star)};height:${pc(R.star * ratio)};left:${pc(R.u - R.star / 2)};top:${pc(R.v - (R.star * ratio) / 2)}}
#lb-boot .rays{position:absolute;opacity:0;width:${pc(R.w)};height:${pc(R.w * ratio)};left:${pc(R.u - R.w / 2)};top:${pc(R.v - (R.w * ratio) / 2)};background:radial-gradient(closest-side,${rgba("gold1", 0.95)},${rgba("gold6", 0.5)} 35%,${rgba("gold9", 0)})}
#lb-boot.fin .star{animation:lbf ${R.flashS}s ease-out}
#lb-boot.fin .rays{animation:lbr ${R.flashS * 1.4}s ease-out}
@keyframes lbf{40%{opacity:1;transform:scale(1) rotate(30deg)}100%{opacity:0;transform:scale(1.3) rotate(70deg)}}
@keyframes lbr{35%{opacity:1}100%{opacity:0}}
#lb-boot .veil{${FILL};background:${rgba(S.color, B.lost.veil)};opacity:0;transition:opacity ${B.lost.fadeS}s}
#lb-boot.lost .veil{opacity:1}
#lb-boot .rays{transition:opacity ${B.lost.fadeS}s}
#lb-boot.lost .rays,#lb-boot.lost .grp{opacity:0}
#lb-boot.lost .grp{animation:none;transition:opacity ${B.lost.fadeS}s}
@media (prefers-reduced-motion:reduce){#lb-boot *{animation:none!important}#lb-boot .shade,#lb-boot .b{transition-duration:.01s}}`;
}

/** One half of the curtain: the skew layer (the top leads), the clipped picture with its breath, the folds, the shadow of the leading edge. */
const half = (side: "cl" | "cr"): string =>
  `<div class="ch ${side}"><div class="sk"><div class="sw"><div class="im"><img class="full" data-p="bg_curtain" alt=""></div></div><i class="fd"></i><i class="eg"></i></div></div>`;

/** The screen's elements: back to front, the dark between the pictures and the lights. */
export function bootHtml(): string {
  const groups: string[] = Array.from({ length: B.bulb.groups }, () => "");
  bootBulbs.forEach((b, i) => {
    groups[i % groups.length] += `<b class="b" data-at="${b.at}" style="left:${pc(b.u)};top:${pc(b.v)};--w:${+(b.at * B.finale.bulbWaveS).toFixed(2)}s"></b>`;
  });
  const lights = groups.map((g, i) => `<div class="grp" style="animation-delay:${((-i * B.bulb.twinkleS) / groups.length).toFixed(2)}s">${g}</div>`).join("");
  const ratio = B.pic.w / B.pic.h;
  const glints = B.glints.map(([u, v, s, dur, at]) => `<b class="gl" style="left:${pc(u)};top:${pc(v)};width:${pc(s)};height:${pc(s * ratio)};animation-duration:${dur}s;animation-delay:${at}s"></b>`).join("");
  return `<div id="lb-boot" role="status" aria-busy="true"><div class="pic"><img class="pre" alt="" src="${B.preview}">${half("cl")}${half("cr")}<div class="sp"><div class="spot s0"></div><div class="spot s1"></div></div><div class="gls">${glints}</div><img class="full" data-p="bg_portal" alt=""><div class="shade"></div>${lights}<div class="wash"></div><div class="rays"></div><b class="star"></b><div class="veil"></div></div></div>`;
}
