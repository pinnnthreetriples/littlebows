// «ПОПЫТКИ», the shop of tries (owner 2026-12-24: «как в клеш рояль, клеш оф кленс, роял матч»): six packs, the whole chest across the
// top, two middle ones, three small ones (sheets/shopCard.ts). A tap on a pack buys it: with one way to pay it goes straight there, with
// two the panel turns to «ОПЛАТА» (payChoice.ts). The struck price is what as many single tries cost, as the bot counts it.
import type { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import type { Step } from "../../core/ahead";
import { probeHook } from "../../core/probe";
import { DEMO, type ServerPack } from "../../services/api";
import { getWallet, methods, onWallet, packs, refresh } from "../../services/game";
import { aheadOf, Sheet, type SheetOpts } from "./base";
import { runTries, tk } from "./flows";
import { payTap, type PayMethod } from "./payChoice";
import { note } from "./parts";
import { PackCard } from "./shopCard";

const SH = sheetsLateLook.shop, B = sheetsLook.layout.border;
type Row = { packs: ServerPack[]; cols: number; h: number; low: number };

/** The packs in the shop's rows, the biggest on top, each row from the smaller to the bigger. A bot with fewer packs fills the
 *  lower rows first. */
function rowsOf(list: ServerPack[]): Row[] {
  const left = [...list].sort((a, b) => a.count - b.count), rows: Row[] = [];
  for (const r of [...SH.rows].reverse()) if (left.length) rows.unshift({ ...r, packs: left.splice(0, r.cols) });
  return rows;
}

/** the ways to pay that are on */
const waysOf = (): { stars: boolean; crypto: boolean } => {
  const ms = methods();
  return { stars: ms.includes("stars"), crypto: ms.includes("cryptobot") || DEMO };
};
const sheetOf = (): SheetOpts => ({ title: tk("shop.title"), tone: "legend", home: true, bundles: ["shop"] });

/** where a pack's card stands: its left edge, its top, its size */
interface Spot { pack: ServerPack; hero: boolean; x: number; y: number; w: number; h: number }
/** Where everything stands on the sheet: on a low screen the note goes, then every row comes down by the same share of what it can. */
function plan(s: Sheet): { note: Container | null; slot: number; h: number; spots: Spot[] } {
  const cw = s.inner, rows = rowsOf(packs()), { stars, crypto } = waysOf(), pays = stars || crypto;
  const full = rows.reduce((a, r) => a + r.h, 0), least = rows.reduce((a, r) => a + r.low, 0);
  const room = (from: number): number => s.maxH - from - SH.gap * (rows.length - 1) - SH.bottom - B;
  let y = s.top, nt: ReturnType<typeof note> | null = note(tk(pays ? "shop.note" : "shop.none"), cw);
  const noted = y + nt.height + SH.note.gap;
  if (room(noted) >= full || !pays) {
    nt.position.set(s.bw / 2, y + nt.height / 2);
    y = noted;
  } else {
    nt.destroy({ children: true });
    nt = null;
  }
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

/** The shop made ahead (core/ahead.ts), a card a step: its letters and baked pictures stay made, a tap only puts them together. */
export function shopAhead(q: Step[]): void {
  q.push(() => {
    const dry = Sheet.dry(sheetOf()), at = plan(dry);
    if (at.note) dry.content.addChild(at.note);
    q.push(...at.spots.map((a) => () => void dry.content.addChild(cardAt(a, () => undefined))), ...aheadOf(dry, () => undefined), () => (made = true));
  });
}
let made = false;
probeHook("shop", () => ({ made }));

/** Answers how the player went to pay; null: the shop was closed without it. `ways`: the owner's list of screens opens it on the choice of
 *  how to pay. */
export async function openShop(ways = false): Promise<PayMethod | null> {
  let went: PayMethod | null = null;
  const pay = waysOf(), s = await Sheet.open(sheetOf()), at = plan(s);
  if (at.note) s.content.addChild(at.note);

  let running = false;
  const buy = async (card: PackCard, count: number, method: PayMethod): Promise<void> => {
    if (running) return;
    running = true;
    if ((await runTries(count, s, method, method === "wallet" ? card.own : card.price)).went) went = method;
    running = false;
  };
  const cards = at.spots.map((a) => {
    const tap = payTap(s, pay, (m) => void buy(card, a.pack.count, m), () => getWallet().play >= card.own);
    const card: PackCard = cardAt(a, tap);
    s.content.addChild(card);
    return { card, count: a.pack.count, tap };
  });
  s.errorSlot(at.slot, cards.map((c) => c.card));

  s.tick((t) => {
    for (const c of cards) c.card.tick(t);
  });
  s.present(at.h, cards.map((c) => c.card));
  // the prices of now: the ones on the page are of its last look at the server
  const stop = onWallet(() => {
    if (s.isClosed) return;
    for (const c of cards) {
      const p = packs().find((n) => n.count === c.count);
      if (p) c.card.reprice(p);
    }
  });
  void s.done.then(stop);
  void refresh().catch(() => undefined);
  if (ways) cards[0]?.tap();
  await s.done;
  return went;
}
