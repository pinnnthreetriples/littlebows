// «ВЛОЖИТЬ ЗВЁЗДЫ» and «ВЫВЕСТИ ИЗ ВКЛАДА» (staking, owner 2026-12-19: one flexible stake): a line of how it works, the
// amount big in its field (a tap types the player's own amount), the amounts to pick as the top-up's pills (the last one:
// all of it), the income a day it makes, the stars that stay for the games (putting in), and the green button. With less
// on the balance than the smallest stake the button tops the balance up instead.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { ease } from "../../design/tokens";
import { getWallet } from "../../services/game";
import { num, t as tr } from "../../services/i18n";
import { label, pressable } from "../../ui/pixi/kit";
import { plate } from "../../ui/pixi/frames";
import { askAmount } from "../../ui/dom/amountField";
import { MIN, PER100, perDayOf, stake, totals, unstake } from "../../services/staking";
import { screenHit } from "../../ui/pixi/hit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note, smallButton, type SmallButton } from "./parts";
import { openTopup } from "./topup";

const K = sheetsLook, S = stakingLook.layout.sheet, B = K.layout.border;
const TENTHS = 10; // not-look: the income a day told in tenths of a star

/** «in»: stars from the balance into the stake; «out»: back from the stake to the balance */
export type StakeWay = "in" | "out";

export async function openStake(way: StakeWay): Promise<void> {
  const put = way === "in", bal = getWallet().stars, staked = totals().staked;
  const from = put ? bal : staked, min = put ? MIN : 1, enough = from >= min;
  const s = await Sheet.open({ title: tr(put ? "stake.inTitle" : "stake.outTitle"), tone: "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = B + K.layout.padTop + S.note.top;
  const nt = note(put ? tr("stake.aboutFlex", { n: num(PER100) }) : tr("stake.outNote"), cw);
  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  rows.push(nt);
  y += nt.height + S.note.gap;

  // the amounts: the steps under what there is from the smallest, and all of it last
  const steps = S.steps.filter((v) => v >= min && v < from).slice(-(S.chipsN - 1));
  const amounts = enough ? [...steps, from] : [];
  let pick = amounts.length ? Math.max(0, amounts.length - 2) : -1;

  // the chosen amount, big, in its field: a tap types an amount of the player's own with the phone's keys
  let amount = amounts[pick] ?? min;
  const field = new Container({ label: "amount" }), F = S.field;
  const box = plate(F.w, S.amount.h, { r: F.r, fill: F.fill, alpha: F.alpha, rim: F.rim, rimAlpha: F.rimAlpha, rimW: F.rimW });
  box.position.set(-F.w / 2, -S.amount.h / 2);
  const big = new Price(num(amount), "big");
  field.addChild(box, big);
  field.position.set(cx, y + S.amount.h / 2);
  s.content.addChild(field);
  rows.push(field);
  y += S.amount.h;
  if (enough) {
    const hint = label(tr("stake.own"), "line", { align: "center" });
    hint.position.set(cx, y + F.hint / 2);
    s.content.addChild(hint);
    rows.push(hint);
    y += F.hint;
    pressable(field, () => {
      const b = box.getBounds();
      void askAmount(b, amount).then((v) => {
        if (v === null) return;
        if (v < min || v > from) return s.showError(tr("stake.ownRange", { min: num(min), max: num(from) }));
        s.showError(null);
        own(v);
      });
    });
  }

  const chips = new Container({ label: "chips" });
  const cells: { rest: SmallButton; on: SmallButton; node: Container }[] = [];
  if (amounts.length) {
    y += S.chips.top;
    const n = amounts.length, w = (cw - 2 * S.chips.padX - (n - 1) * S.chips.gap) / n;
    amounts.forEach((v, i) => {
      const text = i === n - 1 ? tr("stake.all") : num(v);
      const node = new Container({ label: `amount-${v}` });
      const rest = smallButton(text, { kind: "cap", role: "numS", w, h: S.chips.h, sheen: false });
      const on = smallButton(text, { kind: "jelly", role: "numS", w, h: S.chips.h, sheen: false });
      on.alpha = 0;
      node.addChild(rest, on);
      node.pivot.set(w / 2, S.chips.h / 2);
      node.position.set(B + S.chips.padX + i * (w + S.chips.gap) + w / 2, y + S.chips.h / 2);
      screenHit(node, { x: 0, y: 0, w, h: S.chips.h }, { y: S.chips.gap / 2 });
      node.eventMode = "static";
      node.cursor = "pointer";
      node.on("pointertap", () => {
        haptic("press");
        choose(i, true);
      });
      chips.addChild(node);
      cells.push({ rest, on, node });
    });
    s.content.addChild(chips);
    rows.push(chips);
    y += S.chips.h;
  }

  y += S.line.top;
  const line = new StarLine(" ", "hot", { align: 0.5 });
  line.position.set(cx, y + S.line.h / 2);
  s.content.addChild(line);
  rows.push(line);
  y += S.line.h;
  // what stays on the balance for the games: a quiet line while something does, the gold warning when nothing
  const keep = label(" ", "line", { align: "center" }), keepNone = label(tr("stake.keepNone"), "hot", { align: "center" });
  keep.position.set(cx, y + S.keep.h / 2);
  keepNone.position.copyFrom(keep.position);
  if (enough && put) {
    s.content.addChild(keep, keepNone);
    rows.push(keep, keepNone);
    y += S.keep.h;
  }

  /** an amount typed by the player: no pill stands lit */
  function own(v: number): void {
    pick = amounts.indexOf(v);
    if (pick >= 0) return choose(pick, true);
    show(v, true);
    cells.forEach((c) => gsap.to(c.on, { alpha: 0, duration: K.topup.on.duration, ease: ease.out }));
  }
  function choose(i: number, animate: boolean): void {
    pick = i;
    show(amounts[i] ?? min, animate);
    cells.forEach((c, j) => {
      const on = j === i, d = animate ? K.topup.on.duration : 0;
      gsap.killTweensOf(c.on);
      gsap.to(c.on, { alpha: on ? 1 : 0, duration: d, ease: ease.out });
      gsap.killTweensOf(c.node.scale);
      c.node.scale.set(K.rest.x, K.rest.y);
      if (on && animate) gsap.fromTo(c.node.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: d, ease: ease.pop });
    });
  }
  /** the amount big, the income it brings, what stays for the games, the button's word */
  function show(v: number, animate: boolean): void {
    amount = v;
    big.text = num(v);
    big.scale.set(Math.min(1, (F.w - 2 * F.pad) / Math.max(1, big.textWidth)));
    // putting in: what these stars bring a day; taking out: the stake's income a day after
    const day = Math.floor(perDayOf(put ? v : staked - v) * TENTHS) / TENTHS;
    line.text = !enough ? tr("stake.low", { n: num(MIN) }) : tr(put ? "stake.incDay" : "stake.incAfter", { n: num(day) });
    keep.visible = bal - v > 0;
    keepNone.visible = put && !keep.visible;
    if (keep.visible) keep.text = tr("stake.keep", { n: num(bal - v) });
    keep.visible &&= put;
    if (enough) cta.word.text = tr(put ? "stake.putN" : "stake.outN", { n: num(v) });
    if (animate) gsap.fromTo(field.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: K.topup.on.duration, ease: ease.pop });
  }

  // «ВЛОЖИТЬ 500» / «ВЫВЕСТИ 500», or «ПОПОЛНИТЬ» while the balance is short of the smallest stake
  const cta = new LampButton(enough ? tr("stake.put") : tr("profile.topup"), s.ctaW(S.cta.w), {
    onTap: () => {
      if (!enough) {
        s.close();
        void openTopup();
        return;
      }
      if (!(put ? stake(amount) : unstake(amount))) return s.showError(tr("stake.ownRange", { min: num(min), max: num(from) }));
      haptic("win");
      s.close();
    },
  });
  choose(pick, false);
  const ctop = y + S.cta.top;
  cta.position.set(cx, ctop + cta.h / 2);
  s.content.addChild(cta);
  s.errorSlot(y, [cta]);
  y = ctop + cta.h + S.cta.bottom;
  s.tick((t) => cta.update(t));
  s.present(y + B, rows);
  return s.done;
}

