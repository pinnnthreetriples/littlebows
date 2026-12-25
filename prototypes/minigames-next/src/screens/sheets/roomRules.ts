// The secret room's «?» (owner 2026-12-22): how the room works in three lines, each beside a living picture (the key, the
// sapphire, the star), then on a second page taking the stars out in short numbered lines (drawn as the terms of
// withdraw.ts; the days and the least withdrawal are the server's). One button leads through both. Its look: design/parts/room.ts `scene.rules`.
import { Container, type TextureSource } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { roomLook } from "../../design/parts/room";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { getWithdraw, topupClosed } from "../../services/game";
import { num } from "../../services/i18n";
import { pic, warmWord } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { sapperLook } from "../../design/parts/sapper";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { ctaW, RulesWindow, wave, type Icon } from "./rulesLines";
import { terms } from "./withdraw";

const R = roomLook.scene.rules, C = sapperLook.rules.cta, B = sheetsLook.layout.border;

function keyIcon(): Icon {
  const K = R.key, node = new Container({ label: "rulesKey" }), drift = new Container();
  const gem = pic("nt_key_gem_xl", K.size);
  gem.blendMode = "add";
  drift.addChild(pic("nt_key_xl", K.size), gem);
  node.addChild(drift);
  return {
    node,
    tick: (t) => {
      const w = wave(t, K.period);
      drift.rotation = K.deg * w * D2R;
      drift.y = -K.rise * w;
      gem.alpha = K.gem * (0.5 + 0.5 * wave(t, K.gemPeriod));
    },
  };
}

function hubIcon(): Icon {
  const H = R.hub, node = new Container({ label: "rulesHub" });
  const sun = pic("nw_hub_sun", H.sun), gem = pic("nw_hub_gem", H.gem), k = gem.scale.x;
  node.addChild(sun, pic("nw_hub_ring", H.ring), gem);
  return {
    node,
    tick: (t) => {
      sun.rotation = (t / H.turn) * Math.PI * 2;
      gem.scale.set(k * (1 + H.swell * wave(t, H.period)));
    },
  };
}

function starIcon(): Icon {
  const S = R.star, node = new Container({ label: "rulesStar" }), big = pic("rb_star", S.size);
  const small = S.small.map(([x, y, size]) => {
    const p = pic("rb_star", size);
    p.position.set(x, y);
    return p;
  });
  const ks = small.map((p) => p.scale.x);
  node.addChild(...small, big);
  return {
    node,
    tick: (t) => {
      const w = wave(t, S.period);
      big.y = -S.bob * w;
      big.rotation = S.deg * w * D2R;
      for (let i = 0; i < small.length; i++) small[i].scale.set(ks[i] * (S.lo + (1 - S.lo) * (0.5 + 0.5 * wave(t, S.twinkle, S.small[i][3]))));
    },
  };
}

const stand = new Container({ label: "roomRulesStand" });
/** the second page's lines */
function pageTexts(): string[] {
  const w = getWithdraw();
  return [tk("room.rules.wait", { d: w.days }), tk("room.rules.out", { min: num(w.min) }), tk("wd.term5"), ...(topupClosed() ? [] : [tk("room.rules.bought")]), tk("room.rules.check"), tk("room.rules.again")];
}
/** a piece of the second page is made, drawn once unseen and taken apart: its letters and pictures stay made */
const once = (make: () => Container): Step => () => {
  const c = make();
  drawAhead(c, stand);
  c.destroy({ children: true, context: true });
};
const rules = new RulesWindow({
  title: () => tk("room.title"),
  tone: "epic",
  lines: () => [[keyIcon, "room.rules.key"], [hubIcon, "room.rules.spin"], [starIcon, "room.rules.stars", { d: getWithdraw().days }]],
  go: () => tk("intro.next"),
  more: (inner) => [
    ...pageTexts().flatMap((text, i) => [() => warmWord("hot", `${i + 1}.`), once(() => terms(inner, [text]).node)]),
    // all of them on their plate: the letters are made, the plate is drawn at its height
    once(() => terms(inner, pageTexts()).node),
    once(() => new LampButton(tk("intro.ok"), ctaW())),
    once(() => new Ribbon(tk("wd.title"), "epic")),
  ],
});

/** taking the stars out, on the window's second page */
function outPage(s: Sheet): void {
  const page = new Container({ label: "terms" }), t = terms(s.inner, pageTexts());
  t.node.position.set(B, s.top);
  const b = new LampButton(tk("intro.ok"), ctaW(), { onTap: () => s.close() }), at = s.top + t.h + C.top, h = at + b.h + C.bottom + B;
  b.position.set(s.bw / 2, at + b.h / 2);
  // a screen too low for the button (a phone on its side): the cross is enough there
  b.visible = h <= s.maxH;
  page.addChild(t.node, b);
  s.tick((time) => {
    if (!b.destroyed) b.update(time);
  });
  s.page(page, b.visible ? h : s.top + t.h + sheetsLook.layout.padTop + B, tk("wd.title"));
}

/** the window in small steps (core/ahead.ts): the room runs them as it comes in */
export const roomRulesAhead = (q: Step[]): void => rules.ahead(q);
export const dropRoomRules = (): void => rules.drop();
export const roomRulesSources = (): TextureSource[] => rules.sources();
export const openRoomRules = (): Promise<void> => rules.open(["room", "night"], outPage);
