// What comes out of a hat: the prize's icon with its number on a small plate. The same pair stands in the nests; over a hat the
// icon is alive (figure.ts).
import { capsule } from "../../ui/pixi/frames";
import { Sticker } from "../../ui/pixi/sticker";
import { tex } from "../../core/assets";
import { iconOf, sectorLabel, type Prize } from "../../design/catalog";
import type { ArtName } from "../../design/art";
import { sapperArt } from "../../design/parts/sapperArt";
import { sapperLook } from "../../design/parts/sapper";
import { Figure, figureOf, type FigureKind } from "./figure";
import { Body, Part } from "./parts";

const P = sapperLook.prize;

/** The plate with the prize's number («×3», «20%»); null for a prize without one. Origin: its middle. */
function plateOf(p: Prize, shown: number): Body | null {
  const l = sectorLabel(p);
  if (!l) return null;
  const word = new Sticker({ text: l.unitFirst ? l.unit + l.main : l.main + l.unit, role: "btnS", shown });
  const w = Math.max(P.plate.minW, Math.ceil(word.textWidth) + P.plate.pad * 2), cap = capsule(w, P.plate.h);
  cap.position.set(-w / 2, -P.plate.h / 2);
  const c = new Body({ label: "plate" });
  c.addChild(cap, word);
  return c;
}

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
    this.plate = plateOf(p, shown);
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
