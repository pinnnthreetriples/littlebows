// What the server said of the player last (/api/state) and its reading again; what is asked of that answer: the games open to him, his name and
// language, whether he is new, whether he is the owner. The numbers and the wheels it brings live in their own files.
import { call, DEMO, dev, type ServerState, type ServerWin, type TelegramOnly } from "../api";
import { DEMO_FEED } from "./demo";
import { fromState } from "./numbers";
import { isAsking, past } from "./plays";
import { asNewcomer, inPractice, practiceGone, pretending } from "./practice";
import { writesSoFar } from "./requests";
import { dropRound } from "./round";
import { emit, wallet } from "./wallet";
import { compareWheels } from "./wheel";

let state: ServerState | null = null;
export const serverState = (): ServerState | null => state;
export const setState = (s: ServerState): void => void (state = s);

let reads = 0;

export async function refresh(): Promise<void> {
  if (DEMO) return emit();
  const mine = ++reads, before = writesSoFar();
  const s = await call<ServerState>("/api/state");
  // an answer older than what the page already knows never comes back over it: a later read is on its way (it will
  // tell), or an action's answer wrote the numbers since this was asked (the state is read once more)
  if (mine !== reads) return;
  if (before !== writesSoFar()) return refresh();
  state = s;
  if (inPractice() && s.admin !== true) {
    practiceGone();
    dropRound(); // a made-up round
  }
  // a made-up player keeps his numbers: the server's wait in `state`
  if (!pretending()) fromState(s, freeTry(s));
  remember(s.admin === true);
  // the wheel itself, while no spin is asked: an edited (or emptied) wheel is noted; the idle home starts the page over
  if (!isAsking()) compareWheels(s, othersOpen());
}

/** A game of the state by its kind; null while it is closed for this player. */
export const gameOf = (kind: string): ServerState["games"][number] | null => state?.games.find((g) => g.kind === kind) ?? null;
/** «Сапёр» is open to this player: a game the owner closed is not in the state. Demo: with ?sapper. */
export const sapperOpen = (): boolean => (DEMO ? dev("sapper") !== null : !!gameOf("mines")?.tiers.length);

/** «Барабаны» are open to this player, or a prize he won there waits for his answer. */
export const reelsOpen = (): boolean => DEMO || !!(state?.reels || state?.reels_waits);
/** … to this admin alone: the players do not see them yet. */
export const reelsPreview = (): boolean => state?.reels_preview === true;
/** A game beside the wheel is open to this player: the home has something to stand for without it. */
export const othersOpen = (): boolean => reelsOpen() || sapperOpen();
/** The day's free try is one for all the games, and only the wheel and «Сапёр» take it: with neither open there is none to count. */
export const freeTry = (s: ServerState): boolean => ["wheel", "mines"].map((kind) => s.games.find((g) => g.kind === kind && g.tiers.length)).find((g) => g)?.free_available ?? false;

/** Never played: no spin, no key, no stars won, an empty wallet history (so no paid spin or top-up either). The demo has
 * no past: it stands in for a newcomer only when asked (`&intro=auto`). */
export function isNewcomer(demoAsNew = false): boolean {
  if (pretending()) return asNewcomer();
  if (DEMO) return demoAsNew && !past.played;
  return past.historyEmpty && !past.played && wallet.keys === 0 && wallet.won === 0;
}
/** The latest wins of other players for the home's ticker (newest first); empty when the server sent none (an older
 * server, the new game off for the player) — the ticker is then not shown. */
export const winsFeed = (): ServerWin[] => (DEMO ? DEMO_FEED : state?.wins_feed ?? []);

/** The player's first name in the bot (the server's), if it said one. */
export const playerName = (): string | undefined => state?.name || undefined;

/** The player's language in the bot (the server's), if it said one. */
export const serverLang = (): string | undefined => state?.lang || undefined;
export const telegramOnly = (): TelegramOnly | null => state?.telegram_only ?? null;

// ---- the owner sees the editor's gear (/api/state says `admin` to him alone) ----
export function remember(owner: boolean): void {
  try {
    localStorage.setItem("lbOwner", owner ? "1" : "0");
  } catch {
    /* storage off */
  }
}
export async function isOwner(): Promise<boolean> {
  if (DEMO) return dev("owner") !== null;
  return state?.admin === true;
}
export const wasOwner = (): boolean => {
  try {
    return !DEMO && localStorage.getItem("lbOwner") === "1";
  } catch {
    return false;
  }
};
