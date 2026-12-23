// The withdrawal of the won stars: the whole of them at once, and its window, which the server starts when the room is opened.
import { call, DEMO, requestId, type ServerWithdraw } from "../api";
import { demoRoom, pretendRoom, withdrawHere } from "./madeUp";
import { setWithdraw, wdOf } from "./numbers";
import { inPractice, pretending, spinsForNothing } from "./practice";
import { paid, wrote } from "./requests";
import { telegramOnly } from "./state";
import { emit, setOut, wallet } from "./wallet";

/** Takes the whole balance out. Throws ApiError not_ready / below_min (the server's words). A second tap while the first
 *  is on its way waits for the same answer: one request_id, the server answers a repeat with what it already did. */
export async function withdraw(): Promise<number> {
  if (DEMO || inPractice()) return withdrawHere();
  const r = await paid<{ amount: number; stars_balance: number; withdraw: ServerWithdraw }>("/api/withdraw", () => ({ request_id: requestId() }));
  wrote();
  // only `out` is taken out
  setOut(Math.max(0, r.stars_balance - wallet.play));
  setWithdraw(wdOf(r.withdraw));
  emit();
  return r.amount;
}
/** The room was opened: the server starts a window when the player has a key and none runs. True only at that moment
 *  (the room shows «ОКНО ОТКРЫТО» once a window). Never throws. Demo: &wdnew=1, once a page. */
export async function enterRoom(): Promise<boolean> {
  if (spinsForNothing() || telegramOnly()) return false; // never start a withdrawal window in practice or site preview
  if (pretending()) return pretendRoom();
  if (DEMO) return demoRoom();
  const r = await call<{ withdraw: ServerWithdraw; opened_now: boolean }>("/api/room/enter", {}).catch(() => null);
  if (!r) return false;
  setWithdraw(wdOf(r.withdraw));
  emit();
  return r.opened_now;
}
/** The last day's window was shown: once a window (the server remembers it). */
export function withdrawSeen(): void {
  setWithdraw({ ask: false });
  if (!DEMO && !inPractice() && !telegramOnly()) call("/api/withdraw/seen", {}).catch(() => undefined);
}
