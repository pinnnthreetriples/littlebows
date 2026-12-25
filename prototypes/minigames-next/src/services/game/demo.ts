// The demo world (old game's demo values): a made-up player and what he has, as the address asks for them (`?demo&play=100&keys=1…`).
// What his plays, choices and payments do to these numbers is in madeUp.ts. The bot's build has no demo at all (api.ts `DEMO`).
import { prizeOf } from "../../design/catalog";
import { ApiError, DEMO, dev, type Chests, type GiftKind, type HistoryItem, type HistoryPage, type Play, type ServerGift, type ServerGifts, type ServerPack, type ServerWin, type WithdrawState } from "../api";
import { t } from "../i18n";
import { DAY, setFreeEnd, setGifts, setWithdraw, type Withdraw } from "./numbers";
import { clock, setOffer, type Offer } from "./offer";
import { emit, setCounts, setWallet, wallet } from "./wallet";
import { setWheels, type Sector } from "./wheel";

/** the demo's discount: ?disc=25 (any percent), ?disct=5 seconds left (else 23:59:41); without ?disc none, as a player
 * has none until it is won (owner 2026-12-18: «скидка должна появляться только тогда, когда она реально выпала»); a
 * discount won on the demo's wheel lasts DEMO_HOURS */
const DEMO_OFFER = { pct: 0, left: 86381 };
/** the demo's price of a video in stars (the server's default `video_price_stars`) */
export const DEMO_VIDEO_STARS = 80;
export const DEMO_HOURS = 24;
function demoOffer(): Offer | null {
  const pct = Number(dev("disc") ?? DEMO_OFFER.pct);
  return pct > 0 ? { pct, end: clock() + Number(dev("disct") ?? DEMO_OFFER.left), scope: "video", unit: DEMO_VIDEO_STARS } : null;
}
/** the packs of the bot (services/games/tries.py PACKS) at its first price */
export const DEMO_PACKS: ServerPack[] = [[1, 25], [5, 115], [10, 220], [25, 525], [50, 1000], [100, 1800]].map(([count, stars]) => ({ count, cents: stars * 2, stars, was_stars: count * 25, wallet_stars: stars }));
function demoSectors(): Sector[] {
  const set: Parameters<typeof prizeOf>[0][] = [
    { videos: 1 }, { tries: 3 }, { discount: 25 }, {}, { videos: 5 }, { tries: 1 }, { discount: 50 }, { videos: 10 },
  ];
  const n = Math.max(4, Math.min(12, Number(dev("n")) || 8)), coupon = dev("coupon") !== null;
  const out: Sector[] = [];
  for (let i = 0; i < n; i++) {
    const p = set[i % set.length];
    out.push({ prize: { ...prizeOf({ ...p, coupon, rarity: p.discount ? (p.discount >= 50 ? 2 : 1) : p.tries ? (p.tries >= 3 ? 1 : 0) : 0 }), priceCents: (p.videos ?? 0) * 399 }, ids: [i + 1] });
  }
  return out;
}
// the demo's room: 100, 20, 5 and an empty one; `&room=100,500,…` puts other sectors there
const DEMO_ROOM = [100, 0, 5, 20];

/** the demo player's numbers, as the address asks for them */
export function demoNumbers(): void {
  // the stars are to be taken out (&out=); &play= (or &bal=): those left to play with, which only an old player has
  const play = Number(dev("play") ?? dev("bal") ?? 0), out = Number(dev("out") ?? (play > 0 || dev("bal") !== null ? 0 : 15));
  setWallet({
    tries: Number(dev("tr") ?? 2), stars: play + out, play, out, keys: Number(dev("keys") ?? 0), won: 340,
    free: dev("free") !== "0", price: 25,
  });
  // no free try (?free=0): the next one comes in ?freeIn seconds (3 h 12 min 45 s by default; ?freeIn=tomorrow: the server gave no time)
  setFreeEnd(dev("free") === "0" && dev("freeIn") !== "tomorrow" ? clock() + Number(dev("freeIn") ?? 11565) : null);
  setOffer(demoOffer());
  setWithdraw(demoWithdraw());
  setGifts(demoGifts());
}
/** The wheels and the player at the start. */
export function demoWorld(): void {
  setWheels(demoSectors(), (dev("room")?.split(",").map(Number) ?? DEMO_ROOM).map((s) => prizeOf({ stars: s })));
  demoNumbers();
}
/** The demo's checks set the keys (the home's slide wakes or falls asleep); nothing outside the demo. */
export function demoKeys(n: number): void {
  if (!DEMO) return;
  setCounts({ keys: n });
  emit();
}

/** The demo's winners feed: the same shape the server sends, so the ticker takes both the same way. */
export const DEMO_FEED: ServerWin[] = [
  { who: "Д***", kind: "videos", n: 3 }, { who: "Л***", kind: "discount", n: 50 }, { who: "М***", kind: "videos", n: 2 }, { who: "А***", kind: "tries", n: 3 },
  { who: "", kind: "keys", n: 1 }, { who: "И***", kind: "videos", n: 10 }, { who: "О***", kind: "stars", n: 20 },
];

export function demoHeld(n: number): Play {
  const cards = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: t("deck.video", { n: i + 1 }) }));
  return { play_id: 1, prize_id: 0, order_id: null, videos: n, won_tries: 0, discount: 0, sector: null, stars_balance: wallet.stars, held: true, cards } as unknown as Play;
}
/** `price`: two videos of three tries (the bot's default `video_price_tries`) */
export const DEMO_CHESTS: Chests = { count: 3, price: 6, left: 900 };
const demoTrio = (): boolean => dev("trio") !== null && sessionStorage.getItem("lbDemoTrioDone") !== "1";
/** The deck left undecided (deck.ts `checkHeld`). */
export function demoDeck(): Play | null {
  // ?demo&held=N: a held deck of N videos (to try a reload in the middle of the deck without the server)
  const n = Number(dev("held") ?? 0);
  let held = n > 0 && localStorage.getItem("lbDemoHeldDone") !== "1" ? demoHeld(n) : null;
  // ?demo&trio=1: the three chests of a won video wait (they open at the start, as after a reload)
  if (!held && demoTrio()) held = { ...demoHeld(1), cards: [], chests: DEMO_CHESTS };
  return held;
}

// demo: ?fail=<text> makes purchases refuse with that text, as the server would (to see the refusal in the sheets)
export const demoRefuse = () => {
  const f = dev("fail");
  if (f !== null) throw new ApiError(f || "refused", "refused", 400);
};

/** The demo's gifts: &gift=<stars spent>, &gifttaken=super,full, &gifthide=super,full (not set up by the owner),
 *  &gifterr=1 (the hand-out is refused), &giftslow=1 (its answer comes late) */
export const DEMO_GIFTS = { super: 1000, full: 3000, count: 50, url: "https://example.com/", slow: 2500 };
function demoGifts(): ServerGifts {
  const spent = Number(dev("gift") ?? 0), has = (key: string, k: GiftKind): boolean => (dev(key) ?? "").split(",").includes(k);
  const items = (["super", "full"] as const).filter((k) => !has("gifthide", k)).map((kind): ServerGift => {
    const goal = DEMO_GIFTS[kind], taken = has("gifttaken", kind);
    return { kind, goal, count: kind === "super" ? DEMO_GIFTS.count : 0, state: taken ? "taken" : spent >= goal ? "ready" : "save", url: taken && kind === "full" ? DEMO_GIFTS.url : null };
  });
  return { spent, items };
}
/** the demo's window: &wd=none|run|ready, &wdleft=<days left>, &wdask=1 (the last day's window on the home), &wddep=1 (no top-up yet),
 *  &wdwag=<stars left to play>, &wdpend=<stars asked for> */
const DEMO_WD = { days: 21, min: 500, left: 14 };
function demoWithdraw(): Withdraw {
  const st = dev("wd");
  const state: WithdrawState = st === "run" || st === "ready" ? st : "none";
  const left = state === "run" ? Number(dev("wdleft") ?? DEMO_WD.left) * DAY : 0;
  return { state, end: clock() + left, days: DEMO_WD.days, min: DEMO_WD.min, ask: state === "ready" && dev("wdask") === "1", needDeposit: dev("wddep") === "1", wagerLeft: Math.max(0, Number(dev("wdwag") ?? 0)), pending: Math.max(0, Number(dev("wdpend") ?? 0)) };
}

/** The demo's moves of this page (a withdrawal), newest first: the history shows them over its own rows. */
const demoMoves: HistoryItem[] = [];
export function demoMoved(n: number): void {
  demoMoves.unshift({ id: `wd${demoMoves.length}`, kind: "withdraw", amount: -n, at: new Date().toISOString() });
}

const AGO: [string, number, number][] = [["chests", -120, 30], ["topup", 100, 40], ["won_tries", 3, 94], ["spin", -25, 95], ["win", 60, 96], ["won_video", 2, 380], ["won_key", 1, 385], ["spin", -25, 400], ["won_discount", 25, 1290], ["spin", -25, 1300], ["topup", 250, 2900], ["win", 30, 4300], ["spin", -25, 8700]];
/** A page of the ledger. */
export function demoHistory(): HistoryPage {
  if (dev("empty") !== null) return { items: [], next: null };
  if (dev("histerr") === "1") throw new ApiError("network", "network"); // the history that did not come
  const now = Date.now();
  return { items: [...demoMoves, ...AGO.map(([kind, amount, m], i) => ({ id: String(i + 1), kind, amount, at: new Date(now - m * 60_000).toISOString() }))], next: null };
}
/** A picture in the photo's place for the demo's checks (`&photo=1`): two colours and a disc. */
export async function demoPhoto(): Promise<ImageBitmap | null> {
  if (dev("photo") === null) return null;
  const c = new OffscreenCanvas(DEMO_PHOTO, DEMO_PHOTO), g = c.getContext("2d")!;
  g.fillStyle = "teal";
  g.fillRect(0, 0, DEMO_PHOTO, DEMO_PHOTO);
  g.fillStyle = "gold";
  g.beginPath();
  g.arc(DEMO_PHOTO / 2, DEMO_PHOTO / 2, DEMO_PHOTO / 4, 0, Math.PI * 2);
  g.fill();
  return createImageBitmap(c);
}
const DEMO_PHOTO = 160;
