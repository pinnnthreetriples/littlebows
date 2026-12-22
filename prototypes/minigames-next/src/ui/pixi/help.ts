// The round «?» of a game's rules (the sheet cross's base, the sign on it), as tall as the wallet's chips, the sign grown with it:
// in «Сапёр» and in the secret room.
import { Container } from "pixi.js";
import { homeLook } from "../../design/parts/home";
import { sapperLook } from "../../design/parts/sapper";
import { pressable, sharpPic } from "./kit";
import { Sticker } from "./sticker";

export const HELP = homeLook.starsChip.h;
export function helpButton(onTap: () => void): Container {
  const c = new Container({ label: "help" }), round = sharpPic("cx_base", HELP);
  round.label = "helpRound";
  c.addChild(round, new Sticker({ text: "?", role: "btn", zoom: HELP / sapperLook.rules.help.sign }));
  pressable(c, onTap, { hit: { x: -HELP / 2, y: -HELP / 2, w: HELP, h: HELP } });
  return c;
}
