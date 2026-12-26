// «ПОПОЛНИТЬ» (old shell/profile.js sheet({title:"ПОПОЛНИТЬ", tn:"epic"}) + profile/wallet.js + wallet.css): the note, the
// amounts as glass pills with a star (violet at rest, the chosen one green with a tick, as the discount's quantity
// chips are; owner 2026-12-16: gold words on gold glass could not be read, the pills «моргают и лагают») and the green
// «ОПЛАТИТЬ» lamp button with the amount on a tag. Under the packs, «СВОЯ СУММА» (owner 2026-12-19): any number of stars
// in the bot's bounds, typed with the phone's keyboard (topupOwn.ts). The pay flow is the first sheets' one: POST /api/wallet/topup, a Telegram invoice.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { palette } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { DEMO } from "../../services/api";
import { getWallet, methods, topupMax, topupMin, topupPacks } from "../../services/game";
import { num } from "../../services/i18n";
import { screenHit } from "../../ui/pixi/hit";
import { label } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { ease, touch } from "../../design/tokens";
import { Sheet } from "./base";
import { runTopup, tk } from "./flows";
import { payTap, type PayMethod } from "./payChoice";
import { check, note, smallButton, type SmallButton } from "./parts";
import { ownField, type Cell } from "./topupOwn";

const K = sheetsLook, U = sheetsLateLook.topup, B = K.layout.border;

/** `need`: what the player was buying when the stars ran short: the sheet stands on the smallest amount that covers the missing
 *  ones (its words stay the same: owner 2026-12-22, no «Не хватает 177 ★» here). Answers how the player went to pay; null: the
 *  sheet was closed without it. `typing`: the owner's list of screens opens it on one's own amount. `from`: see runTries (flows.ts). */
export async function openTopup(need = 0, typing = false, from?: string): Promise<"stars" | "cryptobot" | null> {
  let went: PayMethod | null = null;
  const list = topupPacks(), miss = need && Math.max(1, need - getWallet().stars);
  const s = await Sheet.open({ title: tk("topup.title"), tone: "epic" });
  const cx = s.bw / 2, cw = s.inner;
  const cover = list.reduce((b, n, i) => (n >= miss && (b < 0 || n < list[b]) ? i : b), -1);
  let pick = !miss ? Math.min(1, list.length - 1) : cover < 0 ? list.length - 1 : cover;
  const rSub = new Container({ label: "sub" }), rPacks = new Container({ label: "packs" });
  s.content.addChild(rSub, rPacks);

  const P = U.packs, O = U.own, prow = Math.ceil(list.length / P.cols);
  // «ОПЛАТИТЬ»: one button (no price tag under it, owner 2026-12-16: the chosen amount is the marked button above); with both
  // ways on (the bot's methods) it opens the pay window (payChoice.ts), with one it goes to it
  const ms = methods();
  const wantStars = ms.includes("stars"), wantCrypto = ms.includes("cryptobot") || DEMO;
  const buy = payTap(s, { stars: wantStars, crypto: wantCrypto }, (m) => void runTopup(amount(), s, m, from).then((ok) => ok && (went = m)));
  const onBuy = (): void => {
    if (!field.corrected()) return buy();
    // this very tap changed the amount: it is shown, the next tap pays it
    haptic("error");
    sfx("deny");
    gsap.fromTo(cells[pick].node.scale, { x: U.on.pop, y: U.on.pop }, { ...K.rest, duration: U.on.duration, ease: ease.pop, overwrite: true });
  };
  const cta = wantStars || wantCrypto ? new LampButton(tk("topup.pay"), s.ctaW(U.cta.w), { onTap: onBuy }) : null;
  // over the amounts: the note and the honest line (bought stars are to play with, what is won can be taken out)
  const nt = note(tk("topup.note"), cw), fair = note(tk("topup.play"), cw);
  // the whole sheet's height; on a screen lower than that the first note goes and the lines stand closer
  const full = B + K.layout.padTop + U.note.top + nt.height + U.note.between + fair.height + Math.max(s.gap, U.note.gap)
    + prow * (P.h + P.gapY) + P.h + O.hintGap + O.hintH + P.padBottom + s.gap + (cta ? U.cta.top + cta.h + U.cta.bottom : 0) + B;
  const low = full > s.maxH, gapY = low ? U.low.gapY : P.gapY;
  let y = low ? s.top + U.low.top : B + K.layout.padTop + U.note.top;
  if (low) nt.destroy({ children: true });
  else {
    nt.position.set(cx, y + nt.height / 2);
    rSub.addChild(nt);
    y += nt.height + U.note.between;
  }
  fair.position.set(cx, y + fair.height / 2);
  rSub.addChild(fair);
  y += fair.height + (low ? U.low.gap : Math.max(s.gap, U.note.gap));

  // the packs: two columns of small jelly buttons, and one's own amount across the row under them
  const colW = (cw - P.padX * 2 - P.gapX * (P.cols - 1)) / P.cols, rowW = cw - P.padX * 2;
  const cells: Cell[] = [];
  const cell = (name: string, w: number, rest: SmallButton, on: Container, x: number, top: number, tap: () => void): Cell => {
    const node = new Container({ label: name });
    const halo = new Sprite(glow());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = palette[U.on.glow];
    halo.width = w * U.on.glowK;
    halo.height = P.h * U.on.glowK;
    halo.position.set(w / 2, P.h / 2);
    halo.alpha = 0;
    on.alpha = 0;
    const tick = check(U.tick.size);
    tick.position.set(w - U.tick.right, U.tick.y);
    tick.scale.set(0);
    node.addChild(halo, rest, on, tick);
    node.pivot.set(w / 2, P.h / 2);
    node.position.set(x + w / 2, top + P.h / 2);
    // 48 high on the screen; the rows are `gapY` apart, so each may take half of it
    screenHit(node, { x: 0, y: 0, w, h: P.h }, { y: gapY / 2 });
    node.eventMode = "static";
    node.cursor = "pointer";
    node.on("pointerdown", () => {
      haptic("press");
      sfx("tap", 0, 1, touch.tone.pick);
    });
    node.on("pointertap", tap); // (one's own amount opens the keyboard: a phone allows it only at the lift)
    rPacks.addChild(node);
    const c = { node, rest, on, tick, halo };
    cells.push(c);
    return c;
  };
  list.forEach((n, i) => {
    // two pills in one place, the green one shown over the violet when picked. No sheen on them: four bands crossing at
    // their own moments read as blinking, and each needs a mask
    const pillOf = (kind: "cap" | "jelly"): SmallButton => smallButton(num(n), { kind, role: "num", w: colW, h: P.h, after: { art: "rb_star", w: P.star }, sheen: false });
    cell(`pack-${n}`, colW, pillOf("cap"), pillOf("jelly"), B + P.padX + (i % P.cols) * (colW + P.gapX), y + Math.floor(i / P.cols) * (P.h + gapY), () => {
      field.stop();
      choose(i, true);
    });
  });
  y += prow * (P.h + gapY);
  const OWN = list.length;
  const ownPill = (v: number): SmallButton => smallButton(v ? num(v) : "", { kind: "jelly", role: "num", w: rowW, h: P.h, after: { art: "rb_star", w: P.star }, sheen: false });
  const ownRest = smallButton(tk("topup.own"), { kind: "cap", role: "btnS", w: rowW, h: P.h, after: { art: "rb_star", w: O.star }, sheen: false });
  // the green pill sits in a holder: a new number puts a new pill in it while the holder's fade goes on (a pill swapped
  // mid-fade stayed half seen, with «СВОЯ СУММА» under the number)
  const ownOn = new Container({ label: "ownOn" }), first = ownPill(0);
  ownOn.addChild(first);
  const own = cell("pack-own", rowW, ownRest, ownOn, B + P.padX, y, () => field.start());
  const hint = label(tk("topup.bounds", { min: num(topupMin()), max: num(topupMax()) }), "line", { align: "center" });
  const hintBottom = y + P.h + O.hintGap + O.hintH;
  hint.position.set(cx, hintBottom - O.hintH / 2);
  hint.alpha = 0;
  rPacks.addChild(hint);
  y = hintBottom + P.padBottom + s.gap;
  const field = ownField(s, own, first, rowW, hintBottom, {
    picked: () => pick === OWN,
    pick: () => choose(OWN, true),
    show: (v) => {
      const next = ownPill(v);
      for (const old of ownOn.removeChildren()) old.destroy({ children: true });
      ownOn.addChild(next);
      return next;
    },
    // left empty: the pack picked before comes back
    empty: () => choose(before, true),
  });
  let before = pick;

  function choose(i: number, animate: boolean): void {
    if (i !== OWN) before = i;
    pick = i;
    if (animate) s.showError(null); // old choose(): a new pick takes the last refusal away
    gsap.to(hint, { alpha: i === OWN ? 1 : 0, duration: animate ? U.on.duration : 0 });
    cells.forEach((c, j) => {
      const on = j === i, d = animate ? U.on.duration : 0;
      // the violet pill leaves once the green one covers it: left under it, its amount showed as a second number
      gsap.killTweensOf(c.on);
      c.rest.visible = true;
      gsap.to(c.on, { alpha: on ? 1 : 0, duration: d, ease: ease.out, onComplete: () => void (c.rest.visible = !on) });
      // the picked one pops and comes back to its own size: standing bigger, it was drawn between pixels (soft)
      gsap.killTweensOf(c.node.scale);
      c.node.scale.set(K.rest.x, K.rest.y);
      if (on && animate) gsap.fromTo(c.node.scale, { x: U.on.pop, y: U.on.pop }, { ...K.rest, duration: d, ease: ease.pop });
      gsap.to(c.halo, { alpha: on ? U.on.glowAlpha : 0, duration: d });
      gsap.to(c.tick.scale, { ...(on ? K.rest : { x: 0, y: 0 }), duration: animate ? U.tick.duration : 0, ease: ease.pop });
    });
  }
  const amount = (): number => (pick === OWN ? field.value() : list[pick]);

  const slot = y;
  choose(pick, false);
  if (cta) {
    const top = y + U.cta.top;
    cta.position.set(cx, top + cta.h / 2);
    s.content.addChild(cta);
    y = top + cta.h + U.cta.bottom;
  } else {
    const none = note(tk("shop.none"), cw);
    none.position.set(cx, y + none.height / 2);
    s.content.addChild(none);
    y += none.height;
  }
  s.errorSlot(slot, cta ? [cta] : []);
  s.tick((t) => {
    cta?.update(t);
    field.tick(t);
  });
  s.present(y + B, [rSub, rPacks]);
  if (typing) field.start();
  await s.done;
  return went;
}
