// «КАК ИГРАТЬ» of «Барабаны»: three lines, each beside a living picture of the reels' own (three alike, a gear, the crystal ball), then on a second
// page what every picture gives, as the server has it now. It opens by itself on the first entry and by the «?» (scenes/reels.ts), made ahead in
// steps like the other rules (rulesLines.ts). Its look: design/parts/reelsStates.ts.
import { Container, type TextureSource } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { reelsLook } from "../../design/parts/reels";
import { statesLook } from "../../design/parts/reelsStates";
import { sapperLook } from "../../design/parts/sapper";
import { sheetsLook } from "../../design/parts/sheets";
import { prizeLine, prizesWord, rulesText, words } from "../../i18n/reels/ru";
import { type ReelsPrize, reelsPrizes, reelsPrizesAnew } from "../../services/reels";
import { label, pic, sourcesOf } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { starLines } from "../../ui/pixi/starLine";
import type { Sheet } from "./base";
import { RulesMoves } from "./reelsRulesMoves";
import { ctaW, type Icon, RulesWindow, wave } from "./rulesLines";

const R = statesLook.rules, P = statesLook.prizes, C = sapperLook.rules.cta, B = sheetsLook.layout.border;

function alikeIcon(): Icon {
  const A = R.alike, node = new Container({ label: "rulesAlike" }), all = [-1, 0, 1].map((i) => {
    const s = pic("rl_s_seven", A.size);
    s.x = i * A.step;
    return s;
  });
  node.addChild(...all);
  return {
    node,
    tick: (t) => {
      for (let i = 0; i < all.length; i++) all[i].y = A.bob * wave(t, A.period, -i * A.lag);
    },
  };
}
function gearIcon(): Icon {
  const G = R.gear, node = new Container({ label: "rulesGear" }), gear = pic("rl_ct_gear1", G.size);
  node.addChild(gear);
  return { node, tick: (t) => void (gear.rotation = (t / G.turnS) * Math.PI * 2) };
}
function videoIcon(): Icon {
  const V = R.video, node = new Container({ label: "rulesVideo" }), orb = pic("rl_s_orb", V.size);
  node.addChild(orb);
  return { node, tick: (t) => void (orb.y = V.bob * wave(t, V.period)) };
}

type Row = { node: Container; icon: Container | null; words: Container; hangs: boolean };
/** what one picture gives, the picture first */
function row(prizes: readonly ReelsPrize[], w: number): Row {
  const node = new Container({ label: "prizeRow" }), art = pic(`rl_s_${prizes[0].symbol}`, P.icon), at = P.icon + P.gap, text = prizeLine(prizes);
  const lines = starLines(text, "text", w - at, 0), line = lines ?? label(text, "text", { align: "left", wrap: w - at }), tall = Math.max(P.row, line.height);
  art.position.set(P.icon / 2, tall / 2);
  // starLines hangs from its top, a label stands on its middle
  line.position.set(at, lines ? (tall - line.height) / 2 : tall / 2);
  node.addChild(art, line);
  return { node, icon: art, words: line, hangs: !!lines };
}
/** the prizes by their picture, the picture with the biggest first (the server's order is from the smallest) */
function byPicture(): ReelsPrize[][] {
  const all = new Map<string, ReelsPrize[]>();
  for (const p of reelsPrizes()) all.set(p.symbol, [...(all.get(p.symbol) ?? []), p]);
  return [...all.values()].reverse();
}
/** some come with bought tickets alone: it is said under the list */
function footnote(w: number): Container | null {
  return reelsPrizes().some((p) => p.paid) ? label(words.rules.paid, "text", { align: "center", wrap: w }) : null;
}
/** all of them under one another */
function list(w: number): { node: Container; h: number; rows: Row[] } {
  const node = new Container({ label: "prizes" }), rows: Row[] = [], foot = footnote(w);
  let y = 0;
  for (const prizes of byPicture()) {
    const r = row(prizes, w);
    r.node.y = y;
    y += Math.max(P.row, r.node.height);
    node.addChild(r.node);
    rows.push(r);
  }
  if (foot) {
    foot.position.set(w / 2, y + P.foot + foot.height / 2);
    y += P.foot + foot.height;
    node.addChild(foot);
    rows.push({ node: foot, icon: null, words: foot, hangs: false });
  }
  return { node, h: y, rows };
}

const stand = new Container({ label: "reelsRulesStand" });
// The second page is drawn a row at a time and taken apart. Keep its letter and picture pages through park too.
const prizeSources = new Set<TextureSource>();
const once = (make: () => Container | null): Step => () => {
  const c = make();
  if (!c) return;
  drawAhead(c, stand);
  sourcesOf(c, prizeSources);
  c.destroy({ children: true, context: true });
};
/** how the window that is open moves */
let moves: RulesMoves | null = null;
const rules = new RulesWindow({
  title: () => words.rules.title,
  tone: "legend",
  lines: () => [[alikeIcon, () => words.rules.alike], [gearIcon, () => rulesText.gears(reelsLook.catch.percent, reelsLook.catch.n)], [videoIcon, () => words.rules.video]],
  go: () => words.rules.next,
  moves: (s, lines, cta) => {
    moves?.drop();
    moves = new RulesMoves(s, lines, cta);
  },
  fall: statesLook.moves.fall,
  // a row a frame: the whole list at once stood the page still for 0.2 s on a slow phone
  more: (inner) => [...byPicture().map((prizes) => once(() => row(prizes, inner).node)), once(() => footnote(inner)), once(() => new LampButton(words.rules.go, ctaW())), once(() => new Ribbon(prizesWord, "legend"))],
});

/** the prizes, on the window's second page */
function prizesPage(s: Sheet): void {
  const page = new Container({ label: "prizesPage" }), { node, h, rows } = list(s.inner), b = new LampButton(words.rules.go, ctaW(), { onTap: () => s.close() });
  const rest = s.top + C.top + b.h + C.bottom + B, air = P.head, k = Math.min(1, (s.maxH - rest - air) / h);
  // a low screen: the whole list is smaller
  node.scale.set(k);
  node.position.set(B + (s.inner * (1 - k)) / 2, s.top + air);
  b.position.set(s.bw / 2, s.top + air + h * k + C.top + b.h / 2);
  page.addChild(node, b);
  s.tick((time) => {
    if (!b.destroyed) b.update(time);
  });
  moves?.list(rows);
  s.page(page, air + h * k + rest, prizesWord);
}

export const reelsRulesAhead = (q: Step[]): void => rules.ahead(q);
export const dropReelsRules = (): void => {
  moves = null;
  prizeSources.clear();
  rules.drop();
};
/** `shown`: they come by themselves on the first entry, right after the table was read. The server has not said what can be won: the lines alone. */
export function openReelsRules(shown?: () => void): Promise<void> {
  if (!shown) reelsPrizesAnew();
  return rules.open(["reels"], (s) => (reelsPrizes().length ? prizesPage(s) : s.close()), shown);
}
/** what the window draws: the scene keeps it on the graphics card */
export const reelsRulesSources = (): TextureSource[] => [...rules.sources(), ...prizeSources];
