// «Барабаны» as the unit tests play them (reels-service, reels-late): the page's data over the made-up server (game-server.ts), and the few
// things the scene does with them.
import { afterEach, beforeEach, vi } from "vitest";
import { reelsList } from "../bot/reels";
import { bodies, fresh, type Game, open, server } from "./game-server";

export type Reels = typeof import("../../src/services/reels");
export const SPIN = "/api/reels/spin", LIST = "/api/reels", CHOOSE = "/api/play/choose", CHEST = "/api/play/chest", SALE = "/api/play/sale";
export let game: Game, reels: Reels;

const tries = (balance: number) => ({ balance, price_stars: 25, packs: [], methods: [] });
/** a player with 5 tickets, 30 stars topped up and 70 won, one key; `left`: his tickets */
export const player = (over: Record<string, unknown> = {}, left = 5): void => void (server.state = { tries: tries(left), reels: true, reels_waits: false, ...over });
/** a new page: what the device keeps stays */
export async function start(search = ""): Promise<void> {
  game = await open(search);
  reels = await import("../../src/services/reels");
}
export const lost = { status: 500, body: null };
export const numbers = () => (({ tries, stars, play, out, keys }) => ({ tries, stars, play, out, keys }))(game.getWallet());
export const asked = (path: string): number => server.sent.filter((x) => x.path === path).length;
/** the list of a server that has made the last spin it was asked for: it names that spin's number */
export const made = (over: Record<string, unknown> = {}): Record<string, unknown> =>
  Object.defineProperty(reelsList(over), "last", { enumerable: true, get: () => bodies(SPIN).at(-1)?.request_id ?? null });
/** lets the pauses and the answers of so many seconds go by */
export const pass = (s: number): Promise<unknown> => vi.advanceTimersByTimeAsync(s * 1000);
/** an answer that comes when `come` is called */
export function slow(body: unknown): { answer: { body: unknown; wait: Promise<void> }; come: () => Promise<unknown> } {
  let go = (): void => undefined;
  const wait = new Promise<void>((r) => (go = r));
  return { answer: { body, wait }, come: () => (go(), pass(0)) };
}
/** the reels rest: what waits is taken, as the machine does it */
export function take(): ReturnType<Reels["reelsWaits"]> {
  const show = reels.reelsWaits();
  if (show) reels.reelsKeep(null);
  return show;
}
/** Every test begins with that player on a new page, the start's requests forgotten. */
export function setUp(): void {
  beforeEach(async () => {
    fresh();
    vi.useFakeTimers();
    vi.stubGlobal("addEventListener", () => undefined);
    vi.stubGlobal("removeEventListener", () => undefined);
    player();
    server.usual[LIST] = reelsList();
    await start();
    server.sent.length = 0;
  });
  afterEach(() => void vi.useRealTimers());
}
