// Requests that must be neither lost nor paid twice: a paid one without its answer, a payment on its way; and the count of the answers
// that wrote the player's numbers, by which an older read of the state is known (state.ts `refresh`).
import { isUndecided, once } from "../api";

/** payments begun on this page whose end it has not seen (screens/sheets/flows.ts) */
let payments = 0;
/** A payment begins; the call it returns is its end. */
export function payBegun(): () => void {
  let on = true;
  payments++;
  return () => {
    if (on) payments--;
    on = false;
  };
}

/** A paid request whose answer never came, or came as a server failure (5xx: the play may be written all the same):
 * the next tap sends it again as it was (same request_id, so the server answers a repeat with what it already decided),
 * until an answer or a refusal ends it. `again`: which failures leave it to be sent once more. */
const pending = new Map<string, Record<string, unknown>>();
export async function paid<T>(path: string, fresh: () => Record<string, unknown>, key = path, again: (e: unknown) => boolean = isUndecided): Promise<T> {
  const body = pending.get(key) ?? fresh();
  pending.set(key, body);
  try {
    const res = await once<T>(path, body);
    pending.delete(key);
    return res;
  } catch (e) {
    if (!again(e)) pending.delete(key);
    throw e;
  }
}
/** Its last answer was lost: asked again, it is the same request. */
export const isLost = (key: string): boolean => pending.has(key);
/** The number of that request, by which the server knows it (null: nothing is asked under this key). */
export const lostId = (key: string): string | null => (pending.get(key)?.request_id as string | undefined) ?? null;
/** The server is known to have done it: nothing is left to ask again. */
export const forget = (key: string): void => void pending.delete(key);
/** the plays of each game are asked for apart */
export const playKey = (game: number): string => `/api/play:${game}`;
/** A paid request or a payment has not seen its end (sync.ts `unsettled`). */
export const requestsOpen = (): boolean => pending.size > 0 || payments > 0;

/** The server's numbers were written by an action's answer: a read of the state asked before it is older (refresh). */
let writes = 0;
export const wrote = (): void => void writes++;
export const writesSoFar = (): number => writes;
