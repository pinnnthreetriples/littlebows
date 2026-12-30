// The owner's practice goes on and off here, and a made-up player is put on the screen in place of his own numbers. What the practice shows
// while it is on is in practice.ts, what its plays do is in madeUp.ts.
import { DEMO, writesDone, type ServerGift } from "../api";
import { dropHeld, dropOwed } from "./deck";
import { DEMO_GIFTS, DEMO_HOURS, demoNumbers } from "./demo";
import { fromState, getWithdraw, giftsNow, setFreeEnd, setGifts, setWithdraw } from "./numbers";
import { clock, setOffer } from "./offer";
import { setLast } from "./plays";
import { dropPicks, inPractice, practiceLoad, setPlayer, switchPractice, tellPractice, videoStars, type Pretend } from "./practice";
import { isOwner, refresh, serverState } from "./state";
import { dropRound } from "./round";
import { dropStreak } from "./streak";
import { emit, NOTHING, setHidden, setWallet } from "./wallet";

const PRACTICE_KEY = "lbPractice";
/** Switches the practice; only for the owner. Off: the server's numbers are read again and a made-up deck is dropped. */
export async function setPractice(on: boolean): Promise<void> {
  if (on && !(await isOwner())) return;
  // an answer to his real game still on its way belongs to his own numbers
  if (on) await writesDone();
  switchPractice(on);
  // before other numbers are put on: a round dropped counts the tries again
  dropRound();
  dropOwed();
  dropPicks();
  try {
    localStorage.setItem(PRACTICE_KEY, on ? "1" : "0");
  } catch {
    /* storage off: the practice lasts this page */
  }
  if (on) {
    if (newbie) wear(NEWCOMER);
    await practiceLoad();
  } else {
    dropHeld();
    setLast(null);
    ownNumbers();
    keepNewbie(false);
    await refresh().catch(() => undefined);
  }
  tellPractice(on);
  emit();
}
export function practiceRestore(owner: boolean): void {
  let stored = false;
  try {
    stored = localStorage.getItem(PRACTICE_KEY) === "1";
    newbie = localStorage.getItem(NEWBIE_KEY) === "1";
  } catch {
    /* storage off */
  }
  switchPractice(owner && stored);
  if (!inPractice()) return;
  if (newbie) wear(NEWCOMER);
  void practiceLoad();
}

const NEWBIE_KEY = "lbNewbie";
/** a newcomer has the day's free try and nothing else */
const NEWCOMER: Pretend = { tries: 1, free: true, newcomer: true };
const PRETEND_FREE_IN = 11565, PRETEND_SPENT = 0.4;
let newbie = false;
/** The switch «Всегда как новичок». */
export const alwaysNewcomer = (): boolean => newbie;
function wear(p: Pretend): void {
  setPlayer(p);
  const play = p.play ?? 0, out = p.out ?? 0, w = p.withdraw;
  setWallet({ tries: p.tries ?? 0, free: !!p.free, play, out, stars: play + out, keys: p.keys ?? 0, won: out });
  setHidden(NOTHING);
  dropStreak();
  dropHeld();
  setLast(null);
  setFreeEnd(p.free ? null : clock() + PRETEND_FREE_IN);
  setOffer(p.offer ? { pct: p.offer, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() } : null);
  const needDeposit = !!w?.needDeposit, wagerLeft = w?.wagerLeft ?? 0, wagerTries = w?.wagerTries ?? 0, min = getWithdraw().min;
  const available = w?.available ?? (needDeposit || wagerLeft > 0 || out < min ? 0 : out);
  setWithdraw({ available, needDeposit, wagerLeft, wagerTries, pending: w?.pending ?? 0 });
  const st = p.gifts ?? "save", own = giftsNow().items;
  // the owner's own goals; a gift he has not set up is shown only when its state is asked for
  const items = (["super", "full"] as const).flatMap((kind): ServerGift[] => {
    const g = own.find((x) => x.kind === kind) ?? (p.gifts ? { kind, goal: DEMO_GIFTS[kind], count: kind === "super" ? DEMO_GIFTS.count : 0, state: st, url: null } : null);
    return g ? [{ ...g, state: st, url: null }] : [];
  });
  const goals = items.map((g) => g.goal);
  setGifts({ spent: !items.length || p.newcomer ? 0 : st === "save" ? Math.floor(Math.min(...goals) * PRETEND_SPENT) : Math.max(...goals), items });
}
/** the owner's own numbers again, as the server said them last */
function ownNumbers(): void {
  const state = serverState();
  setPlayer(null);
  if (DEMO) demoNumbers();
  else if (state) fromState(state);
}
/** Puts a made-up player on the screen (null: the owner himself, or the newcomer while his switch is on); the practice goes on by itself. */
export async function setPretend(p: Pretend | null): Promise<void> {
  if (!inPractice()) await setPractice(true);
  if (!inPractice()) return;
  // from the server's numbers, not from the player before
  dropRound();
  ownNumbers();
  dropPicks();
  const who = p ?? (newbie ? NEWCOMER : null);
  if (who) wear(who);
  else void refresh().then(emit, () => undefined);
  tellPractice(true);
  emit();
}
/** «Всегда как новичок»: kept on the device, so the game opens as a newcomer sees it until it, or the practice, is switched off. */
export async function setAlwaysNewcomer(on: boolean): Promise<void> {
  keepNewbie(on);
  await setPretend(null);
}
function keepNewbie(on: boolean): void {
  newbie = on;
  try {
    localStorage.setItem(NEWBIE_KEY, on ? "1" : "0");
  } catch {
    /* storage off: it lasts this page */
  }
}
