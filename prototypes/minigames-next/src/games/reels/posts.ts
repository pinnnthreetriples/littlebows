// On a screen wider than the theatre two great columns stand at its sides: the arch springs from their capitals, the console lies between their bases, and what is painted of
// both ends behind them. The same links, joints, capital and base as the columns between the drums, larger. Placed once a layout; on a phone they are not there.
import { Container, type Sprite } from "pixi.js";
import { fieldLook } from "../../design/parts/reelsField";
import { reelsLook } from "../../design/parts/reels";
import { Links } from "./columns";
import { part, spr } from "./parts";
import { pillared } from "./wings";

const P = fieldLook.posts, W = reelsLook.stage.w, SIDES = [0, W];

export class Posts extends Container {
  private readonly links = new Links(P.k);
  private readonly caps: Sprite[] = SIDES.map((x) => spr("rl_col_cap", x, 0, P.cap));
  private readonly feet: Sprite[] = SIDES.map((x) => spr("rl_col_base", x, 0, P.cap));
  private readonly crowns: Sprite[] = SIDES.map((x) => spr("rl_crest", x, 0, P.crown));
  /** a stone on each where the console begins and where its rows part */
  private readonly joints: Sprite[][] = P.joints.map(() => SIDES.map((x) => spr("rl_col_joint", x, 0, P.k)));
  constructor() {
    super({ label: "posts" });
    this.addChild(this.links, ...this.joints.flat(), ...this.crowns, ...this.caps, ...this.feet);
    for (const s of this.crowns) s.anchor.set(0.5, P.foot);
    this.eventMode = "none";
    this.visible = false;
  }
  /** down to `low`, the screen's foot; `arch`: its foot, `desk`: where the console begins */
  place(low: number, arch: number, desk: number, wide: number): void {
    if (!(this.visible = pillared(wide))) return;
    const { links } = this, long = part("rl_col").height * P.k, cap = this.caps[0].height / 2, foot = this.feet[0].height / 2;
    const at = [arch, desk], from = arch - P.top + cap, to = low - foot, n = Math.ceil((to - from) / long), h = (to - from) / n;
    links.begin();
    for (const x of SIDES) for (let i = 0; i < n; i++) links.put(x, from + i * h, h);
    links.end();
    for (const s of this.caps) s.y = from;
    for (const s of this.crowns) s.y = from - cap;
    for (const s of this.feet) s.y = to;
    P.joints.forEach(([side, y], i) => {
      for (const s of this.joints[i]) s.y = at[side] + y;
    });
  }
}
