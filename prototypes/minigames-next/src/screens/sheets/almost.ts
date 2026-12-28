// «НЕТ ПОПЫТОК» / «ПОЧТИ ХВАТАЕТ» (old funnel/almost.html + sheets.js almost()): opened when no try is left and the stars to play with
// (old ones: the won and the given ones pay for tries, not for a spin) do not cover a spin. «ПОЧТИ ХВАТАЕТ» only when they cover at least `near` of
// the cheapest buy, else an honest «НЕТ ПОПЫТОК» (owner 2026-12-15: «0 ★ — осталось чуть-чуть» read as a lie). What is on it and how it looks: almostLead.ts (owner
// 2026-12-18). The pack of five wears «ВЫГОДНО» only when a try in it costs less than one alone.
// A tap asks how to pay (payChoice.ts) and buys what the card says for the price it says (owner 2026-12-24: «5 попыток» for 125 opened an invoice of 250 and gave stars);
// one try the stars cover just closes the sheet (the spin is the player's next tap).
import type { Container } from "pixi.js";
import { warm } from "../../core/assets";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { DEMO } from "../../services/api";
import { freeLeft, getWallet, packs } from "../../services/game";
import { warmLetters } from "../../ui/pixi/kit";
import { violetGlassSteps } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";
import { runTries, tk } from "./flows";
import { layAlmostIn, type Ask, type Buy } from "./almostLead";
import { RigIcon } from "./parts";
import { ownFor, payTap, waysOf, type PayMethod } from "./payChoice";
import type { Own } from "./paySure";
import { ownPrice } from "./shopCard";

const K = sheetsLook, A = sheetsLateLook.almost;

/** what the sheet is about: the buys, what the player has, how far from the cheapest he is */
function planOf(need: number): { need: number; have: number; buys: Buy[]; short: boolean; near: boolean } {
  const wallet = getWallet();
  const have = wallet.play; // the won and the given ones pay for tries, not for a spin
  // the packs' own prices: the player's discount is in them, as in the invoice
  const pack = (n: number): number => packs().find((p) => p.count === n)?.stars ?? n * (need > 0 ? need : wallet.price);
  const one = DEMO ? A.demoTry1 : pack(1), five = DEMO ? A.demoTry5 : pack(K.bigPack);
  const buys: Buy[] = [
    { id: "try1", rig: "ticket", name: tk("almost.try1"), price: one, count: 1 },
    { id: "try5", rig: "ticketFan", name: tk("almost.try5"), short: tk("almost.try5.short"), price: five, hot: five / K.bigPack < one, count: K.bigPack },
  ];
  const short = buys.some((b) => have < b.price);
  // "almost" only when it is: the stars cover `near` of the cheapest buy at least
  const cheapest = Math.min(...buys.map((b) => b.price));
  return { need, have, buys, short, near: have >= cheapest * A.near };
}
type Plan = ReturnType<typeof planOf>;
const titleOf = (p: Plan): string => (!p.short ? tk("almost.enough") : p.near ? tk("almost.title") : tk("almost.noTries"));

/** The letters of the free try's lines: the first label of a kind makes the page of its letters (30 ms), too much for a frame of the
 *  field: the scene makes it where nothing moves yet, as it is built. */
export function almostLetters(need: number): void {
  const p = planOf(need);
  if (p.short && !p.near) warmLetters(freeLeft() === null ? "text" : "line");
}

/** The pieces of the sheet, put at the end of the queue `q`, to be made one by one while the field stands (the sapper's scene runs one
 *  per quiet frame, each a few milliseconds; a step may put its next in front of the rest): the sheet as it is now is drawn on a stand-in that is never shown, with all its labels, glasses and panels. The
 *  sheet then finds them made. */
export function almostAhead(need: number, q: (() => void)[]): void {
  const p = planOf(need);
  let dry: Sheet | null = null;
  q.push(...violetGlassSteps(), () => (dry = Sheet.dry({ title: titleOf(p), tone: "legend" })));
  q.push(() => dry?.warmFrame());

  // the lines of the sheet one by one: each step lays one and puts the next in front of the rest
  q.push(() => {
    if (!dry) return;
    const lay = build(dry, p);
    const next = (): void => {
      if (!lay.next().done) q.unshift(next);
      // all lines are laid: now the letters of their words
      else q.unshift(...(dry?.glyphSteps() ?? []), ...(dry?.uploadSteps() ?? []), ...(dry?.frameSources() ?? []).map((s) => () => warm([s])));
    };
    next();
  });
  q.push(() => dry?.drop());
}

/** The sheet's lines on `s`, a line at a time (`present` takes the panel's height and the lines that rise in when it is over). */
function* build(s: Sheet, plan: Plan): Generator<void, { h: number; rows: Container[] }> {
  const rows: Container[] = [];
  const ticks: ((t: number) => void)[] = [];
  const buy = async (b: Buy, method: PayMethod, price: number): Promise<void> => {
    const { no } = await runTries(b.count, s, method, price);
    // refused, and the prices are others now: the window comes again with them, the refusal's words in it
    if (no && !s.isClosed && planOf(plan.need).buys.some((n, i) => n.price !== plan.buys[i].price)) void openAlmost(plan.need, no);
  };
  const own = (b: Buy): Own | null => {
    const pack = packs().find((p) => p.count === b.count);
    return pack ? ownFor(ownPrice(pack)) : null;
  };
  const act = (b: Buy): void => {
    if (b.count === 1 && getWallet().play >= getWallet().price) return s.close();
    payTap(s, waysOf, (m, price) => void buy(b, m, price), () => ({ stars: b.price, own: own(b), count: b.count, art: (_w, h) => new RigIcon(b.rig, h) }))();
  };
  const ask: Ask = { ...plan, act };
  const y = yield* layAlmostIn(s, ask, rows, ticks);
  s.tick((t) => {
    for (const f of ticks) f(t);
  });
  return { h: y, rows };
}

export async function openAlmost(need: number, said: string | null = null): Promise<void> {
  const plan = planOf(need), s = await Sheet.open({ title: titleOf(plan), tone: "legend" });
  const lay = build(s, plan);
  let r = lay.next();
  while (!r.done) r = lay.next();
  const { h, rows } = r.value;
  s.showError(said);
  s.present(h, rows);
  return s.done;
}
