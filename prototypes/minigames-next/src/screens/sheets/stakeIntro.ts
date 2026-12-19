// The window on the way into staking (owner 2026-12-19): why stake, in a few lines. Stars can be taken out only after
// the withdrawal's days, so let them work meanwhile; what the player's own balance would bring on the suggested term,
// big; the gold reminder to keep a part for the wheel and the chests; the button to the plans. All staked already: what
// the stakes bring a day. No stars at all: the top-up.
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { getWallet } from "../../services/game";
import { num, t as tr } from "../../services/i18n";
import { lockPer100, planOf, SUGGEST_DAYS, totals, withdrawDays } from "../../services/staking";
import { label } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note } from "./parts";
import { openTopup } from "./topup";

const S = stakingLook.layout.intro;

/** Resolves true when the player chose to look at the plans. */
export async function openStakeIntro(): Promise<boolean> {
  const bal = getWallet().stars, t = totals(), days = withdrawDays();
  const state = bal >= planOf("lock").min ? "idle" : t.staked > 0 ? "busy" : "none";
  const title = tr(state === "idle" ? "stake.idleTitle" : state === "busy" ? "stake.busyTitle" : "stake.promoTitle");
  const s = await Sheet.open({ title, tone: "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = s.top, plans = false;
  const words = state === "idle" ? tr("stake.introIdle", { n: days }) : state === "busy" ? tr("stake.introBusy", { s: num(Math.floor(t.perDay)) }) : tr("stake.introNone", { n: days });
  const nt = note(words, cw);
  nt.position.set(cx, y + nt.height / 2);
  rows.push(nt);
  y += nt.height + S.gap;
  if (state === "idle") {
    const gain = new Price("+" + num(Math.floor((bal * lockPer100(SUGGEST_DAYS)) / 100)), "big");
    gain.position.set(cx, y + S.gain / 2);
    rows.push(gain);
    y += S.gain + S.gap;
  }
  if (state !== "none") {
    const games = label(tr("stake.introGames"), "hot", { align: "center", wrap: cw });
    games.position.set(cx, y + games.height / 2);
    rows.push(games);
    y += games.height + S.gap;
  }
  const word = state === "idle" ? tr("stake.choose") : state === "none" ? tr("profile.topup") : tr("stake.introOk");
  const cta = new LampButton(word, s.ctaW(S.cta.w), {
    onTap: () => {
      plans = state === "idle";
      s.close();
      if (state === "none") void openTopup();
    },
  });
  const ctop = y + S.cta.top;
  cta.position.set(cx, ctop + cta.h / 2);
  rows.push(cta);
  y = ctop + cta.h + S.cta.bottom;
  s.content.addChild(...rows);
  s.tick((tt) => cta.update(tt));
  s.present(y + sheetsLook.layout.border, rows);
  await s.done;
  return plans;
}
