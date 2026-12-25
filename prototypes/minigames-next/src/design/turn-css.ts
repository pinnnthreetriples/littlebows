// The CSS and the markup of the screen that asks to stand the device up (numbers: design/parts/turn.ts; when it shows: src/boot/turn.js). It is
// written into index.html by tools/boot-page.ts, before the game's script and its CSS variables. Only transform moves.
import { turnLook as T } from "./parts/turn";
import { hex } from "./tokens";

const { phone: P, wheel: W, turn: M, words: S } = T;
/** the wheel's sectors, red and blue in turn */
const sectors = Array.from({ length: W.sectors }, (_, i) => `${hex(i % 2 ? "blue2" : "red8")} ${(i * 360) / W.sectors}deg ${((i + 1) * 360) / W.sectors}deg`).join(",");

export function turnCss(): string {
  return `#lb-turn{position:fixed;left:0;top:0;right:0;bottom:0;z-index:${T.z};box-sizing:border-box;padding:${T.pad}px;display:grid;place-content:center;justify-items:center;gap:${T.gap}px;text-align:center;touch-action:none;background:radial-gradient(circle at ${T.glow.at[0]}% ${T.glow.at[1]}%,${hex("violet9")},${hex("violet14")} ${T.glow.end}%)}
#lb-turn[hidden]{display:none}
#lb-turn .ph{box-sizing:border-box;width:${P.w}px;height:${P.h}px;margin:0 ${(P.h - P.w) / 2}px;border:${P.rim}px solid ${hex("gold5")};border-radius:${P.round}px;background:${hex("night4")};display:grid;place-content:center;animation:lb-turn ${M.s}s ease-in-out infinite}
#lb-turn .wh{box-sizing:border-box;width:${W.size}px;height:${W.size}px;border:${W.rim}px solid ${hex("gold9")};border-radius:50%;background:radial-gradient(circle,${hex("red7")} ${W.hub / 2 - 1}px,${hex("gold5")} ${W.hub / 2}px ${W.hub / 2 + 1}px,transparent ${W.hub / 2 + 2}px),conic-gradient(${sectors})}
#lb-turn p{margin:0;max-width:${S.w}px;font:800 ${S.size}px/${S.line} ${S.faces};color:${hex("gold5")}}
@keyframes lb-turn{0%,${M.rise}%,100%{transform:rotate(${M.lies}deg)}${M.stands}%,${M.back}%{transform:none}}`;
}

export const turnHtml = (): string => `<div id="lb-turn" role="alert" hidden><div class="ph"><div class="wh"></div></div><p></p></div>`;
