// «ПОЧТИ ХВАТАЕТ» (old funnel/almost.html + sheets.js almost()): opened when no try is left and the stars do not cover a
// spin. «у тебя ★ N — осталось чуть-чуть» and «ДОПЛАТИТЬ» only when the stars cover at least `near` of the cheapest
// offer; with fewer (0 too) an honest «НУЖНЫ ЗВЁЗДЫ», «у тебя ★ N — не хватает M ★», when the free try comes and «НУЖНО»
// (owner 2026-12-15: «0 ★ — осталось чуть-чуть» read as a lie). Then one row per offer (a video, the pack of five, one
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
import { DEMO } from "../../services/api";
import { buyTries, freeLeft, getWallet, packs, topupPacks } from "../../services/game";
import { num, time as hms } from "../../services/i18n";
import { layout } from "../../core/viewport";
import { toast } from "../../ui/dom/toast";
import { Frame, panel } from "../../ui/pixi/frames";
import { pic, pressable } from "../../ui/pixi/kit";
import { palette } from "../../design/tokens";
import { Sheet } from "./base";
import { pay, refuse, runTopup, tk } from "./flows";
import { Bar, cap2, note, RigIcon, smallButton, text, tickSmall, type SmallButton } from "./parts";

const K = sheetsLook, A = K.almost, R = A.row, B = K.layout.border;
interface Offer { id: "video" | "try5" | "try1"; rig: Rig; name: string; short?: string; price: number; hot?: boolean; count?: number }

export async function openAlmost(need: number): Promise<void> {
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
  const near = have >= cheapest * A.near;
  const s = await Sheet.open({ title: !short ? tk("almost.enough") : near ? tk("almost.title") : tk("almost.noStars"), tone: "legend" });
  const cw = s.inner;
  const rows: Container[] = [];
  const ticks: ((t: number) => void)[] = [];
  const smalls: SmallButton[] = [];
  let y = s.top;

  // the line "you have (star) N, just a little left" (or how many are missing)
  const H = A.have;
  const have1 = new Container({ label: "have" });
  const parts: Container[] = [cap2(tk("sheets.youHave"), "left")];
  const star = pic("rb_star", H.star);
  const n = text(num(have), "gold", H.num);
  parts.push(star, n);
  if (short && have < cheapest) parts.push(cap2(near ? tk("sheets.almostLeft") : tk("sheets.shortBy", { n: num(cheapest - have) }), "left"));
  const widthOf = (p: Container): number => (p === n ? n.textWidth : p === star ? H.star : (p as unknown as { textWidth: number }).textWidth);
  const wide = () => parts.reduce((a, p) => a + widthOf(p), 0) + H.gap * (parts.length - 1);
  // too long for a narrow sheet: the words after the number go (the ribbon and the plates say the same)
  if (parts.length > 3 && wide() > cw) parts.pop()!.destroy({ children: true });
  const widths = parts.map(widthOf), total = wide();
  let x = (cw - total) / 2;
  parts.forEach((p, i) => {
    p.position.set(x + (p === star || p === n ? widths[i] / 2 : 0), 0);
    have1.addChild(p);
    x += widths[i] + H.gap;
  });
  have1.position.set(B, y + H.h / 2);
  s.content.addChild(have1);
  rows.push(have1);
  y += H.h + s.gap;
  // far from enough: when the free try comes (its time when the server said it)
  if (!near) {
    const left = freeLeft();
    const free = note(left === null ? tk("almost.freeTomorrow") : tk("almost.freeIn", { time: hms(left) }), cw);
    free.position.set(s.bw / 2, y + free.height / 2);
    s.content.addChild(free);
    rows.push(free);
    y += free.height + s.gap;
  }

  const fitBase = Math.min(layout().width, K.layout.maxW);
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

  // what is left to pay: one plate per row, all one width
  const P = R.pay;
  const plate = (o: Offer, w?: number): SmallButton => {
    const hot = !!o.hot, size = w ? { w } : { minW: P.minW };
    return enough(o)
      ? smallButton("", { tight: true, kind: hot ? "jelly" : "cap", size: P.ok, h: P.h, ...(w ? { w } : { minW: P.okW }), icon: { art: "ui_check", w: P.check } })
      : smallButton(num(o.price - have), { tight: true, kind: hot ? "jelly" : "cap", size: P.num, style: hot ? "btnGreen" : "gold", h: P.h, ...size, after: { art: "fx_star", w: P.star } });
  };
  const firsts = offers.map((o) => plate(o));
  const payW = Math.max(...firsts.map((b) => b.w));
  const plates = firsts.map((b, i) => {
    if (b.w === payW) return b;
    b.destroy({ children: true });
    return plate(offers[i], payW);
  });
  const right = cw - R.border - P.inset;
  if (short) {
    const head = cap2(near ? tk("sheets.payShort") : tk("almost.need"));
    head.position.set(B + right - payW / 2, y + A.head.h / 2);
    s.content.addChild(head);
    rows.push(head);
    y += A.head.h + A.head.gap;
  }

  offers.forEach((o, i) => {
    const hot = !!o.hot, fine = enough(o);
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
    const pr = text(num(o.price), "price", R.price.size);
    const ps = pic("fx_star", R.price.star);
    ps.position.set(left + midW - R.price.star / 2, top + R.r1 / 2);
    pr.position.set(left + midW - R.price.star - R.price.gap - pr.textWidth / 2, top + R.r1 / 2);
    const room = midW - R.price.star - R.price.gap * 2 - pr.textWidth - R.name.pad;
    const name = text(o.name, hot ? "gold" : "name", R.name.size, { short: o.short, fit: Math.min(fitBase - (fine ? R.name.fitOk : R.name.fitMin) + R.ic.flow + R.gap - picW, room), anchor: 0 });
    name.position.set(left, top + R.r1 / 2);
    const bar = new Bar(midW);
    bar.position.set(left, top + R.r1 + R.gapV);
    bar.grow(Math.min(1, have / o.price));
    row.addChild(name, pr, ps, bar);
    if (hot) {
      const tag = smallButton(tk("almost.best"), { tight: true, kind: "gold", size: R.tag.size, style: "btnGreen", h: R.tag.h, sheen: false });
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
  s.present(y + B, rows);
  return s.done;
}
