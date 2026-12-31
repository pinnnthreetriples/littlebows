// When the server is read: at the start, after a failure, while a payment is on its way, back from the background.
import { ApiError, call, DEMO, dev, isUndecided, type HistoryPage, type ServerState } from "../api";
import { setReportsTaken } from "../errors";
import { setEventsTaken } from "../events";
import { askLast, askOwed, checkHeld } from "./deck";
import { demoWorld } from "./demo";
import { fromState } from "./numbers";
import { isAsking, setPast } from "./plays";
import { practiceRestore } from "./practiceSwitch";
import { requestsOpen } from "./requests";
import { othersOpen, reelsOpen, refresh, remember, setState } from "./state";
import { streakGift } from "./streak";
import { anyUnderWay } from "./unseen";
import { emit, triesToPay } from "./wallet";
import { buildWheels } from "./wheel";

let lastWake = 0;

export async function load(onReelsOpen?: () => void): Promise<void> {
  if (DEMO) {
    onReelsOpen?.();
    demoWorld();
    practiceRestore(dev("owner") !== null);
    emit();
    await checkHeld();
    return;
  }
  // the last play and those left unseen are asked beside them: the answers are applied below, once the practice is known (checkHeld)
  const lastAsked = askLast(), owedAsked = askOwed();
  // the owner's switch is asked at once too: its gated endpoint answers 404 while the new game is off for this player
  const [s, hist] = await Promise.all([
    call<ServerState>("/api/state").then((answer) => {
      // The card need not wait for history or unfinished plays. Apply the state together with history below.
      if (reelsOpen(answer)) onReelsOpen?.();
      return answer;
    }),
    call<HistoryPage>("/api/wallet/history").catch((e) => {
      if (e instanceof ApiError && e.status === 404) throw e;
      return null;
    }),
  ]);
  setState(s);
  setPast({ historyEmpty: !!hist && Array.isArray(hist.items) && hist.items.length === 0 && !hist.next });
  buildWheels(s, othersOpen());
  fromState(s);
  setReportsTaken(s.reports === true);
  remember(s.admin === true);
  practiceRestore(s.admin === true);
  setEventsTaken(s.events === true); // after the practice: the owner's start with it on is not sent
  lastWake = Date.now();
  await checkHeld(lastAsked, owedAsked);
}

/** After a failed action: the confirmed numbers and an undecided deck are read again (the server may have done it all
 * and only the answer was lost). Never throws; true when a deck waits. */
export async function resync(): Promise<boolean> {
  if (DEMO) return checkHeld();
  await refresh().catch(() => undefined);
  return checkHeld();
}

/** Reads the numbers again as soon as the server answers: now, when the phone is back online, else every few seconds. False when
 *  `stop` says it is not needed any more. */
export async function untilBack(stop: () => boolean): Promise<boolean> {
  while (!stop()) {
    const went = await refresh().then(() => "ok", (e) => (isUndecided(e) ? "away" : "refused"));
    if (went !== "away") return went === "ok" && !stop();
    await netBack();
  }
  return false;
}
const BACK_MS = 3000;
/** The phone is online again, or so much time has gone: the server may be asked once more. */
export const netBack = (): Promise<void> =>
  new Promise<void>((done) => {
    const go = (): void => {
      clearTimeout(timer);
      removeEventListener("online", go);
      done();
    };
    const timer = setTimeout(go, BACK_MS);
    addEventListener("online", go);
  });

/** Re-reads the wallet until `changed` (the server settles a payment late): 8 times over ~15 s (old watchBalance). */
export function watchWallet(changed: () => boolean): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    for (let i = 0; i < 8; i++) {
      await new Promise<void>((r) => setTimeout(r, i ? 2000 : 800));
      await refresh().catch(() => undefined);
      if (changed()) return true;
    }
    return false;
  };
  const mine = run().finally(() => void (watching === mine && (watching = null)));
  return (watching = mine);
}
let watching: Promise<boolean> | null = null;
/** Only this page knows of it: a paid request without its answer (the next tap sends the same one, a new page would pay again), a
 *  payment on its way, a gift not shown yet, a round in play. */
export const unsettled = (): boolean => isAsking() || requestsOpen() || watching !== null || streakGift() !== null || anyUnderWay();
/** After a payment in the shop of tries: are there `need` of them? They show in the wallet a moment after the sheet has gone, so the
 * payment's watch is waited for. */
export async function triesCome(need: number): Promise<boolean> {
  if (triesToPay() < need) await watching;
  return triesToPay() >= need;
}

/** The server refused a purchase for want of `need` tries: when the page counted enough (they were spent on another device),
 * the wallet is read again. Else the purchase would be asked again after the shop, and refused, without end. */
export async function recount(need: number): Promise<void> {
  if (triesToPay() >= need) await refresh().catch(() => undefined);
}

/** Back from the background, back on the home, or every 45 s there: the confirmed numbers are read again (another
 * device or the bot may have changed them), and an undecided deck is looked up. Nothing happens while a spin is being
 * asked or shown (`busy`), nor twice within 3 s. */
export async function onReturn(busy: () => boolean): Promise<boolean> {
  if (DEMO || Date.now() - lastWake < 3000 || isAsking() || busy()) return false;
  lastWake = Date.now();
  await refresh().catch(() => undefined);
  return checkHeld();
}
