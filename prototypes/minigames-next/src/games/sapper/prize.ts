// What comes out of a hat: the prize's icon with its number on a small plate. The same pair stands in the nests; over a hat the
// icon is alive (figure.ts).
import { Container } from "pixi.js";
import { capsule } from "../../ui/pixi/frames";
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

/** The plate with the prize's number («×3», «20%»); null for a prize without one. Origin: its middle. `z`: it is drawn this much bigger than it stands. */
function plateOf(p: Prize, shown: number, z: number): Body | null {
  const l = sectorLabel(p);
  if (!l) return null;
  const word = new Sticker({ text: l.unitFirst ? l.unit + l.main : l.main + l.unit, role: "btnS", shown, zoom: z });
  const h = P.plate.h * z, w = Math.max(P.plate.minW * z, Math.ceil(word.textWidth) + P.plate.pad * 2 * z), cap = capsule(w, h);
  cap.position.set(-w / 2, -h / 2);
  const face = new Container({ label: "plateFace", scale: 1 / z }), c = new Body({ label: "plate" });
  face.addChild(cap, word);
  c.addChild(face);
  return c;
}

/** The big plate's picture is drawn into the atlas ahead (a step of `Board.ready`), not as the first prize comes up. */
export const warmPlate = (): void => capsule(P.plate.minW * BIG, P.plate.h * BIG).destroy({ children: true });

/** the flat picture of a prize in this game: as it stands when its motion is over */
export const flatOf = (p: Prize): ArtName => (figureOf(p) === "fan" ? sapperArt.prizes.fan.icon : iconOf(p));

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
    this.plate = plateOf(p, shown, this.alive ? BIG : 1);
    if (this.plate) this.addChild(this.plate.stand(this.at.x, this.at.y));
  }
  /** Its own motion as it comes out: a clap, a spin, a swing. */
  act(tl: gsap.core.Timeline, at: number): void {
    this.figure?.act(tl, at);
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
