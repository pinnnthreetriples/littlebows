// «ВЛОЖИТЬ» (staking, owner 2026-12-19): the plan's note; the locked plan's term picked on a slider (30–120 days) with
// the date the stars come back; the chosen amount big with its star, the amounts to pick as the top-up's pills (the last
// one: the whole balance), the income it brings in stars, the stars that stay for the games, and the green «ВЛОЖИТЬ».
// With less on the balance than the plan's smallest stake the button tops the balance up instead.
import gsap from "gsap";
import { Container } from "pixi.js";
import { Sticker } from "../../ui/pixi/sticker";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { ease } from "../../design/tokens";
import { getWallet } from "../../services/game";
import { dayMonth, num, t as tr } from "../../services/i18n";
import { label, pressable } from "../../ui/pixi/kit";
import { plate } from "../../ui/pixi/frames";
import { askAmount } from "../../ui/dom/amountField";
import { FLEX_PER100, lockPer100, stake, SUGGEST_DAYS, TERM, yieldOf, type Plan } from "../../services/staking";
import { screenHit } from "../../ui/pixi/hit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note, smallButton, type SmallButton } from "./parts";
import { Slider } from "./slider";
import { openTopup } from "./topup";

const K = sheetsLook, S = stakingLook.layout.sheet, B = K.layout.border;
const DAY = 86_400_000, TENTHS = 10; // not-look: a day in ms; the income a day told in tenths of a star

/** `want`: the amount to start on when the balance offers it (the empty card's example) */
export async function openStake(plan: Plan, want?: number): Promise<void> {
  const bal = getWallet().stars, enough = bal >= plan.min, locked = plan.id === "lock";
  const s = await Sheet.open({ title: tr(locked ? "stake.sheetLock" : "stake.sheetFlex"), tone: plan.best ? "epic" : "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = B + K.layout.padTop + S.note.top;
  // the plan in full (its card says only when the stars can be taken)
  const about = locked
    ? tr("stake.aboutLock", { a: num(lockPer100(TERM.min)), b: num(lockPer100(TERM.max)), from: TERM.min, to: TERM.max })
    : tr("stake.aboutFlex", { n: num(FLEX_PER100) });
  const nt = note(about, cw);
  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  rows.push(nt);
  y += nt.height + S.note.gap;

  // the locked plan: the term big, the day the stars come back, the slider (it starts on the term the screen suggests)
  let days: number = SUGGEST_DAYS;
  const term = new Sticker({ text: " ", role: "head" }), date = label(" ", "line", { align: "center" });
  if (locked) {
    term.position.set(cx, y + S.days.h / 2);
    date.position.set(cx, y + S.days.h + S.days.date / 2);
    s.content.addChild(term, date);
    rows.push(term, date);
    y += S.days.h + S.days.date + S.slider.top;
    const sl = new Slider(cw - 2 * S.slider.padX, TERM, days);
    sl.position.set(B + S.slider.padX, y + S.slider.h / 2);
    s.content.addChild(sl);
    rows.push(sl);
    y += S.slider.h / 2 + S.slider.markY + S.slider.bottom;
    sl.onChange = (v) => {
      days = v;
      showTerm();
      choose(pick, false);
    };
    s.tick((t) => sl.tick(t));
  }
  function showTerm(): void {
    term.text = tr("stake.days", { n: days });
    date.text = tr("stake.backLock", { date: dayMonth(new Date(Date.now() + days * DAY)) });
  }
  showTerm();

  // the amounts: the steps under the balance from the plan's smallest, and the whole balance last
  const steps = S.steps.filter((v) => v >= plan.min && v < bal).slice(-(S.chipsN - 1));
  const amounts = enough ? [...steps, bal] : [];
  const wanted = want === undefined ? -1 : amounts.indexOf(want);
  let pick = wanted >= 0 ? wanted : amounts.length ? Math.min(amounts.length - 1, Math.max(0, amounts.length - 2)) : -1;

  // the chosen amount, big, in its field: a tap types an amount of the player's own with the phone's keys
  let amount = amounts[pick] ?? plan.min;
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
        if (v < plan.min || v > bal) return s.showError(tr("stake.ownRange", { min: num(plan.min), max: num(bal) }));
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
  if (enough) {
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
    show(amounts[i] ?? plan.min, animate);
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
    const inc = yieldOf(plan, v, days), perDay = Math.floor((inc / Math.max(1, days)) * TENTHS) / TENTHS;
    line.text = !enough ? tr("stake.low", { n: num(plan.min) }) : locked ? tr("stake.incSum", { n: num(inc), m: num(perDay) }) : tr("stake.incDay", { n: num(inc) });
    keep.visible = bal - v > 0;
    keepNone.visible = !keep.visible;
    if (keep.visible) keep.text = tr("stake.keep", { n: num(bal - v) });
    if (enough) cta.word.text = tr("stake.putN", { n: num(v) });
    if (animate) gsap.fromTo(field.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: K.topup.on.duration, ease: ease.pop });
  }

  // «ВЛОЖИТЬ 500», or «ПОПОЛНИТЬ» while the balance is short of the plan's smallest stake
  const cta = new LampButton(enough ? tr("stake.put") : tr("profile.topup"), s.ctaW(S.cta.w), {
    onTap: () => {
      if (!enough) {
        s.close();
        void openTopup();
        return;
      }
      if (!stake(plan.id, amount, days)) return s.showError(tr("stake.low", { n: num(plan.min) }));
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

