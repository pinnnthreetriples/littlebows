// The withdrawal of the won stars (up to the wagering-eligible cap).
import { call, DEMO, isUndecided, requestId, type Withdrawn, type WithdrawStatus } from "../api";
import { withdrawHere } from "./madeUp";
import { setWithdraw, wdOf } from "./numbers";
import { inPractice } from "./practice";
import { forget, lostId, paid, wrote } from "./requests";
import { netBack } from "./sync";
import { emit, setOut, setPlay } from "./wallet";

const WITHDRAW = "/api/withdraw";

/** Syncs both star accounts and withdrawal eligibility from the server's exact answer. */
function apply(r: Pick<Withdrawn, "stars_balance" | "stars_out" | "withdraw">): void {
  setOut(r.stars_out);
  setPlay(Math.max(0, r.stars_balance - r.stars_out));
  setWithdraw(wdOf(r.withdraw));
  emit();
}

/** Takes the eligible balance out. Throws ApiError below_min / deposit_required / wager_required / rejected (the server's words).
 *  A second tap while the first is on its way or undecided sends the same request_id, so the server answers a repeat with what it already did. */
export async function withdraw(): Promise<number> {
  if (DEMO || inPractice()) return withdrawHere();
  const r = await paid<Withdrawn>("/api/withdraw", () => ({ request_id: requestId() }));
  wrote();
  apply(r);
  return r.amount;
}

/** After a withdrawal whose answer was lost: polls GET /api/withdraw?request_id=... once the server is back; returns its
 *  sum when accepted ("new" | "sent"), else 0 ("rejected" | "none" | `stop`) while syncing wallet and clearing the lost request. */
export async function withdrawFound(stop: () => boolean): Promise<number> {
  if (DEMO || inPractice()) return 0;
  while (!stop()) {
    const id = lostId(WITHDRAW);
    if (!id) return 0;
    try {
      const r = await call<WithdrawStatus>(`${WITHDRAW}?request_id=${encodeURIComponent(id)}`);
      if (stop() || lostId(WITHDRAW) !== id) return 0;
      forget(WITHDRAW);
      wrote();
      apply(r);
      return r.status === "new" || r.status === "sent" ? r.amount : 0;
    } catch (e) {
      if (!isUndecided(e)) return 0;
      await netBack();
    }
  }
  return 0;
}
