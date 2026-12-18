// The loading screen's CSS and markup (the look's numbers: design/parts/boot.ts). It is written into index.html by
// tools/boot-page.ts, so it may not use the game's CSS variables (they come with the script). Only transform and opacity
// move: the browser's compositor keeps them going while the game's script works. No `inset`, no `aspect-ratio`: Chrome 79.
// Three variants of the light (boot.ts `variants`): the demo carries all of them (`?boot=` picks), the bot's page only its own.
// What lights is whatever carries `data-at` (the light's way, 0..1, past which it comes on: src/boot/loader.js adds `on`).
import { backdropLook } from "./parts/backdrop";
import { bootLook as B } from "./parts/boot";
import { spotlightLook } from "./parts/spotlight";
import { hex, rgba } from "./tokens";

const pc = (x: number): string => `${+(x * 100).toFixed(2)}%`;
const em = (x: number): string => `${+x.toFixed(2)}em`;
const FILL = "position:absolute;left:0;top:0;width:100%;height:100%";
const DEG = 180 / Math.PI;

/** The bulbs of the portal in the order they come on, each with the share of the light's way it waits for. */
export const bootBulbs = backdropLook.portalBulbs
  .map((b) => {
    const G = B.bulb, S = B.shade;
    const at = b.v < G.garlandV ? G.garland[0] + (G.garland[1] - G.garland[0]) * (1 - Math.abs(b.u - 0.5) * 2) : (S.from - b.v - G.lag) / (S.from - S.to);
    return { u: b.u, v: b.v, at: +Math.max(0, at).toFixed(3) };
  })
  .sort((a, b) => a.at - b.at);

/** The second variant's lamps: where each one's beam leaves the glass (in the lamp's own turned frame) and how long it is, aimed at the middle. */
function lamps(): { ph: number; gx: number; gy: number; k: number }[] {
  const S = B.spots, L = S.lamp;
  return S.lamps.map((l) => {
    let r = 0, ph = 0, dx = 0, dy = 0;
    for (let i = 0; i < 3; i++) {
      const gx = l.x + (L.glass[0] * l.side * Math.cos(r / DEG) - L.glass[1] * Math.sin(r / DEG)), gy = l.y + (L.glass[0] * l.side * Math.sin(r / DEG) + L.glass[1] * Math.cos(r / DEG));
      dx = S.aim[0] - gx; dy = S.aim[1] - gy;
      ph = -Math.atan2(dx, dy) * DEG;
      r = ph + L.turn * l.side;
    }
    const t = (L.turn * l.side) / DEG;
    return {
      ph, gx: L.glass[0] * l.side * Math.cos(t) - L.glass[1] * Math.sin(t), gy: L.glass[0] * l.side * Math.sin(t) + L.glass[1] * Math.cos(t),
      k: (Math.hypot(dx, dy) * spotlightLook.beam.len * S.beam.longer + S.beam.reach) / S.beam.len,
    };
  });
}

/** the box of the sign (letters' units), the shares of the picture it takes */
function signBox() {
  const G = B.sign, rowW = (s: string): number => s.length * 40 + (s.length - 1) * G.gap, R = G.rows.length;
  const W = Math.max(...G.rows.map(rowW)) + 2 * G.pad, H = R * 60 + (R - 1) * G.rowGap + 2 * G.pad, w = G.w, h = (w * (H / W) * B.pic.w) / B.pic.h;
  return { n: G.rows.join("").length, W, H, w, h, u: (1 - w) / 2, v: G.v - h / 2, rowW };
}

function css1(): string {
  const { spot: P, finale: F } = B;
  const spotCss = P.at.map(([u, v], i) => {
    const side = i ? 1 : -1;
    return `#lb-boot .s${i}{left:${pc(u - P.w / 2)};top:${pc(v)};animation-name:lbs${i}}
@keyframes lbs${i}{0%,100%{transform:rotate(${side * P.tilt[0]}deg)}50%{transform:rotate(${side * P.tilt[1]}deg)}}`;
  }).join("");
  return `#lb-boot .spot{position:absolute;width:${pc(P.w)};height:${pc(P.h)};opacity:0;transform-origin:50% 0;background:radial-gradient(50% 100% at 50% 0,${hex(P.color)},${rgba(P.color, 0.45)} 35%,${rgba(P.color, 0)});animation:${P.swingS}s ease-in-out infinite;transition:opacity ${F.spotS}s ease-out}
${spotCss}
#lb-boot.fin .spot{opacity:${F.spotAlpha}}
#lb-boot .shade{position:absolute;left:-10%;width:120%;top:-100%;height:200%;background:linear-gradient(${rgba(B.shade.color, B.shade.alpha)} ${pc(1 - B.shade.soft / 2)},${rgba(B.shade.color, 0)});transition:transform ${B.shade.moveS}s cubic-bezier(.3,.6,.4,1)}`;
}

function css2(): string {
  const S = B.spots, L = S.lamp, Y = S.beam, K = lamps(), PS = spotlightLook.pool.stops;
  const lampCss = S.lamps.map((l, i) => {
    const k = K[i]!;
    return `#lb-boot .v2 .l${i}{left:${em(l.x)};top:${em(l.y)};transform:rotate(${l.swing}deg)}
#lb-boot .v2 .l${i}.on{transform:rotate(${+k.ph.toFixed(2)}deg)}
#lb-boot .v2 .l${i} .bm{left:${em(k.gx - Y.w / 2)};top:${em(k.gy)};transform:scale(${+k.k.toFixed(3)})}
#lb-boot .v2 .l${i} .gw{left:${em(k.gx - S.glow / 2)};top:${em(k.gy - S.glow / 2)}}
#lb-boot .v2 .p${i}{left:${em(S.aim[0] + (l.x - 50) * S.pool.spread)};top:${em(S.aim[1])}}`;
  }).join("\n");
  return `#lb-boot .v2 .st{position:absolute;left:${pc(S.box.u)};top:${pc(S.box.v)};width:${pc(S.box.w)};height:${pc(S.box.h)}}
#lb-boot .v2 .vl{position:absolute;width:0;height:0;transition:transform ${S.swingS}s cubic-bezier(.3,1.45,.5,1)}
${lampCss}
#lb-boot .v2 .sw{position:absolute;left:0;top:0}
#lb-boot .v2 .vl.on .sw{animation:lbw ${S.sway[1]}s ease-in-out infinite alternate}
@keyframes lbw{from{transform:rotate(${-S.sway[0]}deg)}to{transform:rotate(${S.sway[0]}deg)}}
#lb-boot .v2 .lp{position:absolute;left:${em(-L.w * L.hookX)};top:${em(-L.w * L.hookY * L.ratio)};width:${em(L.w)};height:auto;opacity:${S.off};transform-origin:${pc(L.hookX)} ${pc(L.hookY)};transition:opacity .4s}
${S.lamps.map((l, i) => `#lb-boot .v2 .l${i} .lp{transform:rotate(${L.turn * l.side}deg) scale(${l.side},1)}`).join("\n")}
#lb-boot .v2 .on .lp{opacity:1}
#lb-boot .v2 .bm{position:absolute;width:${em(Y.w)};height:auto;opacity:0;transform-origin:50% 0;transition:opacity ${Y.fadeS}s}
#lb-boot .v2 .on .bm{opacity:${Y.alpha}}
#lb-boot.fin .v2 .on .bm{opacity:${Y.pop}}
#lb-boot .v2 .gw{position:absolute;width:${em(S.glow)};height:${em(S.glow)};opacity:0;border-radius:50%;background:radial-gradient(closest-side,${hex("white")},${rgba("gold5", 0.5)} 40%,${rgba("gold7", 0)});transition:opacity .4s}
#lb-boot .v2 .on .gw{opacity:1}
#lb-boot .v2 .pl{position:absolute;width:${em(S.pool.w)};height:${em(S.pool.w)};margin:${em(-S.pool.w / 2)} 0 0 ${em(-S.pool.w / 2)};opacity:0;border-radius:50%;background:radial-gradient(closest-side,${PS.map(([at, c, a]) => `${rgba(c, a)} ${at * 100}%`).join(",")});transition:opacity ${Y.fadeS}s}
#lb-boot .v2 .pl.on{opacity:${S.pool.alpha};animation:lbp ${S.pool.breatheS}s ease-in-out infinite alternate}
@keyframes lbp{from{transform:scale(${1 - S.pool.breathe})}to{transform:scale(${1 + S.pool.breathe})}}
#lb-boot .v2 .hub{position:absolute;left:${em(S.aim[0])};top:${em(S.aim[1])};width:${em(S.hub.w)};height:${em(S.hub.w)};margin:${em(-S.hub.w / 2)} 0 0 ${em(-S.hub.w / 2)};opacity:0;transform:scale(${S.pool.alpha / 2});border-radius:50%;background:radial-gradient(closest-side,${rgba("gold3", 0.55)},${rgba("gold6", 0.3)} 45%,${rgba("gold7", 0)});transition:opacity ${S.hub.flareS}s ease-out,transform ${S.hub.flareS}s ease-out}
#lb-boot .v2 .hub.on{opacity:${S.hub.alpha};transform:none}`;
}

function wide(vs: readonly number[]): string {
  const S = B.spots;
  return (vs.includes(2) ? `#lb-boot[data-wide="1"] .v2 .st{transform-origin:${em(S.aim[0])} ${em(S.aim[1])};transform:scale(${B.wide.stage})}\n` : "")
    + (vs.includes(3) ? `#lb-boot[data-wide="1"] .v3 .sn{transform:scale(${B.wide.sign})}` : "");
}

function css3(): string {
  const G = B.sign, D = G.dots, A = G.aura, b = signBox();
  return `#lb-boot .v3 .au{left:${pc(0.5 - (G.w * A.w) / 2)};top:${pc(G.v - (G.w * A.w * B.pic.w) / B.pic.h / 2)};width:${pc(G.w * A.w)};height:${pc((G.w * A.w * B.pic.w) / B.pic.h)};position:absolute;border-radius:50%;background:radial-gradient(closest-side,${rgba("gold5", 0.5)},${rgba("gold7", 0.2)} 50%,${rgba("gold9", 0)});opacity:calc(${A.alpha[0]} + ${A.alpha[1] - A.alpha[0]} * var(--p,0));transform:scale(calc(${A.from} + ${1 - A.from} * var(--p,0)));transition:opacity ${A.moveS}s,transform ${A.moveS}s}
#lb-boot.fin .v3 .au{opacity:1;transform:scale(${A.flare});transition-duration:${A.flareS}s}
#lb-boot .v3 .sn{position:absolute;left:${pc(b.u)};top:${pc(b.v)};width:${pc(b.w)};height:${pc(b.h)}}
#lb-boot .v3 .plate{${FILL};box-sizing:border-box;border-radius:${em(G.plate.radius)};border:${em(G.plate.border)} solid ${rgba("gold7", 0.7)};background:${rgba("night5", G.plate.alpha)}}
#lb-boot .v3 .ltr{position:absolute}
#lb-boot .v3 svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:0 ${D.step}}
#lb-boot .v3 .dm{stroke:${rgba("gold9", G.off)};stroke-width:${D.size};animation:lbn ${G.standbyS}s ease-in-out infinite alternate}
@keyframes lbn{from{opacity:${G.standby}}to{opacity:1}}
#lb-boot .v3 .hl{stroke:${rgba("gold6", 0.5)};stroke-width:${D.halo};filter:blur(${D.blur}px);opacity:0;transition:opacity ${G.popS}s}
#lb-boot .v3 .lt{stroke:${hex("gold3")};stroke-width:${D.size};opacity:0;transform:scale(1.3);transition:opacity ${G.popS / 2}s,transform ${G.popS}s cubic-bezier(.3,1.8,.5,1)}
#lb-boot .v3 .lt .c{stroke:${hex("white")};stroke-width:${D.core}}
#lb-boot .v3 .on .hl{opacity:${G.haloAlpha[0]}}
#lb-boot .v3 .on .lt{opacity:1;transform:none}
#lb-boot .v3 .on{animation:lbk ${G.haloS}s ease-in-out infinite alternate}
@keyframes lbk{from{transform:scale(1)}to{transform:scale(1.03)}}
#lb-boot.fin .v3 .hl{opacity:${G.haloAlpha[1]}}`;
}

export function bootCss(vs: readonly number[] = [B.variant]): string {
  const { shade: S, bulb: L, ruby: R, dim: M } = B;
  const ratio = B.pic.w / B.pic.h;
  const wave = vs.some((v) => v !== 1);
  const only = (v: number, c: string): string => (vs.includes(v) ? c : "");
  const hide = vs.length > 1 ? vs.map((v) => `#lb-boot:not([data-v="${v}"]) .v${v}`).join(",") + "{display:none}" : "";
  return `#lb-boot{position:fixed;left:0;top:0;right:0;bottom:0;z-index:90;overflow:hidden;background:${hex(S.color)};transition:opacity ${B.end.fadeS}s ease-in;-webkit-tap-highlight-color:transparent}
#lb-boot.out{opacity:0;pointer-events:none}
#lb-boot .pic{position:absolute;transform-origin:0 0;transition:transform ${B.end.slideS}s ease-out}
#lb-boot img{${FILL};display:block}
#lb-boot .pre{filter:blur(${B.previewBlur}px);transform:scale(1.03)}
#lb-boot .full{opacity:0;transition:opacity .4s}
#lb-boot.art .full{opacity:1}
#lb-boot .cur{${FILL};animation:lbc ${B.curtain.s}s ease-in-out infinite}
@keyframes lbc{50%{transform:scaleX(${B.curtain.grow})}}
${vs.map((v) => `#lb-boot .v${v}`).join(",")}{${FILL};pointer-events:none}
${hide}
${only(1, css1())}
#lb-boot .dim{${FILL};background:${hex(S.color)};opacity:calc(${M.from} - ${+(M.from - M.to).toFixed(3)} * var(--p,0));transition:opacity ${M.moveS}s}
#lb-boot.fin .dim{opacity:0;transition-duration:${M.openS}s}
${vs.includes(1) && wave ? `#lb-boot[data-v="1"] .dim{display:none}` : ""}
${only(2, css2())}
${only(3, css3())}
${wide(vs)}
#lb-boot .grp{${FILL};animation:lbt ${L.twinkleS}s ease-in-out infinite}
@keyframes lbt{50%{opacity:${L.twinkle}}}
#lb-boot .b{position:absolute;width:${pc(L.w)};height:${pc(L.w * ratio)};margin:${pc(-(L.w / 2))} 0 0 ${pc(-L.w / 2)};opacity:0;transform:scale(${L.popFrom});background:radial-gradient(closest-side,${hex("white")} 12%,${hex("gold4")} 24%,${rgba("gold6", 0.5)} 42%,${rgba("gold9", 0.16)} 70%,${rgba("gold9", 0)});transition:transform ${L.popS}s cubic-bezier(.3,1.8,.5,1),opacity ${L.popS / 2}s}
#lb-boot .b.on,#lb-boot.fin .b{opacity:1;transform:none}
${wave ? `#lb-boot.fin .b{transition-delay:var(--w,0s)}` : ""}
#lb-boot .gl,#lb-boot .star{position:absolute;opacity:0;transform:scale(0);background:${hex("gold1")};-webkit-clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%);clip-path:polygon(50% 0,56% 44%,100% 50%,56% 56%,50% 100%,44% 56%,0 50%,44% 44%)}
#lb-boot .gl{animation:lbg 3s ease-in-out infinite}
@keyframes lbg{0%,60%,100%{opacity:0;transform:scale(0)}30%{opacity:.9;transform:scale(1) rotate(45deg)}}
#lb-boot .star{width:${pc(R.star)};height:${pc(R.star * ratio)};left:${pc(R.u - R.star / 2)};top:${pc(R.v - (R.star * ratio) / 2)}}
#lb-boot .rays{position:absolute;opacity:0;width:${pc(R.w)};height:${pc(R.w * ratio)};left:${pc(R.u - R.w / 2)};top:${pc(R.v - (R.w * ratio) / 2)};background:radial-gradient(closest-side,${rgba("gold1", 0.95)},${rgba("gold6", 0.5)} 35%,${rgba("gold9", 0)})}
#lb-boot.fin .star{animation:lbf ${R.flashS}s ease-out}
#lb-boot.fin .rays{animation:lbr ${R.flashS}s ease-out}
@keyframes lbf{40%{opacity:1;transform:scale(1) rotate(30deg)}100%{opacity:0;transform:scale(1.3) rotate(70deg)}}
@keyframes lbr{35%{opacity:1}100%{opacity:0}}
#lb-boot .veil{${FILL};background:${rgba(S.color, B.lost.veil)};opacity:0;transition:opacity ${B.lost.fadeS}s}
#lb-boot.lost .veil{opacity:1}
${[2, 3].filter((v) => vs.includes(v)).map((v) => `#lb-boot .v${v}{transition:opacity ${B.lost.fadeS}s}\n#lb-boot.lost .v${v}{opacity:0}`).join("\n")}
#lb-boot .rays{transition:opacity ${B.lost.fadeS}s}
#lb-boot.lost .rays,#lb-boot.lost .grp{opacity:0}
#lb-boot.lost .grp{animation:none;transition:opacity ${B.lost.fadeS}s}
@media (prefers-reduced-motion:reduce){#lb-boot *{animation:none!important}#lb-boot .shade,#lb-boot .b{transition-duration:.01s}}`;
}

/** The second variant's elements: the three lamps (each swings in, its beam and glass come on), the pools where the beams end, the hub the last light fills. */
function html2(): string {
  const S = B.spots;
  const lamp = S.lamps.map((l, i) => `<div class="vl l${i}" data-at="${l.at}"><div class="sw"><img class="lp" data-a="boot_lamp" alt=""><img class="bm" data-a="boot_beam" alt=""><i class="gw"></i></div></div>`).join("");
  const pools = S.lamps.map((l, i) => `<i class="pl p${i}" data-at="${l.at}"></i>`).join("");
  return `<div class="v2"><div class="st"><i class="hub" data-at="1"></i>${pools}${lamp}</div></div>`;
}

/** The third variant's elements: the glow, the plate, the letters (dots along a line, three layers each: unlit, halo, lit). */
function html3(): string {
  const G = B.sign, b = signBox(), L = G.letters as Record<string, string>;
  const defs = Object.entries(L).map(([k, d]) => `<path id="lb${k}" d="${d}"/>`).join("");
  let i = -1;
  const cell = (c: string, j: number, row: string, r: number): string => {
    i++;
    const at = i < b.n - 1 ? +(G.from + ((G.to - G.from) * i) / (b.n - 2)).toFixed(3) : 1;
    const x = ((b.W - b.rowW(row)) / 2 + j * (40 + G.gap)) / b.W, y = (G.pad + r * (60 + G.rowGap)) / b.H;
    const u = (k: string): string => `<use href="#lb${c}" class="${k}"/>`;
    return `<div class="ltr" data-at="${at}" style="left:${pc(x)};top:${pc(y)};width:${pc(40 / b.W)};height:${pc(60 / b.H)};animation-delay:${(-i * 0.37).toFixed(2)}s"><svg class="dm" viewBox="0 0 40 60"><use href="#lb${c}"/></svg><svg class="hl" viewBox="0 0 40 60"><use href="#lb${c}"/></svg><svg class="lt" viewBox="0 0 40 60"><use href="#lb${c}"/>${u("c")}</svg></div>`;
  };
  return `<div class="v3"><svg width="0" height="0" style="position:absolute"><defs>${defs}</defs></svg><i class="au"></i><div class="sn"><div class="plate"></div>${G.rows.map((row, r) => [...row].map((c, j) => cell(c, j, row, r)).join("")).join("")}</div></div>`;
}

/** The screen's elements: back to front, the dark between the pictures and the lights. */
export function bootHtml(vs: readonly number[] = [B.variant]): string {
  const wave = vs.some((v) => v !== 1);
  const groups: string[] = Array.from({ length: B.bulb.groups }, () => "");
  bootBulbs.forEach((b, i) => {
    groups[i % groups.length] += `<b class="b" data-at="${b.at}" style="left:${pc(b.u)};top:${pc(b.v)}${wave ? `;--w:${+(b.at * B.finale.bulbWaveS).toFixed(2)}s` : ""}"></b>`;
  });
  const lights = groups.map((g, i) => `<div class="grp" style="animation-delay:${((-i * B.bulb.twinkleS) / groups.length).toFixed(2)}s">${g}</div>`).join("");
  const ratio = B.pic.w / B.pic.h;
  const glints = B.glints.map(([u, v, s, dur, at]) => `<b class="gl" style="left:${pc(u)};top:${pc(v)};width:${pc(s)};height:${pc(s * ratio)};animation-duration:${dur}s;animation-delay:${at}s"></b>`).join("");
  const spots = vs.includes(1) ? `<div class="v1"><div class="spot s0"></div><div class="spot s1"></div></div>` : "";
  const shade = vs.includes(1) ? `<div class="shade v1"></div>` : "";
  const dim = vs.some((v) => v !== 1) ? `<div class="dim"></div>` : "";
  return `<div id="lb-boot" role="status" aria-busy="true" data-v="${B.variant}"><div class="pic"><img class="pre" alt="" src="${B.preview}"><div class="cur"><img class="full" data-p="bg_curtain" alt=""></div>${spots}${glints}<img class="full" data-p="bg_portal" alt="">${shade}${dim}${vs.includes(2) ? html2() : ""}${vs.includes(3) ? html3() : ""}${lights}<div class="rays"></div><b class="star"></b><div class="veil"></div></div></div>`;
}
