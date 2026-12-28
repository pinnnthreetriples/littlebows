// The owner's calls (/api/admin/*): the same sign-in header, timeout and errors as api.ts `call`, which already knows every method.
// Here: the paths, the rules of a prize and what to tell the owner about a failed call. In the demo a transport can stand in for the server.
import { ApiError, call } from "./api";
import type { Scenario } from "./scenarios";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Transport = <T>(method: Method, path: string, body?: unknown) => Promise<T>;

export const ROOM_PATH = "/api/admin/room";
export const EDITOR_PATH = "/api/admin/editor";
export const PRIZES_PATH = "/api/admin/prizes";
export const PAYOUT_PATH = "/api/admin/payout";
export const GAMES_PATH = "/api/admin/games";
export const SETTINGS_PATH = "/api/admin/settings";
export const SCENARIOS_PATH = "/api/admin/scenarios";
export const PEEKS_PATH = "/api/admin/peeks";
export const DELETER_PATH = "/api/admin/deleter";
export const ECONOMY_PATH = "/api/admin/economy";
export const SET_PATH = "/api/admin/set";

let transport: Transport | null = null;
/** Demo only: answers instead of the server. */
export const useTransport = (next: Transport | null): void => {
  transport = next;
};

/** One call: resolves to the server's JSON; rejects with an ApiError carrying `status` and the server's own words. */
export function admin<T>(method: Method, path: string, body?: unknown, timeoutMs?: number): Promise<T> {
  return transport ? transport<T>(method, path, body) : call<T>(path, body, method, timeoutMs);
}

/** The owner is told the server's own words (its refusals are in Russian), or that there is no connection. */
export { wording } from "./api";

/** 401 and 403 are «not the owner». */
export const notOwner = (e: unknown): boolean => e instanceof ApiError && (e.status === 401 || e.status === 403);

export type PrizeKind = "videos" | "tries" | "discount" | "coupon" | "empty";
/** The kinds of a prize: exactly one is on. `def` is the amount a prize gets when it is switched to this kind. «Скидка» gives
 *  three chests with the percent off at once, «Купон» the same percent as a 24-hour coupon (both are the server's `discount`). */
export const PRIZE_KINDS: Record<PrizeKind, { def: number; max: number }> = {
  videos: { def: 1, max: 100 },
  tries: { def: 1, max: 100 },
  discount: { def: 10, max: 90 },
  coupon: { def: 10, max: 90 },
  empty: { def: 0, max: 0 },
};
export const WEIGHT = { min: 1, max: 100 };
export const PAID_WEIGHT = { min: 0, max: 1000 };
export const PRIZE_TITLE_MAX = 40;
/** What «+ ПРИЗ» creates. */
export const NEW_PRIZE = { videos: 1, weight: 10 };
/** What «+ СЕКТОР» creates. */
export const NEW_SECTOR = { stars: 10, weight: 10 };

export interface Prize {
  id: number;
  videos: number;
  tries: number;
  discount: number;
  /** the discount comes as the 24-hour coupon, not as the chests */
  coupon: boolean;
  weight: number;
  paid_weight: number;
  /** false: the archive has too few videos to pay it out, so the players' wheel hides it */
  active: boolean;
  title?: string | null;
}
export interface Pool {
  prizes: Prize[];
  sectors_max: number;
  min_sectors: number;
  /** videos one try gives on average: a free one, a bought one, a free one with the tries it wins (null: `endless`) */
  average: number;
  paid_average: number;
  per_free_try: number | null;
  tries_per_play: number;
  endless: boolean;
  /** videos in the archive, and whether they are enough for the players to see the wheel */
  stock: number;
  playable: boolean;
  payout: Payout;
}
export type PayoutPreset = "hard" | "balance" | "generous";
/** What the paid wheel gives now (services/games/payout.py): `rtp`, the stars a bought try gives back per star
 *  (null: the won tries never end); `hit`, the share of bought tries that win anything; both 0…1. The
 *  presets and the ranges are percents: [the return, the hit rate], [least, most]. */
export interface Payout {
  rtp: number | null; hit: number; preset: PayoutPreset | null;
  presets: Record<PayoutPreset, [number, number]>; ranges: { rtp: [number, number]; hit: [number, number] };
  stoploss: Stoploss;
  /** a player's first `plays` bought plays draw «1 видео» and «+1 попытка» with their weight × `boost` / 100 (0 plays: off) */
  first: { plays: number; boost: number; plays_max: number; boost_range: [number, number] };
}
/** The weekly correction of the paid wheel (services/games/stoploss.py): its switch; the `factor` the videos' weights for bought
 *  tries are multiplied by now (1: as set); the last recounts, newest first (`fact`: the stars really given back per star spent
 *  in that week, null: nothing was spent; `target`: what the wheel was set to give). Weeks with fewer than `min_plays` bought
 *  plays are not judged. */
export interface Stoploss {
  enabled: boolean; factor: number; min_plays: number; days: number;
  last: { at: string; plays: number; spent: number; paid_out: number; fact: number | null; target: number; factor: number }[];
}
export interface GameInfo {
  id: number;
  kind: string;
  enabled: boolean;
  week_plays: number;
  week_videos: number;
}
export const LIMITS = ["week_video_cap", "day_bonus_cap", "week_video_budget"] as const;
export type Limit = (typeof LIMITS)[number];
export interface Settings {
  tries: { price_stars: number; price_cents: number };
  reminder_enabled: boolean;
  reminder_hour: number;
  streak_enabled: boolean;
  /** «Сапёр» is open to the players (the owner sees it always) */
  sapper_enabled: boolean;
  limits: Record<Limit, number>;
}
export const CAP_MAX = 10_000;
export const CENTS_MAX = 10_000_000;
export const HOUR_MAX = 23;
/** Whether this admin is the main one. The others are shown the prices, the gifts and the withdrawal's terms and cannot change them (the server's services/main_only.py);
 *  a server that does not say (an old one, during a deploy) counts as «yes»: it refuses by itself. */
interface Asker {
  main_admin?: boolean;
}
export const setsPrices = (a: Asker): boolean => a.main_admin !== false;
export interface EditorState extends Settings, Asker {
  pool: Pool;
  games: GameInfo[];
  scenarios: Scenario[];
}
/** the most videos «СУПЕР-ПРИЗ» gives (room_editor.py GIFT_VIDEOS_MAX) */
export const GIFT_VIDEOS_MAX = 500;
export interface RoomLimits {
  stars_max: number;
  weight_max: number;
  price_max: number;
  pack_max: number;
  packs_max: number;
  sectors_min: number;
  sectors_max: number;
  withdraw_days_max: number;
  withdraw_min_max: number;
}
export interface RoomState extends Asker {
  sectors: { stars: number; weight: number }[];
  spin_price: number;
  packs: number[];
  withdraw_days: number;
  withdraw_min: number;
  /** the stars a player must have bought in all to win the big sectors, and the biggest sector the others win (0: no limit) */
  top_deposit: number;
  free_cap: number;
  /** the gifts for the stars spent (services/games/gifts.py): the goals (0: no such gift), the videos of «СУПЕР-ПРИЗ», the
   *  tariff whose link «ПОЛНЫЙ ДОСТУП» gives (0: none chosen, the gift is hidden) and the ones to choose from */
  gift_super_stars: number;
  gift_super_videos: number;
  gift_full_stars: number;
  gift_full_tariff: number;
  gift_tariffs: { id: number; name: string }[];
  limits: RoomLimits;
}

/** The plays of one kind of try in the period, and what they gave; `hit`: the share that gave anything (null: no plays). */
export interface EconomyPlays { plays: number; players: number; hit: number | null; video: number; tries: number; discount: number; empty: number }
/** «ДЕНЬГИ»: what the games took and gave in the last `days` days (services/games/economy_report.py). Stars everywhere but
 *  `chest_tries` and the sale's `tries`: the videos of the chests are paid with tries; `return` is won / spent, `cash_out` is taken out / bought (null while there is nothing to divide by). */
export interface EconomyReport {
  days: number;
  /** `account_tries`, `account_stars`: tries bought with won stars and what they took; no money, `bought` is without them */
  money: {
    account_tries: number; account_stars: number;
    bought: number; payers: number; new_payers: number; repeat_payers: number; spent: number; chest_tries: number; won: number;
    return: number | null; taken: number; cash_out: number | null; waiting: number; held: number; held_out: number;
  };
  paid: EconomyPlays;
  free: EconomyPlays;
  room: { spins: number; stars: number; average: number | null };
  discounts: { won: number; used: number };
  /** what the days in a row gave (services/games/streak.py) */
  gifts: { stars: number; tries: number; keys: number; coupons: number; used: number };
  /** the chests of a «Скидка» sector: offered, sold anything, the videos they sold and the tries they took */
  sale: { given: number; sold: number; videos: number; tries: number };
}

export type PeekFilter = "all" | "auto" | "manual" | "missing" | "off";
export interface PeekClip { start: number; end: number; frames?: number }
export interface PeekCounts { total: number; manual: number; auto: number; missing: number; off: number }
export interface PeekLimits {
  max_clips: number; min_clip: number; min_total: number; max_total: number;
  blur_min: number; blur_max: number; blur_default: number; fps: number;
}
export interface PeeksList { filter: PeekFilter; ids: number[]; counts: PeekCounts; limits: PeekLimits }
export interface PeekItem {
  id: number; role: string; state: string; manual: boolean;
  duration: number | null; size: number | null;
  video_url: string | null; strip_url: string | null; peek_url: string | null;
  clips: PeekClip[]; blur: number; frames: number; error: string;
  /** the server still fetches the video, still cuts its piece; why the last cut failed ("": it did not) */
  preparing: boolean; cutting: boolean; cut_error: string;
  /** whether the server lets this admin delete the video from the main channel */
  can_delete?: boolean;
  counts: PeekCounts;
}
export interface PeekDeleteAnswer { deleted: boolean; counts: PeekCounts }

export type DeleterSource = "db" | "env" | "none";
export type DeleterStep = "code" | "password";
export type DeleterChannelCode = "ok" | "no_channel" | "not_in_channel" | "no_rights" | "bad_session" | "error";
export interface DeleterAccount {
  tg_user_id: number;
  username: string;
  name: string;
  phone_mask: string;
  connected_at: string;
  last_error: string;
}
export interface DeleterPending {
  step: DeleterStep;
  phone_mask: string;
  expires_in: number;
}
export interface DeleterChannelStatus {
  ok: boolean;
  code: DeleterChannelCode;
  message: string;
}
export interface DeleterState {
  main_admin: boolean;
  api_ready?: boolean;
  source?: DeleterSource;
  account?: DeleterAccount | null;
  pending?: DeleterPending | null;
  channel_status?: DeleterChannelStatus | null;
}
export interface DeleterStartAnswer {
  step: "code";
  phone_mask: string;
  expires_in: number;
}
export type DeleterVerifyAnswer =
  | { connected: true; account: DeleterAccount; channel_status: DeleterChannelStatus | null }
  | { connected: false; step: "password"; phone_mask: string; expires_in: number };
export interface DeleterCheckAnswer {
  channel_status: DeleterChannelStatus | null;
  account: DeleterAccount | null;
  source: DeleterSource;
}
export interface DeleterDisconnectAnswer {
  ok: boolean;
  source: "env" | "none";
}

/** what a prize gives, without its weights */
type Gives = Pick<Prize, "videos" | "tries" | "discount"> & { coupon?: boolean };
export const kindOf = (p: Gives): PrizeKind => (p.videos ? "videos" : p.tries ? "tries" : p.discount ? (p.coupon ? "coupon" : "discount") : "empty");
/** what a prize of `kind` gives: its videos, tries or percent */
export const amountOf = (p: Gives, kind: PrizeKind): number => (kind === "videos" ? p.videos : kind === "tries" ? p.tries : kind === "empty" ? 0 : p.discount);
/** what a prize gives, as its line says it: «1 видео», «3 попытки», «Скидка 20 %», «Пусто» */
export const GIVES: Record<PrizeKind, string> = { videos: "editor.amtVideos", tries: "editor.amtTries", discount: "editor.amtDiscount", coupon: "editor.amtCoupon", empty: "editor.kindEmpty" };
export const patchFor = (kind: PrizeKind, n: number): { videos: number; tries: number; discount: number; coupon: boolean } => ({
  videos: kind === "videos" ? n : 0,
  tries: kind === "tries" ? n : 0,
  discount: kind === "discount" || kind === "coupon" ? n : 0,
  coupon: kind === "coupon",
});
