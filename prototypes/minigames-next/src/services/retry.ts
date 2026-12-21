// Small pure rules of the server link, kept apart so the unit tests can check them without a browser.

/** Pauses before the 2nd and the 3rd try of a paid action. The spin's server cooldown is 3 s: the second pause takes a
 *  retry that met it past it. */
export const RETRY_DELAYS_MS = [1500, 3500] as const;

/** A failure worth sending the same request again: no answer at all, or the proxy saying the bot is away. */
export const retryable = (status: number | undefined): boolean => status === undefined || status === 502 || status === 503 || status === 504;

/** A failure that does not say whether the server did the paid action: no answer, or any 5xx (a crash after the play
 *  was written answers 500). The request is kept and sent again as it was, so its request_id gets the first answer. */
export const undecided = (status: number | undefined): boolean => status === undefined || status >= 500;

/** Where a wheel lands for a prize of `won` when its sectors show `shown`: the server's sector when it shows that
 *  prize, else the first that does (the wheel was edited since it was drawn), else -1 (none shows it). */
export function landOn(shown: readonly number[], index: number, won: number): number {
  return shown[index] === won ? index : shown.indexOf(won);
}

/** Runs `job` until it succeeds, a failure is final (`again` says no), or the pauses run out; then throws the last error. */
export async function withRetry<T>(
  job: () => Promise<T>,
  again: (e: unknown) => boolean,
  delays: readonly number[] = RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await job();
    } catch (e) {
      if (n >= delays.length || !again(e)) throw e;
      await sleep(delays[n]);
    }
  }
}

/** Telegram's sign-in data is accepted by the server for 24 h. */
export const INIT_DATA_MAX_AGE_S = 86_400;

/** How old Telegram's sign-in string is, in seconds (null: no auth_date in it, e.g. outside Telegram). */
export function initDataAge(initData: string, nowMs: number): number | null {
  if (!initData) return null;
  const at = Number(new URLSearchParams(initData).get("auth_date"));
  return Number.isFinite(at) && at > 0 ? nowMs / 1000 - at : null;
}

/** The sign-in string is too old for the server: the game has to be opened from the bot again. */
export function initDataStale(initData: string, nowMs: number): boolean {
  const age = initDataAge(initData, nowMs);
  return age !== null && age > INIT_DATA_MAX_AGE_S;
}
