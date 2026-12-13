// THE TRIES SHEET'S PAYMENT: the pack picked in the sheet is bought with the pay button (Stars) or the CryptoBot line. Signed in, the
// pack and the method go to the server, which answers with a link to pay; the tries arrive after the payment. A Stars invoice answers
// at once (paid or not); a CryptoBot link is paid out of our sight, so the numbers are read again when the player is back.
// Outside Telegram the demo adds the tries at once.
import { STATE, ON, free as freeTry, buyTries, refreshState } from "../net/live.js";
import { openPay } from "../net/frame.js";

const $ = (s) => document.querySelector(s);
export function setupBuy({ S, state, closeSheet, toast, bump }) {
  let paying = false;
  const demoPaid = () => {
      S.balance += S.packs[S.pick].n;
      state();
      closeSheet();
      toast(`Готово! Попыток: ${S.balance}`);
      bump();
    },
    // the server's refusal stands in the sheet, between the packs and the buttons; the buttons stay pressable
    refuse = (e) => {
      const err = $("#shopErr");
      err.textContent = e.status ? e.message : "Нет связи. Попробуйте ещё раз";
      err.hidden = false;
    },
    arrived = async (was) => {
      const now = await refreshState().catch(() => null);
      if (!now || now.tries === was) return false;
      Object.assign(S, { balance: now.tries - (freeTry ? 1 : 0), stars: now.stars });
      state();
      closeSheet();
      toast(`Готово! Попыток: ${now.tries}`);
      bump();
      return true;
    };
  async function buy(method) {
    if (!ON) return demoPaid();
    if (paying) return;
    paying = true;
    $("#shopErr").hidden = true;
    $("#shop").classList.add("busy");
    const was = S.balance + (freeTry ? 1 : 0);
    try {
      const { url } = await buyTries(S.packs[S.pick].n, method);
      if (await openPay(url, method === "stars")) await arrived(was);
      else if (method !== "stars") {
        toast("Попытки придут после оплаты");
        const back = () => document.visibilityState === "visible" && (removeEventListener("visibilitychange", back), arrived(was));
        addEventListener("visibilitychange", back);
      }
    } catch (e) {
      refuse(e);
    } finally {
      paying = false;
      $("#shop").classList.remove("busy");
    }
  }
  $("#payStars").addEventListener("click", () => buy("stars"));
  $("#payCrypto").addEventListener("click", () => buy("cryptobot"));
  // only the ways the server has on are offered
  if (ON && STATE.tries.methods) {
    if (!STATE.tries.methods.includes("stars")) $("#payStars").style.display = "none";
    if (!STATE.tries.methods.includes("cryptobot")) $("#payCrypto").style.display = "none";
    // no way to pay at all: one calm line stands where the buttons were
    $("#shopNone").hidden = STATE.tries.methods.length > 0;
  }
}
