// «ВЛОЖИТЬ ЗВЁЗДЫ» and «ВЕРНУТЬ НА ИГРОВОЙ» (staking, owner 2026-12-19): a line of how it works; putting in, «БЕЗ СРОКА» or
// «НА СРОК» with the term on a slider (30–120 days) and the day the stars come back; the amount big in its field (a tap types the player's own amount), the amounts to pick as the top-up's pills (the last one:
// all of it), the income a day it makes, the stars that stay for the games (putting in), and the green button. No limits
// but what there is (a typed amount over it stands as all of it); with no stars on the balance the button tops it up.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { ease } from "../../design/tokens";
import { getWallet } from "../../services/game";
import { dayMonth, num, t as tr } from "../../services/i18n";
import { label, pressable } from "../../ui/pixi/kit";
import { plate } from "../../ui/pixi/frames";
import { askAmount } from "../../ui/dom/amountField";
import { free, perDayOf, stake, TERM, termIncome, unstake } from "../../services/staking";
import { screenHit } from "../../ui/pixi/hit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note, smallButton, type SmallButton } from "./parts";
import { Slider } from "./slider";
import { openTopup } from "./topup";

const K = sheetsLook, S = stakingLook.layout.sheet, B = K.layout.border;
const DAY = 86_400_000, TENTHS = 10; // not-look: a day in ms; the income a day told in tenths of a star

/** «in»: stars from the balance into the stake; «out»: back from the stake to the balance */
export type StakeWay = "in" | "out";

export async function openStake(way: StakeWay): Promise<void> {
  const put = way === "in", wallet = getWallet(), bal = wallet.stars, staked = free();
  const from = put ? bal : staked, enough = from >= 1;
  const s = await Sheet.open({ title: tr(put ? "stake.inTitle" : "stake.outTitle"), tone: "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = B + K.layout.padTop + S.note.top;
  const nt = note(put ? tr("stake.aboutIn") : tr("stake.outNote"), cw);
  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  rows.push(nt);
  y += nt.height + S.note.gap;

  // putting in: without a term or for one; the term picked on the slider (it starts on the suggested one, faded while
  // there is no term), the line under the switch tells the term and the day the stars come back
  const T = S.term;
  let days = 0, term: number = TERM.suggest;
  const date = new StarLine(" ", "text", { align: 0.5 });
  const sl = new Slider(cw - 2 * S.slider.padX, TERM, term);
  const ways: Cell[] = [];
  if (put) {
    const w = (cw - 2 * S.chips.padX - T.gap) / 2;
    [tr("stake.noTerm"), tr("stake.onTerm")].forEach((text, i) => {
      const c = cell(text, "btnS", w, T.h, () => setTerm(i === 1, true));
      c.node.position.set(B + S.chips.padX + i * (w + T.gap) + w / 2, y + T.h / 2);
      s.content.addChild(c.node);
      rows.push(c.node);
      ways.push(c);
    });
    y += T.h + T.top;
    date.position.set(cx, y + T.date / 2);
    s.content.addChild(date);
    rows.push(date);
    y += T.date + S.slider.top;
    sl.position.set(B + S.slider.padX, y + S.slider.h / 2);
    s.content.addChild(sl);
    rows.push(sl);
    y += S.slider.h / 2 + S.slider.markY + S.slider.bottom;
    sl.onChange = (v) => {
      term = v;
      setTerm(true, false);
    };
    s.tick((t) => sl.tick(t));
  }
  function setTerm(on: boolean, animate: boolean): void {
    days = on ? term : 0;
    light(ways, on ? 1 : 0, animate);
    sl.alpha = on ? 1 : T.off;
    date.text = on ? tr("stake.termLine", { n: days, date: dayMonth(new Date(Date.now() + days * DAY)) }) : tr("stake.anyTime");
    show(amount, false);
  }

  // the amounts: the steps under what there is from the smallest, and all of it last
  const steps = S.steps.filter((v) => v < from).slice(-(S.chipsN - 1));
  const amounts = enough ? [...steps, from] : [];
  let pick = amounts.length ? Math.max(0, amounts.length - 2) : -1;

  // the chosen amount, big, in its field: a tap types an amount of the player's own with the phone's keys
  let amount = amounts[pick] ?? 0;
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
        // no limits but what there is: more than that stands as all of it, nothing typed keeps the amount
        if (v >= 1) own(Math.min(v, from));
      });
    });
  }

  const chips = new Container({ label: "chips" });
  const cells: Cell[] = [];
  if (amounts.length) {
    y += S.chips.top;
    const n = amounts.length, w = (cw - 2 * S.chips.padX - (n - 1) * S.chips.gap) / n;
    amounts.forEach((v, i) => {
      const c = cell(i === n - 1 ? tr("stake.all") : num(v), "numS", w, S.chips.h, () => choose(i, true));
      c.node.position.set(B + S.chips.padX + i * (w + S.chips.gap) + w / 2, y + S.chips.h / 2);
      chips.addChild(c.node);
      cells.push(c);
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
  // what stays on the balance for the games: a quiet line while something does, the gold warning when nothing; an
  // amount past the stars to play with says what it takes from the ones that can be taken out (a stake comes back to
  // play with, never to take out)
  const keep = new StarLine(" ", "line", { align: 0.5 }), keepNone = label(tr("stake.keepNone"), "hot", { align: "center" });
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
    light(cells, -1, true);
  }
  function choose(i: number, animate: boolean): void {
    pick = i;
    show(amounts[i] ?? 0, animate);
    light(cells, i, animate);
  }
  /** the amount big, the income it brings, what stays for the games, the button's word */
  function show(v: number, animate: boolean): void {
    amount = v;
    big.text = num(v);
    big.scale.set(Math.min(1, (F.w - 2 * F.pad) / Math.max(1, big.textWidth)));
    // putting in: what these stars bring a day, or over the term; taking out: the income a day after it
    const day = Math.floor(perDayOf(put ? v : staked - v) * TENTHS) / TENTHS;
    line.text = !enough
      ? tr("stake.empty")
      : days
        ? tr("stake.incSum", { n: num(Math.floor(termIncome(v, days))), d: days })
        : tr(put ? "stake.incDay" : "stake.incAfter", { n: num(day) });
    const fromOut = put ? Math.max(0, v - wallet.play) : 0;
    keep.visible = put && (fromOut > 0 || bal - v > 0);
    keepNone.visible = put && !keep.visible;
    if (keep.visible) keep.text = fromOut > 0 ? tr("stake.fromOut", { n: num(fromOut) }) : tr("stake.keep", { n: num(bal - v) });
    if (enough) cta.word.text = tr(put ? "stake.putN" : "stake.outN", { n: num(v) });
    if (animate) gsap.fromTo(field.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: K.topup.on.duration, ease: ease.pop });
  }

  // «ВЛОЖИТЬ 500» / «ВЕРНУТЬ 500», or «ПОПОЛНИТЬ» while the balance is short of the smallest stake
  const cta = new LampButton(enough ? tr("stake.put") : tr("profile.topup"), s.ctaW(S.cta.w), {
    onTap: () => {
      if (!enough) {
        s.close();
        void openTopup();
        return;
      }
      if (!(put ? stake(amount, days) : unstake(amount))) return;
      haptic("win");
      s.close();
    },
  });
  choose(pick, false);
  if (put) setTerm(false, false);
  const ctop = y + S.cta.top;
  cta.position.set(cx, ctop + cta.h / 2);
  s.content.addChild(cta);
  y = ctop + cta.h + S.cta.bottom;
  s.tick((t) => cta.update(t));
  s.present(y + B, rows);
  return s.done;
}

interface Cell { rest: SmallButton; on: SmallButton; node: Container }
/** a pill to pick (as the top-up's): its quiet face and its lit one over it */
function cell(text: string, role: "btnS" | "numS", w: number, h: number, onPick: () => void): Cell {
  const node = new Container({ label: `pill-${text}` });
  const rest = smallButton(text, { kind: "cap", role, w, h, sheen: false });
  const on = smallButton(text, { kind: "jelly", role, w, h, sheen: false });
  on.alpha = 0;
  node.addChild(rest, on);
  node.pivot.set(w / 2, h / 2);
  screenHit(node, { x: 0, y: 0, w, h }, { y: S.chips.gap / 2 });
  node.eventMode = "static";
  node.cursor = "pointer";
  node.on("pointertap", () => {
    haptic("press");
    onPick();
  });
  return { rest, on, node };
}
/** the pill `i` lit (it pops when `animate`), the others quiet; -1: none */
function light(cells: Cell[], i: number, animate: boolean): void {
  cells.forEach((c, j) => {
    const on = j === i, d = animate ? K.topup.on.duration : 0;
    gsap.killTweensOf(c.on);
    gsap.to(c.on, { alpha: on ? 1 : 0, duration: d, ease: ease.out });
    gsap.killTweensOf(c.node.scale);
    c.node.scale.set(K.rest.x, K.rest.y);
    if (on && animate) gsap.fromTo(c.node.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: d, ease: ease.pop });
  });
}
