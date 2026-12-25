// The server made up in tg.ts answers what the real one does: the same fields of the same kinds, no more and no fewer.
// server-shape.json is written from the real answers, and tests/webapp/test_next_game_contract.py turns red when it is
// no longer what the server sends (it says there how to write it anew).
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { reelsClosed, reelsGears, reelsList, reelsStars, reelsVideos } from "./reels";
import { playBody, stateBody } from "./tg";

const real = JSON.parse(readFileSync(new URL("./server-shape.json", import.meta.url), "utf8")) as Record<string, string>;

/** Every field by its path with its JSON kind, as `kinds` of tests/webapp/contract_shapes.py. */
function kinds(value: unknown, at: string, found: Record<string, string> = {}): Record<string, string> {
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  found[at] = [...new Set([...(found[at]?.split("|") ?? []), kind])].sort().join("|");
  if (Array.isArray(value)) value.forEach((v) => kinds(v, `${at}[]`, found));
  else if (value !== null && typeof value === "object") for (const [k, v] of Object.entries(value)) kinds(v, `${at}.${k}`, found);
  return found;
}
const part = (name: string) => Object.fromEntries(Object.entries(real).filter(([at]) => at === name || at.startsWith(`${name}.`)));

test("the made-up /api/state has the fields of the real one", () => {
  // the gifts are there, as on the real server (most tests leave their cards out of the home)
  const gifts = { spent: 0, items: [{ kind: "super", goal: 1000, count: 50, state: "save", url: null }] } as const;
  expect(kinds(JSON.parse(JSON.stringify(stateBody({ gifts: { ...gifts, items: [...gifts.items] } }))), "state")).toEqual(part("state"));
});

test("the made-up /api/play has the fields of the real one", () => {
  expect(kinds(JSON.parse(JSON.stringify(playBody())), "play")).toEqual(part("play"));
});

/** The kinds of several answers of one address joined, as `_of_all` of tests/webapp/reels_helpers.py joins the real ones. */
const joined = (name: string, answers: object[]): Record<string, string> =>
  answers.reduce<Record<string, string>>((found, a) => kinds(JSON.parse(JSON.stringify(a)), name, found), {});

test("the made-up /api/reels has the fields of the real one", () => {
  const waits = [reelsVideos(2), reelsVideos(2, { reels: { ...(reelsVideos(2).reels as object), gears: reelsGears({ next: null }) } })];
  const gears = { round: 500, all: 8, step: 5 };
  expect(joined("reels", [reelsList(), reelsList({ waits: waits.slice(0, 1), gears, last: "contract-01" }), reelsClosed(waits.slice(1))])).toEqual(part("reels"));
});

test("the made-up /api/reels/spin has the fields of the real one", () => {
  const gears = (g: Parameters<typeof reelsGears>[0]) => ({ ...(reelsStars(5).reels as object), gears: reelsGears(g) });
  expect(joined("spin", [reelsStars(5), reelsStars(5, { reels: gears({ used: 8 }) }), reelsStars(5, { reels: gears({ used: 8, next: null }) })])).toEqual(part("spin"));
});
