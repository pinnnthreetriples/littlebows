// «ПОЧТИ ХВАТАЕТ» (old funnel/almost.html + sheets.js almost()): opened when no try is left and the stars do not cover a
// spin. «у тебя ★ N — осталось чуть-чуть» and «ДОПЛАТИТЬ» only when the stars cover at least `near` of the cheapest
// offer; with fewer (0 too) an honest «НЕ ХВАТАЕТ ЗВЁЗД», one line «Нужно M ★ — у тебя N ★» and the free try's live clock
// (owner 2026-12-15: «0 ★ — осталось чуть-чуть» read as a lie; 2026-12-18: no lone «Нужно», the timer ticks; almostLead.ts). Then one row per offer (a video, the pack of five, one
// try), all of one layout: its picture, its name and price, a bar of how much of the price the player has, and one plate
// of what is left to pay. The pack wears «ВЫГОДНО» only when a try in it costs less than a single one. A row the player
// can pay for shows a check.
// Taps keep the old behaviour: a short row opens the invoice of the smallest top-up that covers it, a pack of tries is an
// invoice, one try the stars cover just closes the sheet (the spin is the player's next tap).
import { Container, Rectangle, Sprite } from "pixi.js";
import type { Rig } from "../../design/catalog";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { DEMO, variant } from "../../services/api";
import { buyTries, getWallet, packs, topupPacks } from "../../services/game";
import { num } from "../../services/i18n";
import { toast } from "../../ui/dom/toast";
import { Frame, panel } from "../../ui/pixi/frames";
import { uiLook } from "../../design/parts/ui";
import { pressable } from "../../ui/pixi/kit";
import { Price } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { violetGlass } from "../../ui/pixi/lampButton";
import { palette } from "../../design/tokens";
import { Sheet } from "./base";
import { pay, refuse, runTopup, tk } from "./flows";
import { lead } from "./almostLead";
import { Bar, RigIcon, smallButton, smallButtons, tickSmall, type SmallButton } from "./parts";

const K = sheetsLook, A = K.almost, R = A.row, B = K.layout.border;
interface Offer { id: "video" | "try5" | "try1"; rig: Rig; name: string; short?: string; price: number; hot?: boolean; count?: number }

/** what the sheet is about: the offers, what the player has, how far from the cheapest he is */
function planOf(need: number): { have: number; offers: Offer[]; enough: (o: Offer) => boolean; short: boolean; cheapest: number; near: boolean } {
  const wallet = getWallet();
  const have = wallet.stars;
  const one = DEMO ? A.demoTry1 : need > 0 ? need : wallet.price;
  const five = DEMO ? A.demoTry5 : packs().find((p) => p.count === K.bigPack)?.stars ?? K.bigPack * one;
  // the server states no star price of a video: that offer is only in the demo
  const offers: Offer[] = [
    ...(DEMO ? [{ id: "video", rig: "clapper", name: tk("sheets.video"), price: A.demoVideo } as Offer] : []),
    { id: "try5", rig: "ticketFan", name: tk("almost.try5"), short: tk("almost.try5.short"), price: five, hot: five / K.bigPack < one, count: K.bigPack },
    { id: "try1", rig: "ticket", name: tk("almost.try1"), price: one, count: 1 },
  ];
  const enough = (o: Offer): boolean => have >= o.price;
  const short = offers.some((o) => !enough(o));
  // "almost" only when it is: the stars cover `near` of the cheapest offer at least
  const cheapest = Math.min(...offers.map((o) => o.price));
  return { have, offers, enough, short, cheapest, near: have >= cheapest * A.near };
}
type Plan = ReturnType<typeof planOf>;
const titleOf = (p: Plan): string => (!p.short ? tk("almost.enough") : p.near ? tk("almost.title") : tk("almost.noStars"));

/** What is left to pay: one plate per row, all one width, each one's glass drawn once. */
function platesOf(p: Plan): SmallButton[] {
  const P = A.row.pay;
  return smallButtons(p.offers.map((o) => {
    const hot = !!o.hot;
    return p.enough(o)
      ? (["", { tight: true, kind: hot ? "jelly" : "cap", h: P.h, minW: P.okW, icon: { art: "ui_check", w: P.check } }] as const)
      : ([num(o.price - p.have), { tight: true, kind: hot ? "jelly" : "cap", role: "numS", h: P.h, minW: P.minW, after: { art: "rb_star", w: P.star } }] as const);
  }));
}

/** The pieces of the sheet, made one by one while the field stands (the sapper's scene runs one per quiet frame): the sheet as it
 *  is now is drawn on a stand-in that is never shown, with all its labels, glasses and panels. The sheet then finds them made. */
export function almostAhead(need: number): (() => void)[] {
  const p = planOf(need);
  let dry: Sheet | null = null;
  return [() => void violetGlass(), () => (dry = Sheet.dry({ title: titleOf(p), tone: "legend" })), () => dry && build(dry, p), () => dry?.drop()];
}

/** The sheet's lines on `s`; the panel's height and the lines that rise in. */
function build(s: Sheet, plan: Plan): { h: number; rows: Container[] } {
  const { have, offers, enough, short, cheapest, near } = plan;
  const cw = s.inner;
  const rows: Container[] = [];
  const ticks: ((t: number) => void)[] = [];
  const smalls: SmallButton[] = [];
  let y = s.top;

  y = lead(s, { have, cheapest, short, near }, variant("almostLay", 1, 2) || 1, y, rows, ticks);

  const pics = cw >= R.ic.minW;
  const act = async (o: Offer): Promise<void> => {
    if (o.id === "video") return;
    s.busy(true);
    try {
      if (enough(o)) {
        if (o.count === 1) return s.close();
        const was = getWallet().tries;
        const r = await buyTries(o.count ?? 1, "stars");
        if (!r.url) {
          toast(tk("shop.paid"));
          s.close();
        } else if (await pay(r.url, () => getWallet().tries !== was, tk("shop.paid"))) s.close();
      } else {
        const sorted = [...topupPacks()].sort((a, b) => a - b);
        const miss = o.price - have;
        await runTopup(sorted.find((p) => p >= miss) ?? sorted[sorted.length - 1] ?? miss, s);
      }
    } catch (e) {
      refuse(e, s);
    } finally {
      s.busy(false);
    }
  };

  const P = R.pay;
  const plates = platesOf(plan), payW = plates[0].w;
  const right = cw - R.border - P.inset;
  offers.forEach((o, i) => {
    const hot = !!o.hot;
    const h = R.content + R.pad;
    const row = new Container({ label: `offer-${o.id}` });
    row.addChild(panel(cw, h, R.border));
    if (hot) {
      const halo = new Sprite(glow());
      halo.anchor.set(0.5);
      halo.blendMode = "add";
      halo.tint = palette.gold4;
      halo.width = cw + R.glow.inset * 2;
      halo.height = h + R.glow.inset * 2;
      halo.position.set(cw / 2, h / 2);
      row.addChildAt(halo, 0);
      const jel = new Frame("bt_glass", cw - R.jelly * 2, h - R.jelly * 2, R.jellyBorder);
      jel.position.set(R.jelly, R.jelly);
      row.addChild(jel);
      ticks.push((t) => {
        const w = 0.5 + 0.5 * Math.cos((t / R.glow.period) * Math.PI * 2);
        halo.alpha = R.glow.alpha * (R.glow.low + (1 - R.glow.low) * w);
      });
    }
    const mid = R.border + R.content / 2;
    // the picture (a narrow sheet leaves it out: the name gets its room)
    if (pics) {
      const ic = new RigIcon(o.rig, R.ic.size);
      ic.position.set(R.border + R.ic.left + R.ic.size / 2, mid);
      row.addChild(ic);
      ticks.push((t) => ic.tick(t));
    }
    const btn = plates[i];
    smalls.push(btn);
    btn.position.set(right - payW, mid - btn.h / 2);
    row.addChild(btn);
    // the name, the price, the bar
    const picW = pics ? R.ic.flow + R.gap : 0;
    const left = R.border + picW;
    const midW = right - payW - R.gap - left;
    const top = mid - R.midH / 2;
    const pr = new Price(num(o.price));
    pr.position.set(left + midW - pr.textWidth / 2, top + R.r1 / 2);
    const name = new Sticker({ text: o.name, role: "row", short: o.short, fit: midW - R.name.x - pr.textWidth - R.name.gap, anchor: 0 });
    name.position.set(left + R.name.x, top + R.r1 / 2);
    const bar = new Bar(midW);
    bar.position.set(left, top + R.r1 + R.gapV);
    bar.grow(Math.min(1, have / o.price));
    ticks.push((t) => bar.tick(t));
    row.addChild(name, pr, bar);
    if (hot) {
      const tag = smallButton(tk("almost.best"), { tight: true, kind: "jelly", h: uiLook.tag.h, sheen: false });
      tag.pivot.set(0, 0);
      tag.position.set(R.border + R.tag.x, R.tag.y);
      row.addChild(tag);
      ticks.push((t) => {
        tag.rotation = -(R.tag.turn + R.tag.tilt * Math.sin((t / R.tag.period) * Math.PI * 2)) * D2R;
      });
    }
    // placed, then pressable (it keeps the scale it has)
    row.pivot.set(cw / 2, h / 2);
    row.position.set(B + cw / 2, y + h / 2);
    row.hitArea = new Rectangle(0, 0, cw, h);
    pressable(row, () => void act(o), { scale: R.press });
    s.content.addChild(row);
    rows.push(row);
    y += h;
    if (i < offers.length - 1) y += A.rows.gap;
  });

  s.errorSlot(y);
  s.tick((t) => {
    for (const f of ticks) f(t);
    for (const b of smalls) tickSmall(b, t * 1000);
  });
  return { h: y + B, rows };
}

export async function openAlmost(need: number): Promise<void> {
  const plan = planOf(need), s = await Sheet.open({ title: titleOf(plan), tone: "legend" });
  const { h, rows } = build(s, plan);
  s.present(h, rows);
  return s.done;
}
