// What comes out of a hat: the prize's icon with its number on a small plate. The same pair stands in the nests.
import { capsule } from "../../ui/pixi/frames";
import { Sticker } from "../../ui/pixi/sticker";
import { tex } from "../../core/assets";
import { iconOf, sectorLabel, type Prize } from "../../design/catalog";
import { sapperLook } from "../../design/parts/sapper";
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

export class PrizeView extends Body {
  readonly icon: Part;
  plate: Body | null = null;
  /** what it shows now */
  prize: Prize | null = null;
  /** `at`: where the plate stands from the icon's middle */
  constructor(private size: number, private at: { x: number; y: number }) {
    super({ label: "prize" });
    this.icon = new Part(tex("ic_video"), 0, 0, size, size);
    this.addChild(this.icon);
    this.visible = false;
  }
  show(p: Prize, shown: number): void {
    this.hide();
    this.visible = true;
    this.prize = p;
    this.icon.show(tex(iconOf(p)), this.size);
    this.plate = plateOf(p, shown);
    if (this.plate) this.addChild(this.plate.stand(this.at.x, this.at.y));
  }
  hide(): void {
    this.rest();
    this.visible = false;
    this.plate?.destroy({ children: true, context: true });
    this.plate = null;
    this.prize = null;
  }
}
