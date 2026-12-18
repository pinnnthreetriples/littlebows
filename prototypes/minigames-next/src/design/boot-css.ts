// The loading screen's CSS and markup (the look's numbers: design/parts/boot.ts). It is written into index.html by
// tools/boot-page.ts, so it may not use the game's CSS variables (they come with the script). Only transform and opacity
// move: the browser's compositor keeps them going while the game's script works. No `inset`, no `aspect-ratio`: Chrome 79.
// The room's light: the home's foyer (the curtain and the gold portal) under one dark layer (.dark) whose opacity falls as the
// game really loads (src/boot/loader.js sets --d on the screen); the portal's bulbs shine over the dark and come on one pair
// after another with the loading (.on); at full light it is the home's backdrop.
import { backdropLook } from "./parts/backdrop";
import { bootLook as B } from "./parts/boot";
import { hex, rgba } from "./tokens";

const pc = (x: number): string => `${+(x * 100).toFixed(2)}%`;
const FILL = "position:absolute;left:0;top:0;width:100%;height:100%";

/** The bulbs of the portal (the same as the home's). */
export const bootBulbs = backdropLook.portalBulbs;

export function bootCss(): string {
  const { dark: K, bulb: L } = B;
  const ratio = B.pic.w / B.pic.h;
  return `#lb-boot{position:fixed;left:0;top:0;right:0;bottom:0;z-index:90;overflow:hidden;background:${hex(K.color)};transition:opacity ${B.end.fadeS}s ease-in;-webkit-tap-highlight-color:transparent}
#lb-boot.out{opacity:0;pointer-events:none}
#lb-boot .pic{position:absolute;transform-origin:0 0;transition:transform ${B.end.slideS}s ease-out}
#lb-boot img{${FILL};display:block}
#lb-boot .pre{filter:blur(${B.previewBlur}px);transform:scale(1.03)}
#lb-boot.fin .pre{display:none}
#lb-boot .full{opacity:0;transition:opacity .4s}
#lb-boot.art .full{opacity:1}
#lb-boot .grp{${FILL};animation:lbt ${L.twinkleS}s ease-in-out infinite}
@keyframes lbt{50%{opacity:${L.twinkle}}}
#lb-boot .b{opacity:0;transform:scale(${L.popFrom});transition:opacity ${L.popS}s ease-out,transform ${L.popS}s ease-out;position:absolute;width:${pc(L.w)};height:${pc(L.w * ratio)};margin:${pc(-(L.w / 2))} 0 0 ${pc(-L.w / 2)};background:radial-gradient(closest-side,${hex("white")} 12%,${hex("gold4")} 24%,${rgba("gold6", 0.5)} 42%,${rgba("gold9", 0.16)} 70%,${rgba("gold9", 0)})}
#lb-boot .b.on{opacity:1;transform:scale(${L.halo})}
#lb-boot.fin .b.on{transform:none;transition:transform ${L.haloS}s ease-in-out}
#lb-boot .dark{${FILL};background:${hex(K.color)};opacity:var(--d,${K.from});transition:opacity ${K.moveS}s linear}
#lb-boot .veil{${FILL};background:${rgba(K.color, B.lost.veil)};opacity:0;transition:opacity ${B.lost.fadeS}s}
#lb-boot.lost .veil{opacity:1}
#lb-boot.lost .grp{animation:none;opacity:0;transition:opacity ${B.lost.fadeS}s}
@media (prefers-reduced-motion:reduce){#lb-boot *{animation:none!important}#lb-boot .dark{transition-duration:.01s}}`;
}

/** The screen's elements: back to front, the pictures, the dark over them, the bulbs shining over the dark, the veil of a lost
 *  connection. */
export function bootHtml(): string {
  const groups: string[] = Array.from({ length: B.bulb.groups }, () => "");
  // the order they come on in: the garland on top from its middle out, then the arch, then down the pillars; a bulb and its
  // mirror on the other side come on together
  const place = (b: { u: number; v: number }): number => (b.v < 0.12 ? Math.abs(b.u - 0.5) : b.v < 0.3 ? 1 + b.v : 2 + b.v);
  const mirror = (b: { u: number; v: number }) => bootBulbs.reduce((m, o) => (Math.hypot(o.u - (1 - b.u), o.v - b.v) < Math.hypot(m.u - (1 - b.u), m.v - b.v) ? o : m));
  const rank = bootBulbs.map((b, i) => ({ i, key: Math.min(place(b), place(mirror(b))) })).sort((x, y) => x.key - y.key);
  const share: number[] = [];
  const keys = [...new Set(rank.map((r) => r.key))];
  rank.forEach((r) => { share[r.i] = +((keys.indexOf(r.key) + 1) / keys.length).toFixed(3); });
  bootBulbs.forEach((b, i) => {
    groups[i % groups.length] += `<b class="b" data-k="${share[i]}" style="left:${pc(b.u)};top:${pc(b.v)}"></b>`;
  });
  const lights = groups.map((g, i) => `<div class="grp" style="animation-delay:${((-i * B.bulb.twinkleS) / groups.length).toFixed(2)}s">${g}</div>`).join("");
  return `<div id="lb-boot" role="status" aria-busy="true"><div class="pic"><img class="pre" alt="" src="${B.preview}"><img class="full" data-p="bg_curtain" alt=""><img class="full" data-p="bg_portal" alt=""><div class="dark"></div>${lights}<div class="veil"></div></div></div>`;
}
