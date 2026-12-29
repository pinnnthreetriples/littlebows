// A discount or one won video over the reels: the red page of all the games (games/chest/sale.ts) behind the wine curtain that has closed on them (saleWay.ts), fitted as a
// deck of videos is (games/chest/open.ts). What is under the page is not drawn; the curtain closes over it again, and opens on the reels as they stood.
import { Container, Rectangle } from "pixi.js";
import type { Step } from "../../core/ahead";
import { acquire, release, warmSpread } from "../../core/assets";
import { stageIn, type Layout } from "../../core/layout";
import { soundFor } from "../../core/sound";
import { layout, onLayout } from "../../core/viewport";
import { saleLook } from "../../design/parts/sale";
import { reelsBuyChests, reelsSale, reelsSaleClosed, type ReelsPlay } from "../../services/reels";
import { openSale, saleAhead } from "../chest/sale";
import { buyTries, giftShop, type SaleShop } from "../chest/saleShop";
import type { Way } from "./saleWay";

const OWNER = "reelsSale", BUNDLES = ["win", "chest", "sale"], CHESTS = 3, EXIT = "sale.toReels", AGAIN = 2000; // not-look: the server's own number of chests, the network's time

/** The page's pictures come while the reels rest: into the memory only. They go to the graphics card when a spin brings a discount or a video (`salePageAhead`). */
export const salePictures = (): Promise<unknown> => Promise.all(BUNDLES.map((b) => acquire(b, OWNER, undefined, false, "quiet")));
/** The same once the page is up: it is won, so on a lost connection they are asked for until they come, or he has gone. */
async function surely(gone: () => boolean): Promise<void> {
  while (!gone() && !(await salePictures().then(() => true, () => false))) await new Promise((done) => setTimeout(done, AGAIN));
}
export const dropSalePictures = (): void => BUNDLES.forEach((b) => release(b, OWNER, true));

const stage = (): { w: number; h: number } => {
  const { zone } = layout();
  return { w: zone.w, h: zone.h };
};
/** a discount that nobody has won: its numbers stand for the real ones */
const SAMPLE: SaleShop = {
  ...saleLook.sample, count: CHESTS, exit: EXIT, taken: () => [],
  buy: () => Promise.resolve("gone"), topup: () => Promise.resolve(false), leave: () => undefined,
};
/** the same for one video, whose words and buttons are its own */
const GIFT = giftShop({ count: CHESTS, price: 2 * saleLook.sample.full, left: 0 }, { exit: EXIT, rooms: false }); // not-look: the two others are priced
/** what is made while the reels rest */
export const samples = [SAMPLE, GIFT] as const;
/** The page made ahead, a part a step (games/chest/sale.ts `saleAhead`), once `salePictures` are here. Without `real`, while the reels rest: a sample. With it, as the reels still run
 *  to what it sells: its own numbers are written, and all it is drawn with goes to the graphics card, a picture a frame. */
export const salePageAhead = (shop: SaleShop, real = !samples.some((s) => s === shop)): Step[] => saleAhead(shop, stage(), real ? (pictures) => void warmSpread(pictures) : undefined);

/** What the page asks for this win: the chests of one video, or those of a discount. */
export function shopOf({ sale: percent, peeks, chests, play }: ReelsPlay): SaleShop {
  if (chests) return giftShop(chests, { exit: EXIT, rooms: false, play });
  const { full, unit } = reelsSale(percent);
  return {
    percent, full, unit, count: CHESTS, peeks, exit: EXIT, topup: buyTries, leave: reelsSaleClosed,
    taken: () => reelsSale(percent).taken,
    buy: (want) => reelsBuyChests(want, unit * want.length),
  };
}

export interface SaleOver {
  /** the chests that are his, once the reels stand bare again; null: it was dropped */
  bought: Promise<number | null>;
  /** The unchosen videos are back in the player's pool. Does not hold up the curtain. */
  readonly released: void | Promise<unknown>;
  /** the scene goes: the page is off at once, and what was won waits on the server */
  drop: () => void;
}

/** `way`: the curtain between the reels and the page, which has closed or is closing. `covered`: it hides the reels now. */
export function openSaleOver(root: Container, sells: SaleShop, way: Way, covered: () => void): SaleOver {
  let leave!: () => void, dropped = false, told = false;
  let released: void | Promise<unknown>;
  const left = new Promise<void>((r) => (leave = r));
  // the server hears of the way out once, and not at all if the scene was taken away
  const tell = (): void => {
    if (told || dropped) return;
    told = true;
    released = sells.leave();
  };
  const shop: SaleShop = { ...sells, leave: tell };

  const page = new Container({ label: "saleOver" }), host = new Container({ label: "chestHost" }), floor = new Container({ label: "saleFloor" }), area = new Rectangle();
  // no tap reaches the reels through it. It lies under the page and is not its parent: all that is inside a part that hears taps hears them too, and the prices took those of their chests
  floor.eventMode = "static";
  floor.hitArea = area;
  page.addChild(floor, host);
  const under = root.children.filter((c) => c.renderable && c !== way.body);
  root.addChildAt(page, root.getChildIndex(way.body));
  const size = stage();
  const fit = (l: Layout): void => {
    area.width = l.width;
    area.height = l.height;
    const { x, y, s } = stageIn(l.zone, size.w, size.h);
    host.scale.set(s);
    host.position.set(x, y);
  };
  fit(layout());
  const stopFit = onLayout(fit);
  const draw = (on: boolean): void => {
    for (const c of under) {
      c.renderable = on;
      // a picture that skips itself while clear (ui/pixi/clear.ts) says again whether it is drawn
      if (on) c.alpha = c.alpha;
    }
  };

  const run = async (): Promise<number | null> => {
    soundFor("chest", true);
    try {
      const pictures = surely(() => dropped);
      await Promise.race([way.shut(), left]);
      if (dropped) return null;
      draw(false);
      covered();
      await Promise.race([pictures, left]);
      if (dropped) return null;
      const bought = await openSale(host, shop, size, left, way);
      if (bought === null) return null;
      tell();
      return dropped ? null : bought;
    } finally {
      draw(true);
      stopFit();
      soundFor("", true);
      page.destroy({ children: true, context: true });
      dropSalePictures();
      if (!dropped) way.part();
    }
  };
  return {
    bought: run(),
    get released() { return released; },
    drop: () => {
      dropped = true;
      // the scene destroys what it holds: the page takes itself down when it has heard
      page.removeFromParent();
      leave();
    },
  };
}
