// What comes out of a hat: the prize's icon with its number on a small plate. The same pair stands in the nests; over a hat the
// icon is alive (figure.ts).
import { Container, Sprite } from "pixi.js";
import { textRes } from "../../core/app";
import { keepSharp } from "../../ui/pixi/kit";
import { smooth } from "../../ui/pixi/smooth";
import { Sticker } from "../../ui/pixi/sticker";
import { tex } from "../../core/assets";
import { iconOf, sectorLabel, type Prize } from "../../design/catalog";
import type { ArtName } from "../../design/art";
import { sapperArt } from "../../design/parts/sapperArt";
import { sapperLook } from "../../design/parts/sapper";
import { Figure, figureOf, type FigureKind } from "./figure";
import { Body, Part } from "./parts";

const P = sapperLook.prize, S = sapperLook.show;
/** the plate of a prize that flies to the player is drawn as big as it stands in the middle of the screen: grown there, a small one was soft */
const BIG = S.center.k * S.foot.k;

/** to a whole device pixel */
const px = (v: number): number => Math.round(v * textRes) / textRes;

/** The plate with the prize's number («×3», «20%»); null for a prize without one. Origin: its middle. `shown`: the scale of the stage on the
 *  screen; `z`: it is drawn this much bigger than it stands on the stage, so on the screen it is never stretched. */
function plateOf(p: Prize, shown: number, z: number): Body | null {
  const l = sectorLabel(p);
  if (!l) return null;
  const word = new Sticker({ text: l.unitFirst ? l.unit + l.main : l.main + l.unit, role: "btnS", shown: Math.min(1, shown), bake: z, zoom: P.plate.letters });
  // the game's capsule drawn whole at its size: cut as a frame, the middle of so short a one is a few px stretched into a soft band;
  // whole device pixels, and set on them while it stands: its thin gold rim is not smeared over two
  const h = px(P.plate.h * z), w = px(Math.max(P.plate.minW * z, (word.textWidth + P.plate.pad * 2) * z)), cap = new Sprite(smooth("button2", w, h));
  cap.position.set(-w / 2, -h / 2);
  const face = new Container({ label: "plateFace", scale: 1 / z }), c = new Body({ label: "plate" });
  face.addChild(cap);
  c.addChild(face, word);
  c.once("destroyed", keepSharp(c, face, () => ({ x: -w / 2 / z, y: -h / 2 / z })));
  return c;
}

/** The plates' pictures, the big one and the nests', are drawn into the atlas ahead (a step of `Board.ready`), not as the first prize comes up. */
export function warmPlates(shown: number): void {
  for (const z of [BIG * shown, shown]) smooth("button2", px(P.plate.minW * z), px(P.plate.h * z));
}

/** the flat picture of a prize in this game: as it stands when its motion is over */
const flatOf = (p: Prize): ArtName => (figureOf(p) === "fan" ? sapperArt.prizes.fan.icon : iconOf(p));

export class PrizeView extends Body {
  readonly icon: Part;
  plate: Body | null = null;
  /** what it shows now */
  prize: Prize | null = null;
  /** the moving prizes it has shown, kept for the next time */
  private figures = new Map<FigureKind, Figure>();
  private figure: Figure | null = null;
  /** `at`: where the plate stands from the icon's middle; `alive`: the prize moves by itself (`act`) */
  constructor(private size: number, private at: { x: number; y: number }, private alive = false) {
    super({ label: "prize" });
    this.icon = new Part(tex("ic_video"), 0, 0, size, size);
    this.addChild(this.icon);
    this.visible = false;
  }
  show(p: Prize, shown: number): void {
    this.hide();
    this.visible = true;
    this.prize = p;
    const kind = this.alive ? figureOf(p) : null;
    if (kind) {
      const f = this.figures.get(kind) ?? new Figure(kind, this.size);
      this.figures.set(kind, f);
      this.addChildAt(f, 0);
      this.figure = f;
      f.rest();
    }
    this.icon.visible = kind === "flat" || !kind;
    if (this.icon.visible) this.icon.show(tex(flatOf(p)), this.size);
    this.plate = plateOf(p, shown, this.alive ? BIG * shown : shown);
    if (this.plate) this.addChild(this.plate.stand(this.at.x, this.at.y));
  }
  /** Its own motion as it comes out: a clap, a spin, a swing. */
  act(tl: gsap.core.Timeline, at: number): void {
    this.figure?.act(tl, at);
  }
  /** Its picture plays once more, short. */
  beat(tl: gsap.core.Timeline, at: number): void {
    this.figure?.beat(tl, at);
  }
  /** It comes without its motion. */
  plain(): void {
    this.figure?.plain();
  }
  hide(): void {
    this.rest();
    this.figure?.removeFromParent();
    this.figure = null;
    this.visible = false;
    this.plate?.destroy({ children: true, context: true });
    this.plate = null;
    this.prize = null;
  }
}
