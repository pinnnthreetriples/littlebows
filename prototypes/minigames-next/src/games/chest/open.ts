// A deck of won videos on the screen of any game: the night shade, the chest (or the red page's three), Back, and the way from its
// summary into the secret room. The wheel's home and «Сапёр» open it here; what stood behind it is theirs.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import type { Step } from "../../core/ahead";
import { acquire, addLazyBundles, release } from "../../core/assets";
import { stageIn, type Layout } from "../../core/layout";
import { endShow, musicUnder, soundFor } from "../../core/sound";
import { go, popOverlay, pushOverlay, ready } from "../../core/nav";
import { setScene as setTeleScene } from "../../core/telemetry";
import { onLayout } from "../../core/viewport";
import type { Prize } from "../../design/catalog";
import { homeLook } from "../../design/parts/home";
import { palette } from "../../design/tokens";
import { saleLook } from "../../design/parts/sale";
import { chestLook } from "../../design/parts/chest";
import { enterBlue } from "../../fx/portal";
import type { Chests, Sale } from "../../services/api";
import { chestsOf, inPractice, last, leaveDeck, practiceNow, practiceReady, saleOf, saleSeen } from "../../services/game";
import { setDeckFrom, type DeckFrom } from "./from";
import { roomKnown } from "./known";
import { enterFirstKey } from "../../fx/firstKey";
import { chestAhead, openChest, type ChestEnd } from "./scene";
import { openSale, saleAhead } from "./sale";
import { piecesOf } from "./peek";
import { giftShop, playShop } from "./saleShop";

const stageOf = ({ zone }: Layout): { w: number; h: number } => ({ w: zone.w, h: zone.h });

/** The discount's own pictures (games/chest/saleBack.ts): the start does not know of them. */
const saleArt = (owner: string): Promise<void> => addLazyBundles().then(() => acquire("sale", owner, undefined, true));

/** each waiting window holds the chest's pictures under a name of its own (the next window may come before the last is gone) */
let waits = 0;
/** While the window of a won video waits for its tap (games/wheel/win.ts): the chest's pictures come (asked for by the tap, they came
 *  after it, under the shade), and what is left to make of them before it opens is returned, a piece a step. `free` is called when
 *  the window is gone: pictures of a chest nobody opened leave the graphics card (7.4 MiB stood there for a minute, 2026-12-22);
 *  an opened chest owns them by then, and they stay. */
export async function openAhead(L: Layout, p: Prize): Promise<{ steps: Step[]; free: () => void }> {
  const owner = `chestAhead${++waits}`;
  const size = stageOf(L), sale = saleOf(last(), p), trio = chestsOf(last(), p), names = sale || trio ? ["chest", "sale"] : ["chest"];
  const peeks = sale?.peeks ?? trio?.peeks;
  if (peeks?.some(Boolean)) void piecesOf(peeks).catch(() => undefined);
  await Promise.all(names.map((b) => (b === "sale" ? saleArt(owner) : acquire(b, owner, undefined, true))));
  const steps = sale || trio ? saleAhead(sale ? playShop(sale) : giftShop(trio!), size) : chestAhead(last()?.cards?.length || p.n, size.w, size.h);
  return { steps, free: () => names.forEach((b) => release(b, owner, true)) };
}

/** The red page of three chests, for a discount (`trio` null) or one video won, whose first chest is free. `seen`: its own way out closed it, not Back.
 *  `result` is null when nothing was won or he left before he took any: a won video waits for him on the server then. */
async function openRed(host: Container, sale: Sale | null, trio: Chests | null, size: { w: number; h: number }, left: Promise<void>): Promise<{ seen: boolean; result: ChestEnd["result"] }> {
  const shop = trio ? giftShop(trio) : playShop(sale!), seen = (await openSale(host, shop, size, left)) !== null, kept = shop.taken().length;
  if (!shop.gift || (!kept && !shop.gift.sold)) return { seen, result: null };
  const { sold, room } = shop.gift, at = host.toGlobal({ x: size.w / 2, y: size.h / 2 }); // not-look: the middle of the page
  return { seen, result: { kept, sold: +sold, keys: +sold, room, from: { x: at.x, y: at.y } } };
}

/** The chest and its deck on the screen itself (not the 390 stage), inside the safe zone; a night
 * shade fills the strips outside that band. Resolves when it is over: true when the player went on into the room.
 * `covered`: called once the shade covers the screen (the win window under it is taken down then, never before);
 * `from`: the game it was won in, named by its way-out button. */
export async function openDeck(root: Container, L: Layout, p: Prize, covered: () => void = () => undefined, from: DeckFrom = "wheel"): Promise<boolean> {
  setDeckFrom(from);
  const known = roomKnown();
  let entered = false;
  let end: ChestEnd | null = null;
  let stopFit: (() => void) | null = null;
  // the chests stand: they are made and the shade has covered the screen
  let made = false, shaded = false, leave!: () => void;
  const began = performance.now();
  const left = new Promise<void>((r) => (leave = r));
  // Back closes the chest (the deck waits on the server and in the stored choices, and opens again later). Until the chests
  // stand, the second tap of a double one is passed over; a wait that long is a slow network, and the player may go
  const onBack = (): void => {
    if (!(made && shaded) && performance.now() - began < chestLook.backWait * 1000) pushOverlay("modal", "deck", onBack);
    else leave();
  };
  setTeleScene("chest");
  musicUnder("room");
  soundFor("chest", true);
  const shade = new Sprite(Texture.WHITE), discount = !!saleOf(last(), p) || !!chestsOf(last(), p);
  // the discount's page is wine-red all round, never the night's blue (owner 2026-12-26)
  shade.tint = palette[discount ? saleLook.back.dark : "night5"];
  shade.width = L.width;
  shade.height = L.height;
  const host = new Container({ label: "chestHost" });
  host.position.set(L.zone.x, L.zone.y);
  root.addChild(shade, host);
  // Once the shade covers the screen, what lies under it is not drawn (nobody sees it); it is drawn again before the
  // shade goes, or the way into the room begins. `uncovered`: a shade whose tween ends after that hides nothing.
  const under: Container[] = [];
  let uncovered = false;
  const uncover = (): void => {
    uncovered = true;
    for (const c of under) {
      c.renderable = true;
      // a picture that skips itself while clear (ui/pixi/clear.ts) says again whether it is drawn
      c.alpha = c.alpha;
    }
    under.length = 0;
  };
  gsap.from(shade, {
    alpha: 0, duration: homeLook.timing.deckShade,
    onComplete: () => {
      shaded = true;
      covered();
      if (uncovered) return;
      for (const c of root.children.slice(0, root.getChildIndex(shade))) {
        if (!c.renderable) continue;
        c.renderable = false;
        under.push(c);
      }
    },
  });
  // in the history before anything is waited for: a second quick Back must not reach the scene under it
  pushOverlay("modal", "deck", onBack);
  try {
    // the chest draws with the win pictures too (after a reload they are not loaded yet)
    const pictures = Promise.all([acquire("win", "chest", undefined, true), acquire("chest", "chest", undefined, true), ...(discount ? [saleArt("chest")] : [])]);
    if (!(await Promise.race([pictures.then(() => true), left.then(() => false)]))) {
      // left before the chests came: nobody saw them, so they wait, a discount's too (no «skip» is sent)
      leaveDeck();
      return false;
    }
    if (inPractice() && !practiceNow().peeks.length) await Promise.race([practiceReady(), left]);
    // one video and a «Скидка» sector come as three ruby chests on the red page (sale.ts), else the deck's chest
    const size = stageOf(L), trio = chestsOf(last(), p), sale = saleOf(last(), p);
    // the chest is laid out once, for the window it opened in: a window that changes size later (Telegram's window
    // dragged on a computer, a phone turned) gets it scaled to fit and centred, the shade over all of it
    stopFit = onLayout((l) => {
      shade.width = l.width;
      shade.height = l.height;
      const { x, y, s } = stageIn(l.zone, size.w, size.h);
      host.scale.set(s);
      host.position.set(x, y);
    });
    made = true;
    if (sale) saleSeen();
    if (sale || trio) {
      const { seen, result } = await openRed(host, sale, trio, size, left);
      if (trio && !result) leaveDeck(); // left undecided
      if (!result?.room) {
        // the page has gone dark: the game comes back out of it (Back took it away: at once)
        uncover();
        if (seen) await gsap.to(shade, { alpha: 0, duration: saleLook.motion.leave });
        return false;
      }
      // it stands under the way into the room until that covers it
      end = {
        result,
        dispose: () => {
          host.visible = false;
          leave();
        },
      };
    } else {
      end = await openChest(host, p, size, left);
      if (!end.result) leaveDeck(); // left undecided
    }
    const r = end.result;
    // «В КОМНАТУ» on the summary: the first time, the first-key scene plays over the chest and carries the player in
    // (old deck-end.js → room/reveal.js); later the blue of the way through the door is born at the key nest and covers
    // the chest, with no door (owner 2026-12-15). Either way the room is taken by the same blue, under it.
    if (r?.room) {
      uncover();
      await acquire("room", "home", undefined, true);
      void ready("room", { portal: true });
      // the first key's scene takes the chest down first; the blue lets the summary stand under it, and takes it down once it covers the screen
      const way = !known && r.from ? await enterFirstKey(L, r.from, () => end?.dispose()) : await enterBlue(L, r.from ?? { x: L.width / 2, y: L.height / 2 }, () => end?.dispose());
      try {
        await go("room", { portal: true }, way);
        entered = true;
      } finally {
        way.cancel();
      }
    }
    return entered;
  } finally {
    uncover();
    gsap.killTweensOf(shade);
    stopFit?.();
    popOverlay("deck");
    end?.dispose();
    if (discount && end) await left; // the page takes itself down first
    host.destroy({ children: true, context: true });
    shade.destroy();
    release("chest", "chest");
    release("win", "chest");
    if (discount) release("sale", "chest");
    setDeckFrom("wheel");
    soundFor("", true);
    if (!entered) endShow();
  }
}
