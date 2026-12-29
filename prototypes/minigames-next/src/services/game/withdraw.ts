// The withdrawal of the won stars (up to the wagering-eligible cap).
import { DEMO, requestId, type Withdrawn } from "../api";
import { withdrawHere } from "./madeUp";
import { setWithdraw, wdOf, WITHDRAW, withdrawAsked, withdrawTaken } from "./numbers";
import { inPractice } from "./practice";
import { isLost, paid, wrote } from "./requests";
import { untilBack } from "./sync";
import { emit, setOut, wallet } from "./wallet";

/** Takes the eligible balance out. Throws ApiError below_min / deposit_required / wager_required (the server's words). A second tap while the first
 *  is on its way waits for the same answer: one request_id, the server answers a repeat with what it already did. */
export async function withdraw(): Promise<number> {
  if (DEMO || inPractice()) return withdrawHere();
  if (!isLost(WITHDRAW)) withdrawAsked();
  const r = await paid<Withdrawn>("/api/withdraw", () => ({ request_id: requestId() }));
  wrote();
  // only `out` is taken out (a partial withdrawal leaves the rest on `out`)
  setOut(Math.max(0, r.stars_balance - wallet.play));
  setWithdraw(wdOf(r.withdraw));
  emit();
  return r.amount;
}
/** After a withdrawal whose answer was lost: its sum once the server is back and says it has it; 0: it does not (or `stop`). */
export async function withdrawFound(stop: () => boolean): Promise<number> {
  return (await untilBack(stop)) && !isLost(WITHDRAW) ? withdrawTaken() : 0;
}
