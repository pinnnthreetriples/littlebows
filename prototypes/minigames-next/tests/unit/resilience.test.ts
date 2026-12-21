// The rules behind the game's handling of a bad network and a stale page: the paid action's retries and their pauses,
// the age of Telegram's sign-in, the guard of the automatic reload, and the quality step's judgement of jank.
import { describe, expect, it } from "vitest";
import { initDataAge, initDataStale, landOn, retryable, RETRY_DELAYS_MS, undecided, withRetry } from "../../src/services/retry";
import { mayReload, RELOAD_GAP_MS } from "../../src/services/reload";
import { jankShare } from "../../src/core/quality";

describe("paid action retries", () => {
  const fail = (status?: number) => Object.assign(new Error("x"), { status });
  const again = (e: unknown) => retryable((e as { status?: number }).status);

  it("retries no answer and 502/503/504 only", () => {
    expect([undefined, 502, 503, 504].map(retryable)).toEqual([true, true, true, true]);
    expect([400, 401, 404, 409, 429, 500, 599].map(retryable)).toEqual([false, false, false, false, false, false, false]);
  });

  it("keeps the request after no answer and any 5xx, drops it after a refusal", () => {
    expect([undefined, 500, 502, 503, 504, 599].map(undecided)).toEqual([true, true, true, true, true, true]);
    expect([400, 401, 404, 409, 429].map(undecided)).toEqual([false, false, false, false, false]);
  });

  it("lands a wheel on a sector that shows the prize won", () => {
    expect(landOn([100, 20, 5], 1, 20)).toBe(1);
    expect(landOn([100, 20, 5], 0, 5)).toBe(2);
    expect(landOn([100, 20, 5], 0, 7)).toBe(-1);
    expect(landOn([100, 20, 5], 9, 100)).toBe(0);
  });

  it("waits ~1.5 s, then ~3.5 s, then gives up with the last error", async () => {
    const waits: number[] = [];
    let n = 0;
    const job = async () => {
      n++;
      throw fail(503);
    };
    await expect(withRetry(job, again, RETRY_DELAYS_MS, async (ms) => void waits.push(ms))).rejects.toMatchObject({ status: 503 });
    expect(n).toBe(3);
    expect(waits).toEqual([1500, 3500]);
  });

  it("a server answer (4xx) is final at once", async () => {
    let n = 0;
    const job = async () => {
      n++;
      throw fail(400);
    };
    await expect(withRetry(job, again, RETRY_DELAYS_MS, async () => undefined)).rejects.toMatchObject({ status: 400 });
    expect(n).toBe(1);
  });

  it("the same job succeeds on a later try", async () => {
    let n = 0;
    const job = async () => {
      if (++n < 3) throw fail();
      return "ok";
    };
    await expect(withRetry(job, again, RETRY_DELAYS_MS, async () => undefined)).resolves.toBe("ok");
    expect(n).toBe(3);
  });
});

describe("Telegram sign-in age", () => {
  const now = Date.UTC(2026, 11, 15, 12);
  const data = (ageS: number) => `query_id=AA&user=%7B%22id%22%3A1%7D&auth_date=${Math.floor(now / 1000 - ageS)}&hash=x`;

  it("measures auth_date", () => {
    expect(initDataAge(data(60), now)).toBeCloseTo(60, 0);
    expect(initDataAge("", now)).toBeNull();
    expect(initDataAge("query_id=AA&hash=x", now)).toBeNull();
  });

  it("is stale only past 24 h", () => {
    expect(initDataStale(data(23 * 3600), now)).toBe(false);
    expect(initDataStale(data(25 * 3600), now)).toBe(true);
    expect(initDataStale("", now)).toBe(false);
  });
});

describe("automatic reload guard", () => {
  it("allows one reload in 30 s", () => {
    expect(mayReload(null, 1000)).toBe(true);
    expect(mayReload(1000, 1000 + RELOAD_GAP_MS - 1)).toBe(false);
    expect(mayReload(1000, 1000 + RELOAD_GAP_MS)).toBe(true);
    // a clock set back does not lock the reload out
    expect(mayReload(50_000, 1000)).toBe(true);
  });
});

describe("quality: jank against the usual frame", () => {
  const frames = (ms: number, n = 90) => Array.from({ length: n }, () => ms);

  it("a steady 30 fps (frames capped by the phone) is not jank", () => {
    expect(jankShare(frames(1000 / 30))).toBe(0);
  });

  it("at 60 Hz a frame over 25 ms is jank, as before", () => {
    const w = frames(1000 / 60);
    for (let i = 0; i < 18; i++) w[i * 5] = 26;
    expect(jankShare(w)).toBeCloseTo(0.2, 5);
  });

  it("long frames at 30 fps still count", () => {
    const w = frames(1000 / 30);
    for (let i = 0; i < 9; i++) w[i * 10] = 70;
    expect(jankShare(w)).toBeCloseTo(0.1, 5);
  });

  it("120 Hz is judged by the 60 Hz line", () => {
    const w = frames(1000 / 120);
    w[0] = 20;
    expect(jankShare(w)).toBe(0);
  });
});
