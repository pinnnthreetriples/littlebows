// «ВЛОЖИТЬ» (staking, owner 2026-12-19): the plan's note (when the stars come back), the chosen amount big with its star,
// the amounts to pick as the top-up's pills (the last one: the whole balance), the income it brings in stars, and the
// green «ВЛОЖИТЬ». With less on the balance than the plan's smallest stake the button tops the balance up instead.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { ease } from "../../design/tokens";
import { getWallet } from "../../services/game";
import { dayMonth, num, t as tr } from "../../services/i18n";
import { stake, yieldOf, type Plan } from "../../services/staking";
import { screenHit } from "../../ui/pixi/hit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note, smallButton, type SmallButton } from "./parts";
import { openTopup } from "./topup";

const K = sheetsLook, S = stakingLook.layout.sheet, B = K.layout.border;
const DAY = 86_400_000; // not-look: a day in ms

export async function openStake(plan: Plan): Promise<void> {
  const bal = getWallet().stars, enough = bal >= plan.min;
  const s = await Sheet.open({ title: plan.days ? tr("stake.sheetDays", { n: plan.days }) : tr("stake.sheetFlex"), tone: plan.best ? "epic" : "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = B + K.layout.padTop + S.note.top;
  const back = new Date(Date.now() + plan.days * DAY);
  const nt = note(plan.days ? tr("stake.noteLock", { date: dayMonth(back) }) : tr("stake.noteFlex"), cw);
  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  rows.push(nt);
  y += nt.height + S.note.gap;

  // the amounts: the steps under the balance from the plan's smallest, and the whole balance last
  const steps = S.steps.filter((v) => v >= plan.min && v < bal).slice(-(S.chipsN - 1));
  const amounts = enough ? [...steps, bal] : [];
  let pick = amounts.length ? Math.min(amounts.length - 1, Math.max(0, amounts.length - 2)) : -1;

  // the chosen amount, big, and the income it brings
  const big = new Price(num(amounts[pick] ?? plan.min), "big");
  big.position.set(cx, y + S.amount.h / 2);
  s.content.addChild(big);
  rows.push(big);
  y += S.amount.h;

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

  function choose(i: number, animate: boolean): void {
    pick = i;
    const v = amounts[i] ?? plan.min;
    big.text = num(v);
    line.text = enough ? tr(plan.days ? "stake.incTerm" : "stake.incDay", { n: num(yieldOf(plan, v)) }) : tr("stake.low", { n: num(plan.min) });
    if (animate) gsap.fromTo(big.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: K.topup.on.duration, ease: ease.pop });
    cells.forEach((c, j) => {
      const on = j === i, d = animate ? K.topup.on.duration : 0;
      gsap.killTweensOf(c.on);
      gsap.to(c.on, { alpha: on ? 1 : 0, duration: d, ease: ease.out });
      gsap.killTweensOf(c.node.scale);
      c.node.scale.set(K.rest.x, K.rest.y);
      if (on && animate) gsap.fromTo(c.node.scale, { x: S.on.pop, y: S.on.pop }, { ...K.rest, duration: d, ease: ease.pop });
    });
  }
  choose(pick, false);

  // «ВЛОЖИТЬ», or «ПОПОЛНИТЬ» while the balance is short of the plan's smallest stake
  const cta = new LampButton(enough ? tr("stake.put") : tr("profile.topup"), s.ctaW(S.cta.w), {
    onTap: () => {
      if (!enough) {
        s.close();
        void openTopup();
        return;
      }
      if (!stake(plan.id, amounts[pick])) return s.showError(tr("stake.low", { n: num(plan.min) }));
      haptic("win");
      s.close();
    },
  });
  const ctop = y + S.cta.top;
  cta.position.set(cx, ctop + cta.h / 2);
  s.content.addChild(cta);
  s.errorSlot(y, [cta]);
  y = ctop + cta.h + S.cta.bottom;
  s.tick((t) => cta.update(t));
  s.present(y + B, rows);
  return s.done;
}
