// The game's one glint: a little star that twinkles, on the home and on the sheets. A file of its own: the home is in the start's script,
// and with the sheets' parts it used to bring their buttons, bars and prices there too.
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R, keyframesInto } from "../../fx/curves";
import { pic } from "./kit";

/** A node that moves by the clock. */
export interface Live extends Container {
  tick(t: number): void;
}

/** a glint's size, turn and light at a moment (written every frame, never made anew) */
const GLINT = [1, 0, 0];
/** A twinkling glint (old star-glint), `lag` seconds into its cycle. */
export function glintMark(size: number, lag = 0): Live {
  const c = new Container() as Live;
  const s = pic("fx_glint", size);
  s.blendMode = "add";
  c.addChild(s);
  const base = size / s.texture.width;
  c.tick = (t) => {
    const G = sheetsLook.glint;
    const u = ((((t + lag) % G.period) + G.period) % G.period) / G.period;
    keyframesInto(GLINT, u, G.frames);
    s.scale.set(base * GLINT[0]);
    s.rotation = GLINT[1] * D2R;
    s.alpha = GLINT[2];
  };
  return c;
}
