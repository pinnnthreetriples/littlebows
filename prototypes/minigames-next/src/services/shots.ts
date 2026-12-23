// The made-up players of the owner's list of screens (screens/editor/screens.ts): what each has, so that the screen stands in the
// state asked for (game.ts `Pretend`: what is not named is zero). Only the owner's file of the build has this.
// The sums follow the owner's own prices and limits, read when the state opens: a player who «can pay» can.
import { prizeOf } from "../design/catalog";
import { chestsOf, getWallet, getWithdraw, videoUnit, type Pretend } from "./game";

/** the withdrawal's window with a good part of its days to go (14 of 21) */
export const daysLeft = (): number => Math.ceil((getWithdraw().days * 2) / 3);
const RUN = { state: "run", get left() { return daysLeft(); } } as const;
/** enough to be taken out */
const enough = (): number => Math.max(5000, getWithdraw().min);
/** the chests of a sale */
const CHESTS = 3;
const READY = "ready" as const;

export const WHO = {
  newcomer: { tries: 1, free: true, newcomer: true },
  tries: { tries: 5, play: 40 },
  paid: { get play() { return Math.max(120, getWallet().price); } },
  empty: {},
  discount: { tries: 2, play: 40, offer: 50 },
  key: { tries: 2, play: 40, keys: 1, withdraw: RUN },
  firstKey: { tries: 2, keys: 1, newcomer: true },
  rich: { tries: 2, get play() { return Math.max(1000, chestsOf(null, prizeOf({ videos: 1 }))?.price ?? 0, CHESTS * videoUnit()); } },
  roomEmpty: { tries: 2, play: 40, out: 60, withdraw: RUN },
  roomOpens: { tries: 2, play: 40, keys: 1 },
  giftSave: { tries: 2, play: 40, gifts: "save" },
  giftReady: { tries: 2, play: 40, gifts: "ready" },
  giftTaken: { tries: 2, play: 40, gifts: "taken" },
  wdNone: { tries: 2, play: 40 },
  wdRun: { tries: 2, play: 40, out: 180, withdraw: RUN },
  wdLast: { tries: 2, play: 40, out: 180, withdraw: { state: "run", left: 0.4 } },
  wdReady: { tries: 2, play: 40, get out() { return enough(); }, withdraw: { state: READY } },
  wdShort: { tries: 2, play: 40, withdraw: { state: READY } },
  wdDeposit: { tries: 2, play: 40, get out() { return enough(); }, withdraw: { state: READY, needDeposit: true } },
  wdWager: { tries: 2, play: 40, get out() { return enough(); }, withdraw: { state: READY, wagerLeft: 150 } },
} as const satisfies Record<string, Pretend>;

/** a player who has just won `stars` in the room */
export const wonInRoom = (stars: number): Pretend => ({ tries: 2, play: 40, out: stars, withdraw: RUN });

/** the prizes shown when the wheel has none of their kind now */
export const SPARE = [{ videos: 1 }, { videos: 5 }, { videos: 10 }, { tries: 1 }, { tries: 3 }, { discount: 50 }, { discount: 25, coupon: true }, {}] as const;
export const DECK_VIDEOS = 5;
export const SALE_PERCENT = 50;
/** the days of «ДНИ ПОДРЯД» shown one by one, and the first one of the next round */
export const WEEK = [1, 2, 3, 4, 5, 6, 7] as const;
export const NEXT_WEEK = 8;
