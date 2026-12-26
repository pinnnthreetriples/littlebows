// The pictures of the packs of tries, the bigger the richer: a ticket, a fan, a pile, a pouch, a gift box and the whole chest, each
// made of its own parts (design/parts/sheetsLate.ts shop.art). The tickets float one after another; a box's front wall is
// drawn over them, so they stand in it.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { D2R } from "../../fx/curves";
import { pic } from "../../ui/pixi/kit";
import type { Live } from "../../ui/pixi/glint";

const A = sheetsLateLook.shop.art;
type Spot = readonly [x: number, y: number, w: number, turn: number];

/** The tickets of a picture, back to front. */
class Tickets extends Container {
  private all: { c: Container; y: number }[];
  constructor(at: readonly Spot[]) {
    super({ label: "tickets" });
    this.all = at.map(([x, y, w, turn]) => {
      const c = new Container();
      c.addChild(pic("tk_body", w), pic("tk_star", w * A.star));
      c.position.set(x, y);
      c.rotation = turn * D2R;
      this.addChild(c);
      return { c, y };
    });
  }
  tick(t: number): void {
    for (let i = 0; i < this.all.length; i++) this.all[i].c.y = this.all[i].y - A.bob * Math.sin(((t + i * A.lag) / A.period) * Math.PI * 2);
  }
}

/** Tickets standing in something: its back, they, its front wall (`front`: how much lower the wall's middle is). */
function holder(back: ArtName, front: ArtName, L: { w: number; y: number; front: number; at: readonly Spot[] }): { parts: Container[]; tickets: Tickets; back: Sprite } {
  const b = pic(back, L.w), f = pic(front, L.w), tickets = new Tickets(L.at);
  b.y = L.y;
  f.y = L.y + L.front;
  return { parts: [b, tickets, f], tickets, back: b };
}

/** The picture of a pack of `count` tries, whole inside `w` × `h`. Origin: the middle of what is drawn. */
export function packArt(count: number, w: number, h: number): Live {
  const c = new Container({ label: "packArt" }) as Live;
  let tickets: Tickets;
  if (count >= 100) {
    const L = A.chest, box = holder("ch_box", "ch_front", L), lid = pic("ch_lid", L.lid.w);
    lid.y = L.lid.y;
    lid.scale.y *= L.lid.squash;
    c.addChild(lid, ...box.parts);
    tickets = box.tickets;
  } else if (count >= 25) { // not-look: which packs come in what
    const big = count >= 50, L = big ? A.box : A.pouch, box = big ? holder("sh_box", "sh_box_front", L) : holder("sh_pouch", "sh_pouch_front", L); // not-look: which packs come in what
    c.addChild(...box.parts);
    tickets = box.tickets;
  } else c.addChild((tickets = new Tickets(count >= 10 ? A.pile.at : count > 1 ? A.fan.at : A.ticket.at)));
  const b = c.getLocalBounds();
  c.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
  c.scale.set(Math.min(w / b.width, h / b.height));
  c.tick = (t) => tickets.tick(t);
  return c;
}
