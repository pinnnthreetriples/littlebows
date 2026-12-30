// «КАК ИГРАТЬ» on every entry to «Барабаны». The three pictures move as the lines come in.
import { Container, type TextureSource } from "pixi.js";
import type { Step } from "../../core/ahead";
import { reelsLook } from "../../design/parts/reels";
import { statesLook } from "../../design/parts/reelsStates";
import { rulesText, words } from "../../i18n/reels/ru";
import { pic } from "../../ui/pixi/kit";
import { type Icon, RulesWindow, wave } from "./rulesLines";

const R = statesLook.rules;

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

const rules = new RulesWindow({
  title: () => words.rules.title,
  tone: "legend",
  lines: () => [[alikeIcon, () => words.rules.alike], [gearIcon, () => rulesText.gears(reelsLook.catch.percent, reelsLook.catch.n)], [videoIcon, () => words.rules.video]],
  go: () => words.rules.go,
});

export const reelsRulesAhead = (q: Step[]): void => rules.ahead(q);
export const dropReelsRules = (): void => rules.drop();
export const openReelsRules = (): Promise<void> => rules.open(["reels"], (s) => s.close());
/** what the window draws: the scene keeps it on the graphics card */
export const reelsRulesSources = (): TextureSource[] => rules.sources();
