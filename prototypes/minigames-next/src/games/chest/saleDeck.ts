// The chests of a won discount for the wheel and «Сапёр»: the page itself is the one of the reels (games/sale/), this is what it asks of the game: what the server sells, the shop of
// tries, the videos' pieces, Back, and giving the chests back once the page is closed. The bought videos go to the chat and never into a deck.
import type { Container } from "pixi.js";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { layout, onLayout } from "../../core/viewport";
import { reelsLook } from "../../design/parts/reels";
import { openShop } from "../../screens/sheets";
import { ApiError, isUndecided, type Sale } from "../../services/api";
import { chooseSale, onWallet, recount, saleSeen, spinsForNothing, triesCome, triesToPay } from "../../services/game";
import { t } from "../../services/i18n";
import type { Purchase } from "../../services/reels";
import { dropSalePictures, salePictures, SaleStand } from "../sale/stand";
import { sayShort } from "./common";
import { backWords } from "./from";
import { demoPeek, dropPieces, piecesOf } from "./peek";

/** Made ahead, while the win's window waits for its tap, and opened once. */
interface Deck { stand: SaleStand; open(host: Container, hidden: () => void): Promise<void> }
let ready: Promise<Deck> | null = null;
/** which sale it is: the demo makes the same one anew each time it is asked */
let making = "";

/** The page of this sale, its pictures and all it is made of: one for both who ask, the win's window and the tap on it. */
export function saleDeck(sale: Sale): Promise<Deck> {
  const key = JSON.stringify(sale);
  if (ready && making === key) return ready;
  making = key;
  return (ready = salePictures().then(() => make(sale)).catch((e: unknown) => {
    ready = null;
    throw e;
  }));
}
/** It has closed, or nobody opened it. */
export function dropSaleDeck(): void {
  const had = ready;
  ready = null;
  probeHook("saleReady", null);
  // left while it was still being made: its pictures go only once nothing draws them any more
  void (had ?? Promise.resolve(null)).then((d) => d?.stand.dispose(), () => undefined).then(() => void (ready || dropSalePictures()));
}

async function make(sale: Sale): Promise<Deck> {
  const count = sale.count ?? reelsLook.sale.n;
  let now = sale, gone = false, seen = false, hidden = (): void => undefined;
  const taken = (): readonly number[] => now.taken ?? [];
  /** The server's answer decides: these chests are his only if it names them. */
  const buy = async (chests: readonly number[]): Promise<Purchase> => {
    const whole = chests.length >= count - taken().length;
    try {
      now = { ...now, ...(await chooseSale(!whole ? "some" : now.state === "rest" ? "rest" : "all", chests, sale.unit)) };
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_tries") {
        await recount(sale.unit * chests.length);
        return "short";
      }
      // a failure of the server, or another price: the discount stands, the next tap asks again; a refusal: the chests are gone
      if (isUndecided(e) || (e instanceof ApiError && e.code === "price_changed")) throw e;
      return "gone";
    }
    return chests.every((c) => taken().includes(c)) ? "bought" : now.state === "done" ? "gone" : "changed";
  };
  const topup = async (need: number): Promise<boolean> => {
    const had = triesToPay(), paid = await openShop({ need });
    if (gone || (paid !== "stars" && paid !== "wallet")) return false;
    const come = await triesCome(need);
    if (!come && !gone) sayShort(need, had);
    return come;
  };
  const stand = new SaleStand({
    // (the owner's practice pays nothing: his numbers never refuse it)
    exit: () => t(backWords().full), buy, topup, taken, balance: () => (spinsForNothing() ? Math.max(triesToPay(), sale.unit * count) : triesToPay()), hidden: () => hidden(),
  });
  await stand.make(layout());
  probeHook("saleReady", () => true);
  const { page } = stand;
  // Back is the page's own cross: it stays the thing Back speaks to until the page has gone
  const back = (): void => pushOverlay("modal", "sale", () => {
    if (gone) return;
    back();
    page.ask();
  });
  const open = async (host: Container, onHidden: () => void): Promise<void> => {
    hidden = onHidden;
    const stops = [onLayout((l) => stand.place(l)), onWallet(() => void page.funds())];
    try {
      stand.place(layout());
      host.addChild(stand.root);
      if (sale.peeks?.some(Boolean) || demoPeek()) void piecesOf(Array.from({ length: count }, (_, i) => sale.peeks?.[i] || null)).then((p) => void (gone || stand.load(p)));
      back();
      saleSeen();
      seen = true;
      await stand.open(sale.percent, { full: sale.price, unit: sale.unit, taken: taken() });
    } finally {
      gone = true;
      popOverlay("sale");
      // closed before all of them were bought: the others go back now, not when the server's half hour runs out. Chests nobody saw wait
      if (seen && now.state !== "done") void chooseSale("skip").catch(() => undefined);
      for (const s of stops) s();
      stand.dispose();
      dropPieces();
    }
  };
  return { stand, open };
}
