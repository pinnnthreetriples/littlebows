// Generated, do not edit: the server's answers, described in src/shop_bot/services/games/shapes. To renew it after a change there:
// UPDATE_SERVER_SCHEMA=1 uv run pytest tests/webapp/test_server_schema.py, then npm run types:server here (AGENTS.md, «The Mini App»).

export type GiftKind = "super" | "full";
export type GiftState = "save" | "ready" | "taken";
export type ReelsKind = "empty" | "stars" | "videos" | "tries" | "discount" | "coupon";

/**
 * The invoice of POST /api/tries/buy and /api/wallet/topup (webapp/api_pay.py).
 */
export interface Bill {
  /**
   * The link to pay. "": what was bought is here (a promo code took the whole price off,
   * or the game's own stars paid for it).
   */
  url: string;
  /**
   * Its number, which the state's `settled` tells once it is paid and given; none when
   * there is nothing to pay (`url` is "").
   */
  id?: number;
  /**
   * Only for tries: the way to pay asked for.
   */
  method?: string;
}
/**
 * POST /api/play/chest: the player's choice of the three chests.
 */
export interface ChestAnswer {
  /**
   * "one" (a chest for free, another one for tries or none), "all" (the three: one free, two for
   * tries), "sell" (a key), "late" (time ran out).
   */
  outcome: "one" | "all" | "sell" | "late";
  /**
   * The free one.
   */
  chest: number | null;
  /**
   * The chests that are his so far.
   */
  taken: number[];
  keys: number;
  /**
   * The balance now.
   */
  tries: number;
  /**
   * Read by a page opened before the prices were in tries.
   */
  stars_balance: number;
  /**
   * The chests left after the first choice (services/games/chest_rest.py): "held" while they are offered,
   * "taken" once all are bought, "gone" once declined or over; null: none left.
   */
  rest: ("held" | "taken" | "gone") | null;
  /**
   * Not after «rest» and «skip».
   */
  offer?: ServerOffer | null;
}
/**
 * The player's own discount (services/game_discount_offer.py `offer_json`): the one the next
 * purchase gets, the newbie's or one won in a game: the biggest, of equal ones the one that ends
 * first.
 */
export interface ServerOffer {
  percent: number;
  /**
   * Seconds from the answer.
   */
  left: number;
  /**
   * What it is for ("video": the regular videos).
   */
  scope: string;
  /**
   * Opens the bot on its videos ("": the bot's name was not known).
   */
  videos_url: string;
  /**
   * Only a discount won in a game.
   */
  won?: boolean;
  /**
   * Only a discount won in a game: its counts with their prices ([]: the bot's name was not known).
   */
  options?: ServerOfferOption[];
  /**
   * Only a discount won in a game; null: the pushed count cannot be bought.
   */
  tip?: ServerOfferTip | null;
  /**
   * Only the newbie's discount (services/newbie_offer.py `offer_json`), which has no `options`: the shop's
   * price of one video in stars before the discount (0: Stars do not pay).
   */
  video_stars?: number;
}
/**
 * A count of videos to buy with the won discount.
 */
export interface ServerOfferOption {
  count: number;
  /**
   * The price with the discount: "300⭐", or "$2.99" where Stars do not pay.
   */
  price: string;
  /**
   * The price before the discount: "400⭐", or "$3.99" where Stars do not pay.
   */
  was: string;
  /**
   * The count the offer pushes.
   */
  hot: boolean;
  /**
   * Opens the bot on the payment screen of this count.
   */
  url: string;
}
/**
 * What the discount saves, as the bot's own screen says it: on one video, on the pushed count of
 * them, and that count.
 */
export interface ServerOfferTip {
  one: string;
  many: string;
  count: string;
}
/**
 * The three closed chests of one won video (services/games/chests.py): the server says nothing of
 * what they hold.
 */
export interface Chests {
  count: number;
  /**
   * Of the two others, in tries: the first one is free (services/games/video_price.py).
   */
  price: number;
  /**
   * The seconds to choose.
   */
  left: number;
  /**
   * Only while the owner's switch «Предпоказ видео» is on (services/games/peek.py): the addresses of the
   * blurred pieces of the videos the chests hold, in order, "" for a video without one.
   */
  peeks?: string[];
}
/**
 * POST /api/play/choose: the player's choice for a deck (services/games/deck.py).
 */
export interface DeckAnswer {
  /**
   * The balance now.
   */
  keys: number;
  sold: number;
  kept: number;
}
/**
 * POST /api/gift: the gift is given once, a repeat answers the same.
 */
export interface GiftTaken {
  gifts: ServerGifts;
}
export interface ServerGifts {
  spent: number;
  /**
   * A gift the owner has not set up is not here.
   */
  items: ServerGift[];
}
/**
 * A gift for the stars spent in the games (services/games/gifts.py).
 */
export interface ServerGift {
  kind: GiftKind;
  /**
   * In stars.
   */
  goal: number;
  /**
   * The videos of "super", else 0.
   */
  count: number;
  state: GiftState;
  /**
   * The archive's link once "full" is taken.
   */
  url: string | null;
}
/**
 * A line of the player's history (services/games/history.py).
 */
export interface HistoryItem {
  /**
   * Unique in the history.
   */
  id: string;
  kind: string;
  /**
   * Stars, videos, keys, tries or percent; negative when spent.
   */
  amount: number;
  /**
   * ISO, UTC, with "Z".
   */
  at: string;
  /**
   * Only a gift of the days in a row: not won.
   */
  gift?: boolean;
}
/**
 * GET /api/wallet/history, newest first.
 */
export interface HistoryPage {
  items: HistoryItem[];
  /**
   * The cursor of the page after it, sent back as it came; null: there is no more.
   */
  next: string | null;
}
/**
 * POST /api/play, POST /api/reels/spin, the `waits` of GET /api/reels, and GET /api/plays/last
 * (null: there is none to show again, or the play asked for by `?play=<id>` is over,
 * services/games/unseen.py; without the new game's fields once the owner has switched the game off:
 * view.py `play_json`).
 */
export interface Play {
  play_id: number;
  /**
   * null: a spin of «Барабаны», whose prizes are its own.
   */
  prize_id: number | null;
  game_id: number;
  tier_id: number | null;
  order_id: number | null;
  videos: number;
  /**
   * The tries the prize added; `tries` is the balance now.
   */
  won_tries: number;
  /**
   * The percent off regular videos the prize gave; 0: none.
   */
  discount: number;
  /**
   * The discount came as the 24-hour coupon (the sector's own kind, or the chests could not be offered).
   */
  coupon: boolean;
  /**
   * Only a «Скидка» sector's chests while they are offered (services/games/sale.py).
   */
  sale?: Sale;
  product_name: string;
  price_cents: number;
  /**
   * The videos' shop price in stars (0: none, the dollars are shown).
   */
  price_stars: number;
  free: boolean;
  tries: number;
  rarity: number;
  params: PlayParams;
  /**
   * The place in the tier's `sectors` of what was won; null: «Барабаны», or a prize edited away since.
   */
  sector: number | null;
  stars_balance: number;
  /**
   * The keys the player has now, a gift's key too.
   */
  keys: number;
  /**
   * The stars spent on plays in all, this one too (services/games/gifts.py).
   */
  gifts_spent: number;
  /**
   * Only while the videos wait for the player's choice (services/games/hold.py).
   */
  held?: boolean;
  /**
   * Only a held deck.
   */
  cards?: PlayCard[];
  /**
   * Only a spin of «Барабаны» (GET /api/plays/last may return one).
   */
  reels?: PlayReels;
  /**
   * Only the answer to a spin of «Барабаны» that won stars (webapp/api_reels.py).
   */
  withdraw?: ServerWithdraw;
  /**
   * Only one held video, given as three closed chests instead of the cards.
   */
  chests?: Chests;
  /**
   * The bonus tries the days in a row gave with the play; 0: none.
   */
  streak_bonus: number;
  /**
   * The gift of the daily streak that came with the play.
   */
  streak_gift: ServerStreakGift | null;
  /**
   * The days in a row the gift is for; 0: no gift.
   */
  streak_days: number;
  /**
   * The player's discount after a play that won one (or ended the newbie's scenario); null after any
   * other play.
   */
  offer: ServerOffer | null;
}
/**
 * The three chests of a «Скидка» sector (services/games/sale.py): with the play, and as the answer
 * of POST /api/play/sale.
 */
export interface Sale {
  /**
   * Off the price of a video.
   */
  percent: number;
  /**
   * The price of a video in tries (services/games/video_price.py).
   */
  price: number;
  /**
   * What a video costs here: `price` with `percent` off.
   */
  unit: number;
  /**
   * "held" while all three are offered, "rest" after one was bought (the others are), "done" once over.
   */
  state: "held" | "rest" | "done";
  /**
   * The one bought last.
   */
  chest: number | null;
  /**
   * How many are bought.
   */
  bought: number;
  /**
   * The chests bought so far (any one, in any order).
   */
  taken: number[];
  /**
   * Only with the play.
   */
  count?: number;
  /**
   * Only with the play: the blurred pieces in the chests' order ("" once bought, or without one).
   */
  peeks?: string[];
  /**
   * Only in the answer to the player's choice: the balance now.
   */
  tries?: number;
}
/**
 * How the game shows the prize drawn: each kind of game has its own.
 */
export interface PlayParams {
  /**
   * Only the wheel (services/games/play.py): the prize's place in the tier's `prizes`.
   */
  segment?: number;
  /**
   * Only «Сапёр» (services/games/sapper.py): the sectors the hats show, in order (the last of a bomb
   * is its «Пусто»).
   */
  reveal?: number[];
  /**
   * Only «Сапёр»: nothing is won.
   */
  bomb?: boolean;
}
/**
 * A card of a held deck: one video.
 */
export interface PlayCard {
  id: number;
  name: string;
  /**
   * The address of the video's blurred piece (a frame sheet the bot cut from it; games/chest/peek.ts);
   * null: none.
   */
  peek: string | null;
}
/**
 * What a spin of «Барабаны» showed (services/games/reels/view.py).
 */
export interface PlayReels {
  /**
   * 4 rows of 4 symbols, top to bottom.
   */
  grid: string[][];
  lines: ReelLine[];
  kind: ReelsKind;
  amount: number;
  /**
   * By a bought try.
   */
  paid: boolean;
  ticket: "free" | "bonus" | "bought";
  /**
   * Its share of the stars paid for the pack; 0: a try nobody paid for with money.
   */
  cost: number;
  gears: ReelGears;
  /**
   * POST /api/reels/spin only. Independent previews for the reels, empty to clear them.
   */
  tease_peeks?: string[];
}
/**
 * A line that won.
 */
export interface ReelLine {
  /**
   * The row on each reel.
   */
  path: number[];
  /**
   * 3 or 4 reels from the first.
   */
  n: number;
}
/**
 * The gears of a spin (services/games/reels/gears.py).
 */
export interface ReelGears {
  /**
   * A round of them comes after this spin.
   */
  offered: boolean;
  /**
   * Caught in the round this spin used; null: it used none.
   */
  used: number | null;
  /**
   * They brought the prize.
   */
  added: boolean;
  /**
   * How many spins at least until a round may be offered; null but in the answers of «Барабаны»
   * themselves (webapp/api_reels.py).
   */
  next: number | null;
}
/**
 * The player's withdrawal eligibility (services/games/withdraw.py).
 */
export interface ServerWithdraw {
  /**
   * The owner's setting: the fewest stars that can be withdrawn at once.
   */
  min: number;
  /**
   * The stars that can be withdrawn right now (partial up to the wagering cap if >= min, else 0).
   */
  available: number;
  /**
   * A top-up is asked of the player first (antifraud.py).
   */
  need_deposit: boolean;
  /**
   * The stars still to be played before the minimum withdrawal is unlocked (antifraud.py).
   */
  wager_left: number;
  /**
   * Exact bought tries still to play before the minimum withdrawal is unlocked (antifraud.py).
   */
  wager_tries: number;
  /**
   * The stars asked for and not sent yet.
   */
  pending: number;
}
/**
 * A gift of the days in a row (services/games/streak.py).
 */
export interface ServerStreakGift {
  kind: "try" | "key" | "coupon" | "stars";
  /**
   * Tries, keys, percent or stars.
   */
  amount: number;
  /**
   * Only a coupon burns: the seconds it has.
   */
  left?: number;
}
/**
 * What a prize and a sector of the wheel have in common.
 */
export interface PrizeLook {
  videos: number;
  /**
   * How many tries it adds (then `videos` is 0).
   */
  tries: number;
  /**
   * The percent off regular videos it gives; 0: none.
   */
  discount: number;
  /**
   * The discount comes as the 24-hour coupon, not as the three chests of the sale
   * (services/games/sale.py).
   */
  coupon: boolean;
  /**
   * The owner's own name in the player's language, else «Пусто», «N видео» and the like.
   */
  name: string;
  /**
   * 0 for tries.
   */
  price_cents: number;
  /**
   * 0..1.
   */
  chance: number;
  /**
   * 0..3.
   */
  rarity: number;
}
/**
 * POST /api/room/spin (services/games/room.py).
 */
export interface RoomSpin {
  spin_id: number;
  prize_id: number;
  /**
   * The sector's place on the wheel.
   */
  index: number;
  /**
   * What the spin paid when it was made.
   */
  stars: number;
  keys: number;
  stars_balance: number;
  withdraw: ServerWithdraw;
}
export interface ServerGame {
  id: number;
  kind: string;
  title: string;
  /**
   * One free try a day for all the games.
   */
  free_available: boolean;
  /**
   * Seconds to 00:00 shop time.
   */
  free_resets_in: number;
  tiers: ServerTier[];
}
export interface ServerTier {
  id: number;
  level: number;
  title: string;
  /**
   * Those that can be drawn; a play's `params.segment` is a place in this list.
   */
  prizes: ServerPrize[];
  /**
   * A play's `sector` is a place in this list.
   */
  sectors: ServerSector[];
}
/**
 * A prize that can be drawn; its other fields are described in PrizeLook.
 */
export interface ServerPrize {
  videos: number;
  tries: number;
  discount: number;
  coupon: boolean;
  name: string;
  price_cents: number;
  chance: number;
  rarity: number;
  id: number;
}
/**
 * A sector of the wheel: the prizes that give the same. Its `chance` is their sum, its `name` and
 * `rarity` the first one's; the fields are described in PrizeLook.
 */
export interface ServerSector {
  videos: number;
  tries: number;
  discount: number;
  coupon: boolean;
  name: string;
  price_cents: number;
  chance: number;
  rarity: number;
  index: number;
  /**
   * Every prize of the tier is in one of the sectors, an undrawable one with chance 0.
   */
  prize_ids: number[];
}
/**
 * A pack of tries at what this player is asked for it.
 */
export interface ServerPack {
  count: number;
  cents: number;
  stars: number;
  /**
   * What as many single tries cost.
   */
  was_stars: number;
  /**
   * The price in the stars of the player's account: no code or discount of his takes off it.
   */
  wallet_stars: number;
}
/**
 * GET /api/reels (webapp/api_reels.py). Closed to the player, it tells only `waits`, `choice_seconds`
 * and `last`.
 */
export interface ServerReels {
  open: boolean;
  prizes: ServerReelsPrize[];
  /**
   * How long a won video waits for the choice on the screen.
   */
  choice_seconds: number;
  /**
   * The spins whose videos or chests wait for the player's answer, oldest first.
   */
  waits: Play[];
  gears: ServerReelsRound | null;
  /**
   * How many spins at least until a round may be offered (1: the next one may bring it); null: the
   * gears are switched off, or the reels closed.
   */
  gears_next: number | null;
  /**
   * The request_id of the player's newest spin; null: none yet.
   */
  last: string | null;
  /**
   * Up to three ready preview addresses for the first three reels. Omitted when none are available or previews are off.
   */
  tease_peeks?: string[];
}
/**
 * What can be won, by which line, and how often (services/games/reels/view.py).
 */
export interface ServerReelsPrize {
  /**
   * Never "empty": it is left out of the list.
   */
  kind: ReelsKind;
  amount: number;
  /**
   * By the server's own name (services/reels/map.ts draws it).
   */
  symbol: string;
  /**
   * 3 or 4 alike from the first reel.
   */
  length: number;
  /**
   * On how many lines.
   */
  rows: number;
  /**
   * The chance with a free or won ticket, 0 to 1.
   */
  free: number;
  /**
   * The chance with a bought one, 0 to 1.
   */
  bought: number;
}
/**
 * A round of «Лови шестерёнки» offered and not used yet (services/games/reels/gears.py).
 */
export interface ServerReelsRound {
  /**
   * The play it came after.
   */
  round: number;
  /**
   * The gears in it.
   */
  all: number;
  /**
   * The percent points each caught one adds.
   */
  step: number;
  /**
   * True while the round still belongs to the player and is unused, but temporary closures
   * suspended gears; omitted when active.
   */
  paused?: boolean;
}
/**
 * The bot's message that the free try is back.
 */
export interface ServerReminder {
  /**
   * The player wants it.
   */
  on: boolean;
  /**
   * The owner has it on.
   */
  enabled: boolean;
}
export interface ServerRoom {
  /**
   * The star wheel's sectors in order; the owner edits them (services/games/room.py).
   */
  prizes: ServerRoomPrize[];
}
export interface ServerRoomPrize {
  id: number;
  stars: number;
}
/**
 * GET /api/state while the game is open to the player. Once the owner has switched it off, a page still
 * open gets an answer without the fields of the new game (view.py `_new_game_json`), the three
 * `reels…` and `sectors`: the game keeps its fallbacks for them.
 */
export interface ServerState {
  games: ServerGame[];
  /**
   * The day's free try as in `games`, which is empty when «Барабаны» alone are open.
   */
  free_available: boolean;
  free_resets_in: number;
  tries: ServerTries;
  reminder: ServerReminder;
  keys: number;
  /**
   * The sum of the two accounts of `wallet`. An answer that tells `stars_balance` alone is split by the
   * same rule the server keeps (services/game/wallet.ts `setTotal`).
   */
  stars: number;
  wallet: ServerWallet;
  /**
   * The stars won so far, in the room and in «Барабаны».
   */
  won_total: number;
  room: ServerRoom;
  /**
   * What a play costs in game stars.
   */
  spin_price: number;
  /**
   * null: the top-up is closed (the bot's setting `game_topup_enabled`), the stars are only won and
   * taken out.
   */
  topup: ServerTopup | null;
  withdraw: ServerWithdraw;
  /**
   * «Барабаны» are open to the player (webapp/api_reels.py).
   */
  reels: boolean;
  /**
   * They are closed to the players: this admin alone sees them.
   */
  reels_preview: boolean;
  /**
   * A prize of theirs waits for the player's answer, closed or not.
   */
  reels_waits: boolean;
  /**
   * The gifts for the stars spent.
   */
  gifts: ServerGifts;
  /**
   * The player's own discount while it lasts.
   */
  offer: ServerOffer | null;
  /**
   * The latest wins of other players, newest first (the home's ticker); [] when there are too few.
   */
  wins_feed: ServerWin[];
  /**
   * The player's last invoices that are paid and given, newest first (the page waits for its own).
   */
  settled: number[];
  /**
   * The player's first name in the bot ("": there is none).
   */
  name: string;
  /**
   * The player's language in the bot.
   */
  lang: string;
  /**
   * The editor's switch: the player is the owner.
   */
  admin: boolean;
  /**
   * The server takes the game's error reports (SENTRY_GAME_DSN set; services/errors.ts).
   */
  reports: boolean;
  /**
   * The server takes the game's analytics events (POSTHOG_KEY set; services/events.ts).
   */
  events: boolean;
  /**
   * Only in a browser on the site.
   */
  telegram_only?: TelegramOnly;
}
export interface ServerTries {
  /**
   * Tries left: won and bought together.
   */
  balance: number;
  price_cents: number;
  price_stars: number;
  packs: ServerPack[];
  /**
   * The ways to pay with money that are on, in the order the page offers them.
   */
  methods: string[];
  /**
   * The stars of `wallet` pay for a pack too, at its `wallet_stars`: the first way the page offers
   * (services/games/tries_for_stars.py; the owner's switch; never on the site).
   */
  account: boolean;
}
/**
 * The two accounts of the player's stars (owner 2026-12-19). A pack of tries is bought from both
 * together, those only to play with first.
 */
export interface ServerWallet {
  /**
   * Topped up and free stars of old: they play, never staked or taken out.
   */
  play: number;
  /**
   * Won in the games or given by them: eligible for withdrawal (services/games/withdraw.py).
   */
  out: number;
}
/**
 * The stars that can be bought (services/games/wallet.py).
 */
export interface ServerTopup {
  packs: number[];
  /**
   * The bounds of one's own amount.
   */
  min: number;
  max: number;
}
/**
 * One line of the winners feed (services/games/wins_feed.py).
 */
export interface ServerWin {
  /**
   * Masked by the server ("А***", or empty).
   */
  who: string;
  kind: "videos" | "tries" | "discount" | "stars" | "keys";
  /**
   * The amount of `kind`.
   */
  n: number;
}
/**
 * The game opened on the site only shows itself: it is played in Telegram (webapp/site_gate.py).
 */
export interface TelegramOnly {
  /**
   * The bot's link ("": its name was not known).
   */
  url: string;
  support_url: string;
}
/**
 * Status of one withdrawal request (`GET /api/withdraw?request_id=...`).
 */
export interface WithdrawStatus {
  status: "none" | "new" | "sent" | "rejected";
  /**
   * Stars of that request (0 when status == "none").
   */
  amount: number;
  stars_balance: number;
  stars_out: number;
  withdraw: ServerWithdraw;
}
/**
 * POST /api/withdraw: the eligible won/given stars are taken out, the rest stay; a repeat
 * answers the same.
 */
export interface Withdrawn {
  amount: number;
  stars_balance: number;
  /**
   * Exact won-stars balance remaining after the withdrawal.
   */
  stars_out: number;
  withdraw: ServerWithdraw;
}
