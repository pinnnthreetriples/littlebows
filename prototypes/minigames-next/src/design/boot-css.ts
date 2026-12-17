// The loading screen's CSS and markup (the look's numbers: design/parts/boot.ts). It is written into index.html by
// tools/boot-page.ts, so it may not use the game's CSS variables (they come with the script). Only transform and opacity
// move: the browser's compositor keeps them going while the game's script works. No `inset`, no `aspect-ratio`: Chrome 79.
import { backdropLook } from "./parts/backdrop";
import { bootLook as B } from "./parts/boot";
import { spotlightLook } from "./parts/spotlight";
import { hex, rgba } from "./tokens";

const pc = (x: number): string => `${+(x * 100).toFixed(2)}%`;
/** the lamp's picture: the hook it turns on (shares of its size), height to width */
const LAMP = { x: 0.42, y: 0.22, ratio: 179 / 110 };
const SPARKLE = "polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%)";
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
  const { shade: S, bulb: L, spot: P, ruby: R, act: A, pic } = B;
  const ratio = pic.w / pic.h;
  const spotCss = P.at.map(([u, v], i) => {
    const side = i ? 1 : -1;
    return `#lb-boot .s${i}{left:${pc(u - P.w / 2)};top:${pc(v)};animation-name:lbs${i}}
@keyframes lbs${i}{0%,100%{transform:rotate(${side * P.tilt[0]}deg)}50%{transform:rotate(${side * P.tilt[1]}deg)}}`;
  }).join("");
  const Z = A.size, box = ([w, h]: readonly number[]): string => `width:${pc(w)};height:${pc(h)};margin:${pc(-(h * A.h) / (A.w * ratio) / 2)} 0 0 ${pc(-w / 2)}`;
  const PS = spotlightLook.pool.stops;
  const pool = `border-radius:50%;background:radial-gradient(closest-side,${PS.map(([at, c, a]) => `${rgba(c, a)} ${at * 100}%`).join(",")})`;
  const light = (inner: string, mid: string, out: string): string => `border-radius:50%;background:radial-gradient(closest-side,${inner},${mid} 55%,${out})`;
  return `#lb-boot{position:fixed;left:0;top:0;right:0;bottom:0;z-index:90;overflow:hidden;background:${hex(S.color)};transition:opacity ${B.end.fadeS}s ease-in;-webkit-tap-highlight-color:transparent}
#lb-boot.out{opacity:0;pointer-events:none}
#lb-boot.hid{display:none}
#lb-boot .pic{position:absolute;transform-origin:0 0;transition:transform ${B.end.slideS}s ease-out}
#lb-boot img{${FILL};display:block}
#lb-boot .pre{filter:blur(${B.previewBlur}px);transform:scale(1.03)}
#lb-boot .full{opacity:0;transition:opacity .4s}
#lb-boot.art .full{opacity:1}
#lb-boot .cur{${FILL};animation:lbc ${B.curtain.s}s ease-in-out infinite}
@keyframes lbc{50%{transform:scaleX(${B.curtain.grow})}}
#lb-boot .spot{position:absolute;width:${pc(P.w)};height:${pc(P.h)};opacity:${P.alpha};transform-origin:50% 0;background:radial-gradient(50% 100% at 50% 0,${hex(P.color)},${rgba(P.color, 0.45)} 35%,${rgba(P.color, 0)});animation:${P.swingS}s ease-in-out infinite}
${spotCss}
#lb-boot .shade{position:absolute;left:-10%;width:120%;top:-100%;height:200%;background:linear-gradient(${rgba(S.color, S.alpha)} ${pc(1 - S.soft / 2)},${rgba(S.color, 0)});transition:transform ${S.moveS}s cubic-bezier(.3,.6,.4,1)}
#lb-boot .grp{${FILL};animation:lbt ${L.twinkleS}s ease-in-out infinite}
@keyframes lbt{50%{opacity:${L.twinkle}}}
#lb-boot .b{position:absolute;width:${pc(L.w)};height:${pc(L.w * ratio)};margin:${pc(-(L.w / 2))} 0 0 ${pc(-L.w / 2)};opacity:0;transform:scale(${L.popFrom});background:radial-gradient(closest-side,${hex("white")} 12%,${hex("gold4")} 24%,${rgba("gold6", 0.5)} 42%,${rgba("gold9", 0.16)} 70%,${rgba("gold9", 0)});transition:transform ${L.popS}s cubic-bezier(.3,1.8,.5,1),opacity ${L.popS / 2}s}
#lb-boot .b.on{opacity:1;transform:none}
#lb-boot .gl,#lb-boot .star{position:absolute;opacity:0;transform:scale(0);background:${hex("gold1")};-webkit-clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%);clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%)}
#lb-boot .gl{animation:lbg 3s ease-in-out infinite}
@keyframes lbg{0%,60%,100%{opacity:0;transform:scale(0)}30%{opacity:.9;transform:scale(1) rotate(45deg)}}
#lb-boot .star{width:${pc(R.star)};height:${pc(R.star * ratio)};left:${pc(R.u - R.star / 2)};top:${pc(R.v - (R.star * ratio) / 2)}}
#lb-boot .rays{position:absolute;opacity:0;width:${pc(R.w)};height:${pc(R.w * ratio)};left:${pc(R.u - R.w / 2)};top:${pc(R.v - (R.w * ratio) / 2)};background:radial-gradient(closest-side,${rgba("gold1", 0.95)},${rgba("gold6", 0.5)} 35%,${rgba("gold9", 0)})}
#lb-boot.fin .star{animation:lbf ${R.flashS}s ease-out}
#lb-boot.fin .rays{animation:lbr ${R.flashS}s ease-out}
@keyframes lbf{40%{opacity:1;transform:scale(1) rotate(30deg)}100%{opacity:0;transform:scale(1.3) rotate(70deg)}}
@keyframes lbr{35%{opacity:1}100%{opacity:0}}
#lb-boot .act{position:absolute;left:${pc(A.u)};top:${pc(A.v)};width:${pc(A.w)};height:${pc(A.h)};opacity:0;transition:opacity ${A.inS}s}
#lb-boot.acting .act{opacity:1}
#lb-boot.acting .spot{display:none}
#lb-boot .act .lay{${FILL}}
#lb-boot .act .o{position:absolute;left:0;top:0;opacity:0;will-change:transform,opacity}
#lb-boot .act img{height:auto}
#lb-boot .act .bm{width:${pc(Z.beam)};margin-left:${pc(-Z.beam / 2)};transform-origin:50% 0}
#lb-boot .act .lp{width:${pc(Z.lamp)};margin:${pc(-Z.lamp * LAMP.y * LAMP.ratio)} 0 0 ${pc(-Z.lamp * LAMP.x)};transform-origin:${pc(LAMP.x)} ${pc(LAMP.y)}}
#lb-boot .act .pl{${box(Z.pool)};${pool}}
#lb-boot .act .sh{${box(Z.shadow)};${light(rgba("night5", 0.8), rgba("night5", 0.4), rgba("night5", 0))}}
#lb-boot .act .sp{${box(Z.spark)};${light(hex("white"), hex("gold5"), rgba("gold7", 0))}}
#lb-boot .act .sg{width:${pc(Z.star)};height:${pc(Z.starH)};margin:${pc(-Z.star * 0.51)} 0 0 ${pc(-Z.star / 2)};transform-origin:50% 54%}
#lb-boot .act .sg img{width:100%}
#lb-boot .act .gw{width:${pc(A.glow)};height:${pc(A.glow)};margin:${pc(-A.glow / 2)} 0 0 ${pc(-A.glow / 2)};${light(rgba("gold6", 0.9), rgba("gold7", 0.35), rgba("gold7", 0))}}
#lb-boot .act .gm{animation:lbj ${A.gemPulse.s}s ease-in-out infinite}
@keyframes lbj{50%{transform:scale(${A.gemPulse.to})}}
#lb-boot .act .gt{width:${pc(A.glint)};height:${pc(A.glint)};margin:${pc(-A.glint / 2)} 0 0 ${pc(-A.glint / 2)};background:radial-gradient(closest-side,${hex("white")},${rgba("gold1", 0)});-webkit-clip-path:${SPARKLE};clip-path:${SPARKLE}}
#lb-boot .act .fly{transform-origin:50% ${pc(A.exit.ruby)}}
#lb-boot.fin .act .set{opacity:0;transition:opacity ${A.exit.lampsS}s}
#lb-boot.fin .act .fly{opacity:0;transform:scale(${A.exit.to});transition:transform ${A.exit.flyS}s ease-in,opacity ${A.exit.flyS}s cubic-bezier(.8,0,1,1)}
@media (prefers-reduced-motion:reduce){#lb-boot *{animation:none!important}#lb-boot .shade,#lb-boot .b{transition-duration:.01s}}`;
}

/** The looped act's elements: what stays when it ends (beams, pools of light, lamps, the shadow) and what flies into the ruby (sparks, the star with its light, rubies and glint). */
function actHtml(): string {
  const img = (cls: string, name: string, css = ""): string => `<img class="${cls}" data-a="${name}" alt=""${css && ` style="${css}"`}>`;
  const two = (s: string): string => s + s, A = B.act;
  const gems = A.gems.map(([x, y, w], i) => img("gm", "boot_gem", `left:${pc(x - w / 2)};top:${pc(y - w / 2)};width:${pc(w)};animation-delay:${((-i * A.gemPulse.s) / A.gems.length).toFixed(2)}s`)).join("");
  return `<div class="lay set">${two(img("o bm", "boot_beam"))}${two(`<i class="o pl"></i>`)}${two(img("o lp", "boot_lamp"))}<i class="o sh"></i></div>`
    + `<div class="lay fly">${`<i class="o sp"></i>`.repeat(A.play.sparks + A.play.bursts)}<div class="o sg"><i class="o gw"></i>${img("bd", "boot_star")}${gems}<i class="o gt"></i></div></div>`;
}

/** The screen's elements: back to front, the dark between the pictures and the lights. */
export function bootHtml(): string {
  const groups: string[] = Array.from({ length: B.bulb.groups }, () => "");
  bootBulbs.forEach((b, i) => {
    groups[i % groups.length] += `<b class="b" data-i="${i}" style="left:${pc(b.u)};top:${pc(b.v)}"></b>`;
  });
  const lights = groups.map((g, i) => `<div class="grp" style="animation-delay:${((-i * B.bulb.twinkleS) / groups.length).toFixed(2)}s">${g}</div>`).join("");
  const ratio = B.pic.w / B.pic.h;
  const glints = B.glints.map(([u, v, s, dur, at]) => `<b class="gl" style="left:${pc(u)};top:${pc(v)};width:${pc(s)};height:${pc(s * ratio)};animation-duration:${dur}s;animation-delay:${at}s"></b>`).join("");
  return `<div id="lb-boot" role="status" aria-busy="true"><div class="pic"><img class="pre" alt="" src="${B.preview}"><div class="cur"><img class="full" data-p="bg_curtain" alt=""></div><div class="spot s0"></div><div class="spot s1"></div>${glints}<img class="full" data-p="bg_portal" alt=""><div class="shade"></div>${lights}<div class="rays"></div><b class="star"></b><div class="act">${actHtml()}</div></div></div>`;
}
