// The discount over the reels: the red page of all the games (games/chest/sale.ts) on its wine shade over the whole screen, fitted as a deck of
// videos is (games/chest/open.ts). What the shade covers is not drawn; then it goes, and the reels stand as they were.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import type { Step } from "../../core/ahead";
import { acquire, release, upload } from "../../core/assets";
import { stageIn, type Layout } from "../../core/layout";
import { soundFor } from "../../core/sound";
import { layout, onLayout } from "../../core/viewport";
import { homeLook } from "../../design/parts/home";
import { saleLook } from "../../design/parts/sale";
import { palette } from "../../design/tokens";
import { reelsBuyChests, reelsSale, reelsSaleClosed } from "../../services/reels";
import { openSale, saleAhead } from "../chest/sale";
import { buyTries, type SaleShop } from "../chest/saleShop";

const OWNER = "reelsSale", BUNDLES = ["win", "chest", "sale"], CHESTS = 3, EXIT = "sale.toReels", AGAIN = 2000; // not-look: the server's own number of chests, the network's time

/** The page's pictures come while the reels rest: into the memory only. They go to the graphics card when a spin brings a discount (`salePageAhead`). */
export const salePictures = (): Promise<unknown> => Promise.all(BUNDLES.map((b) => acquire(b, OWNER, undefined, false, "quiet")));
/** The same once the page is up: a discount is won, so on a lost connection they are asked for until they come, or he has gone. */
async function surely(gone: () => boolean): Promise<void> {
  while (!gone() && !(await salePictures().then(() => true, () => false))) await new Promise((done) => setTimeout(done, AGAIN));
}
export const dropSalePictures = (): void => BUNDLES.forEach((b) => release(b, OWNER, true));

const stage = (): { w: number; h: number } => {
  const { zone } = layout();
  return { w: zone.w, h: zone.h };
};
/** The page made ahead, a part a step (games/chest/sale.ts `saleAhead`), once `salePictures` are here. Without `percent`, while the reels rest: with numbers that stand for the real ones. With it,
 *  as the reels still run to a discount: its own numbers are written, and all it is drawn with goes to the graphics card, a picture a frame. */
export function salePageAhead(percent?: number): Step[] {
  const at = percent === undefined ? saleLook.sample : { percent, ...reelsSale(percent) };
  const shop: SaleShop = {
    percent: at.percent, full: at.full, unit: at.unit, count: CHESTS, exit: EXIT, taken: () => [],
    buy: () => Promise.resolve("gone"), topup: () => Promise.resolve(false), leave: () => undefined,
  };
  return saleAhead(shop, stage(), percent === undefined ? undefined : (root) => void upload(root, true));
}

export interface SaleOver {
  /** the chests bought, once the reels stand bare again; null: it was dropped */
  bought: Promise<number | null>;
  /** the scene goes: the page is off at once, and the discount waits on the server */
  drop: () => void;
}

/** `covered`: the shade hides the reels now. */
export function openSaleOver(root: Container, percent: number, peeks: SaleShop["peeks"], covered: () => void): SaleOver {
  let leave!: () => void, dropped = false, told = false;
  const left = new Promise<void>((r) => (leave = r));
  // the server hears of the way out once, and not at all if the scene was taken away
  const tell = (): void => {
    if (told || dropped) return;
    told = true;
    reelsSaleClosed();
  };
  const { full, unit } = reelsSale(percent);
  const shop: SaleShop = {
    percent, full, unit, count: CHESTS, peeks, exit: EXIT, topup: buyTries, leave: tell,
    taken: () => reelsSale(percent).taken,
    buy: (chests) => reelsBuyChests(chests, unit * chests.length),
  };

  const page = new Container({ label: "saleOver" }), shade = new Sprite(Texture.WHITE), host = new Container({ label: "chestHost" });
  shade.tint = palette[saleLook.back.dark];
  // no tap reaches the reels through it
  shade.eventMode = "static";
  page.addChild(shade, host);
  const under = root.children.filter((c) => c.renderable);
  root.addChild(page);
  const size = stage();
  const fit = (l: Layout): void => {
    shade.width = l.width;
    shade.height = l.height;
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
      const shaded = new Promise<void>((done) => void gsap.from(shade, { alpha: 0, duration: homeLook.timing.deckShade, onComplete: done }));
      const pictures = surely(() => dropped);
      await Promise.race([shaded, left]);
      if (dropped) return null;
      draw(false);
      covered();
      await Promise.race([pictures, left]);
      if (dropped) return null;
      const bought = await openSale(host, shop, size, left);
      if (bought === null) return null;
      tell();
      draw(true);
      await gsap.to(shade, { alpha: 0, duration: saleLook.motion.leave });
      return dropped ? null : bought;
    } finally {
      draw(true);
      gsap.killTweensOf(shade);
      stopFit();
      soundFor("", true);
      page.destroy({ children: true, context: true });
      dropSalePictures();
    }
  };
  return {
    bought: run(),
    drop: () => {
      dropped = true;
      // the scene destroys what it holds: the page takes itself down when it has heard
      page.removeFromParent();
      leave();
    },
  };
}
