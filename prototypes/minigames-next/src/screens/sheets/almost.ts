// «НЕ ХВАТАЕТ ЗВЁЗД» / «ПОЧТИ ХВАТАЕТ» (old funnel/almost.html + sheets.js almost()): opened when no try is left and the stars do
// not cover a spin. «ПОЧТИ ХВАТАЕТ» only when the stars cover at least `near` of the cheapest buy, else an honest «НЕ ХВАТАЕТ
// ЗВЁЗД» (owner 2026-12-15: «0 ★ — осталось чуть-чуть» read as a lie). What is on it and how it looks: almostLead.ts (three
// looks to choose from, owner 2026-12-18). The pack of five wears «ВЫГОДНО» only when a try in it costs less than one alone.
// Taps keep the old behaviour: a buy the stars do not cover opens the invoice of the smallest top-up that covers it, a pack of
// tries is an invoice, one try the stars cover just closes the sheet (the spin is the player's next tap).
import type { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { DEMO, variant } from "../../services/api";
import { buyTries, getWallet, packs, topupPacks } from "../../services/game";
import { toast } from "../../ui/dom/toast";
import { violetGlass } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";
import { pay, refuse, runTopup, tk } from "./flows";
import { layAlmost, type Ask, type Buy } from "./almostLead";

const K = sheetsLook, A = K.almost;

/** what the sheet is about: the buys, what the player has, how far from the cheapest he is */
function planOf(need: number): { have: number; buys: Buy[]; short: boolean; near: boolean } {
  const wallet = getWallet();
  const have = wallet.stars;
  const one = DEMO ? A.demoTry1 : need > 0 ? need : wallet.price;
  const five = DEMO ? A.demoTry5 : packs().find((p) => p.count === K.bigPack)?.stars ?? K.bigPack * one;
  const buys: Buy[] = [
    { id: "try1", rig: "ticket", name: tk("almost.try1"), price: one, count: 1 },
    { id: "try5", rig: "ticketFan", name: tk("almost.try5"), short: tk("almost.try5.short"), price: five, hot: five / K.bigPack < one, count: K.bigPack },
  ];
  const short = buys.some((b) => have < b.price);
  // "almost" only when it is: the stars cover `near` of the cheapest buy at least
  const cheapest = Math.min(...buys.map((b) => b.price));
  return { have, buys, short, near: have >= cheapest * A.near };
}
type Plan = ReturnType<typeof planOf>;
const titleOf = (p: Plan): string => (!p.short ? tk("almost.enough") : p.near ? tk("almost.title") : tk("almost.noStars"));

/** The pieces of the sheet, made one by one while the field stands (the sapper's scene runs one per quiet frame): the sheet as it
 *  is now is drawn on a stand-in that is never shown, with all its labels, glasses and panels. The sheet then finds them made. */
export function almostAhead(need: number): (() => void)[] {
  const p = planOf(need);
  let dry: Sheet | null = null;
  return [() => void violetGlass(), () => (dry = Sheet.dry({ title: titleOf(p), tone: "legend" })), () => dry && build(dry, p), () => dry?.drop()];
}

/** The sheet's lines on `s`; the panel's height and the lines that rise in. */
function build(s: Sheet, plan: Plan): { h: number; rows: Container[] } {
  const rows: Container[] = [];
  const ticks: ((t: number) => void)[] = [];
  const act = async (b: Buy): Promise<void> => {
    s.busy(true);
    try {
      if (plan.have >= b.price) {
        if (b.count === 1) return s.close();
        const was = getWallet().tries;
        const r = await buyTries(b.count, "stars");
        if (!r.url) {
          toast(tk("shop.paid"));
          s.close();
        } else if (await pay(r.url, () => getWallet().tries !== was, tk("shop.paid"))) s.close();
      } else {
        const sorted = [...topupPacks()].sort((x, y) => x - y);
        const miss = b.price - plan.have;
        await runTopup(sorted.find((p) => p >= miss) ?? sorted[sorted.length - 1] ?? miss, s);
      }
    } catch (e) {
      refuse(e, s);
    } finally {
      s.busy(false);
    }
  };
  const ask: Ask = { ...plan, act: (b) => void act(b) };
  const y = layAlmost(s, ask, variant("almostLay", A.look, 3) || A.look, rows, ticks);
  s.errorSlot(y - K.layout.border);
  s.tick((t) => {
    for (const f of ticks) f(t);
  });
  return { h: y, rows };
}

export async function openAlmost(need: number): Promise<void> {
  const plan = planOf(need), s = await Sheet.open({ title: titleOf(plan), tone: "legend" });
  const { h, rows } = build(s, plan);
  s.present(h, rows);
  return s.done;
}
