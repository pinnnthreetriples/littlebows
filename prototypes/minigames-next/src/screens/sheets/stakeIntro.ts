// The window on the way into staking (owner 2026-12-19): why stake, in a few lines. Staked stars bring income, and the
// income can be taken out of the game (only won stars are staked, and they come back to take out); what the player's stars to take out
// would bring in the example's days, big; the gold reminder to keep a part for the wheel and the chests; «ВЛОЖИТЬ ЗВЁЗДЫ». Stars staked and few left on the
// balance: what the stake brings a day. No stars to stake: only won stars can be staked.
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { stakingLook } from "../../design/parts/staking";
import { getWallet } from "../../services/game";
import { num, t as tr } from "../../services/i18n";
import { EXAMPLE_DAYS, perDayOf, totals } from "../../services/staking";
import { label } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price } from "../../ui/pixi/starLine";
import { Sheet } from "./base";
import { note } from "./parts";

const S = stakingLook.layout.intro;

/** Resolves true when the player chose to put stars in. */
export async function openStakeIntro(): Promise<boolean> {
  const bal = getWallet().out, t = totals();
  // «idle»: the stars to take out would bring at least a star in the example's days
  const would = Math.floor(perDayOf(bal) * EXAMPLE_DAYS), state = would >= 1 ? "idle" : t.staked > 0 ? "busy" : "none";
  const title = tr(state === "idle" ? "stake.idleTitle" : state === "busy" ? "stake.busyTitle" : "stake.promoTitle");
  const s = await Sheet.open({ title, tone: "legend" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [];
  let y = s.top, go = false;
  const words = state === "idle" ? tr("stake.introIdle", { d: EXAMPLE_DAYS }) : state === "busy" ? tr("stake.introBusy", { s: Math.floor(t.perDay) }) : tr("stake.introNone");
  const nt = note(words, cw);
  nt.position.set(cx, y + nt.height / 2);
  rows.push(nt);
  y += nt.height + S.gap;
  if (state === "idle") {
    const gain = new Price("+" + num(would), "big");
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
  const word = state === "idle" ? tr("stake.putStars") : tr("stake.introOk");
  const cta = new LampButton(word, s.ctaW(S.cta.w), {
    onTap: () => {
      go = state === "idle";
      s.close();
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
  return go;
}
