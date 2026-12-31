// «ПОПЫТКИ», the shop of tries (owner 2026-12-24: «как в клеш рояль, клеш оф кленс, роял матч»): six packs, the whole chest across the
// top, two middle ones, three small ones (sheets/shopCard.ts). A tap on a pack asks how to pay for it (payChoice.ts). The struck price is what as many single tries cost, as the bot counts it. Opened for
// want of tries, it marks the smallest pack that covers them (no words about it: owner 2026-12-22 of the top-up).
import type { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { soundFor } from "../../core/sound";
import { probeHook } from "../../core/probe";
import type { ServerPack } from "../../services/api";
import { accountPays, onWallet, packs, refresh, triesToPay } from "../../services/game";
import type { Sheet, SheetOpts } from "./base";
import { runTries, tk } from "./flows";
import { ownFor, payAhead, payTap, waysOf, type Ask, type PayMethod } from "./payChoice";
import { note } from "./parts";
import { packArt } from "./shopArt";
import { ownPrice, PackCard } from "./shopCard";
import { Spare } from "./spare";

const SH = sheetsLateLook.shop, B = sheetsLook.layout.border;
type Look = { cols: number; h: number; low: number };
type Row = Look & { packs: ServerPack[] };

/** The packs in the shop's rows, the biggest on top, each row from the smaller to the bigger. A bot with fewer packs fills the
 *  lower rows first. */
function rowsOf(list: ServerPack[], looks: readonly Look[]): Row[] {
  const left = [...list].sort((a, b) => a.count - b.count), rows: Row[] = [];
  for (const r of [...looks].reverse()) if (left.length) rows.unshift({ ...r, packs: left.splice(0, r.cols) });
  return rows;
}

/** a pack can be paid for; `money`: only with money */
const sells = (money = false): boolean => {
  const { stars, crypto } = waysOf();
  return stars || crypto || (!money && accountPays());
};
const askOf = (p: ServerPack, money = false): Ask => ({ stars: p.stars, own: money ? null : ownFor(ownPrice(p)), count: p.count, art: (w, h) => packArt(p.count, w, h) });
const sheetOf = (): SheetOpts => ({ title: tk("shop.title"), tone: "legend", home: true, bundles: ["shop"] });

/** where a pack's card stands: its left edge, its top, its size */
interface Spot { pack: ServerPack; hero: boolean; x: number; y: number; w: number; h: number }
interface Plan { note: Container | null; slot: number; h: number; spots: Spot[] }
/** Where everything stands on the sheet: on a low screen the note goes, then every row comes down by the same share of what it can; on one
 *  too low for that too (a phone on its side) the chest is a card as the others are, in two rows. */
function plan(s: Sheet): Plan {
  const cw = s.inner, pays = sells();
  const room = (from: number): number => s.maxH - from - SH.gap * (rows.length - 1) - SH.bottom - B;
  const sum = (of: "h" | "low"): number => rows.reduce((a, r) => a + r[of], 0);
  let rows = rowsOf(packs(), SH.rows);
  const flat = room(s.top) < sum("low");
  if (flat) rows = rowsOf(packs(), SH.flat.rows);
  const full = sum("h"), least = sum("low");
  let y = s.top, nt: ReturnType<typeof note> | null = note(tk(pays ? "shop.note" : "shop.none"), cw);
  const noted = y + nt.height + SH.note.gap;
  if (room(noted) >= full || !pays) {
    nt.position.set(s.bw / 2, y + nt.height / 2);
    y = noted;
  } else {
    nt.destroy({ children: true });
    nt = null;
  }
  // the ribbon's tails hang over the corners of the first row
  if (!nt) y += Math.max(0, Math.min(flat ? SH.clear.flat : SH.clear.hero, room(y) - least));
  const share = Math.max(0, Math.min(1, (room(y) - least) / (full - least))), slot = y, spots: Spot[] = [];
  for (const r of rows) {
    const w = (cw - SH.gap * (r.packs.length - 1)) / r.packs.length, h = Math.round(r.low + (r.h - r.low) * share);
    r.packs.forEach((pack, i) => spots.push({ pack, hero: r.cols === 1, x: B + i * (w + SH.gap), y, w, h }));
    y += h + SH.gap;
  }
  return { note: nt, slot, h: y - SH.gap + SH.bottom + B, spots };
}
const cardAt = (a: Spot, tap: () => void): PackCard => {
  const card = new PackCard(a.pack, a.w, a.h, a.hero, tap);
  card.position.set(a.x + a.w / 2, a.y + a.h / 2);
  return card;
};

/** the shop on its sheet; `tap`: what a tap on a card does, told when it opens */
interface Laid { s: Sheet; at: Plan; cards: PackCard[]; tap: (i: number) => void }
/** The shop is kept ready, made a card a step while the home rests: the tap that opens it builds nothing. */
export const shopSpare = new Spare<Laid>({
  opts: sheetOf,
  says: () => JSON.stringify([packs(), waysOf(), accountPays()]),
  begin: (s) => ({ s, at: plan(s), cards: [], tap: () => undefined }),
  warm: ({ s, at }) => payAhead(s, waysOf, at.spots.map((a) => askOf(a.pack))),
  lay: (l) => [
    () => void (l.at.note && l.s.content.addChild(l.at.note)),
    ...l.at.spots.map((a, i) => () => {
      l.cards.push(l.s.content.addChild(cardAt(a, () => l.tap(i))));
    }),
  ],
});
probeHook("shop", () => ({ made: shopSpare.made }));

/** `need`: the tries of what the player was buying when they ran short. `money`: only a purchase with money helps (the withdrawal asks for
 *  one), so the stars of the account are no way to pay. `from`: see runTries
 *  (flows.ts). `ways`: the owner's list of screens opens it on the choice of how to pay. */
export interface ShopOpts { need?: number; money?: boolean; ways?: boolean; from?: string }

/** Answers how the player went to pay; null: the shop was closed without it. */
export async function openShop(o: ShopOpts = {}): Promise<PayMethod | null> {
  let went: PayMethod | null = null;
  const laid = await shopSpare.open(), { s, at } = laid;

  let running = false;
  const buy = async (count: number, method: PayMethod, price: number): Promise<void> => {
    if (running) return;
    running = true;
    if ((await runTries(count, s, method, price, o.from)).went) went = method;
    running = false;
  };
  const cards = laid.cards.map((card) => {
    const { count } = card.pack;
    return { card, count, tap: payTap(s, waysOf, (m, price) => void buy(count, m, price), () => askOf(card.pack, o.money)) };
  });
  laid.tap = (i) => cards[i].tap();
  const missing = (o.need ?? 0) - triesToPay();
  if (missing > 0) cards.filter((c) => c.count >= missing).sort((a, b) => a.count - b.count)[0]?.card.mark({ w: s.bw, h: at.h });
  /** the packs are dim while there is no way to pay for them (every way is switched off) */
  const dim = (): void => {
    for (const c of cards) c.card.able = sells(o.money);
  };
  dim();
  s.errorSlot(at.slot, cards.map((c) => c.card));

  s.tick((t) => {
    for (const c of cards) c.card.tick(t);
  });
  // the account alone is left, and the withdrawal asks for money: the note over the packs does not know it
  if (sells() && !sells(o.money)) s.showError(tk("shop.none"));
  s.present(at.h, cards.map((c) => c.card));
  // the prices of now: the ones on the page are of its last look at the server
  const stop = onWallet(() => {
    if (s.isClosed) return;
    for (const c of cards) {
      const p = packs().find((n) => n.count === c.count);
      if (p) c.card.reprice(p);
    }
    dim();
  });
  const previous = soundFor("shop", true);
  void s.done.then(() => { stop(); soundFor(previous, true); });
  void refresh().catch(() => undefined);
  if (o.ways) cards[0]?.tap();
  await s.done;
  return went;
}
