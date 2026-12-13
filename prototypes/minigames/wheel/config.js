// The fixed numbers of the wheel page: stage and wheel geometry, the prizes on the sectors and what each one gives,
// and the timing of a spin. Nothing here changes while the page runs.
import { Q, mod } from "../ds/env.js";
import * as live from "../net/live.js";
import { lastWon } from "../net/live.js";

export const W = 390,
  H = 700,
  CX = 195,
  CY = 596;
// ?home=1: the wheel as shown on the home screen, alone, without its pedestal
export const HOME = Q.has("home"); // inside the home screen: no stand until the player enters the game (S.ped)
export const RS = 410,
  RO = 446,
  RB = 420,
  STEP = Math.PI / 4,
  BSTEP = Math.PI / 15;
export const COLORS = ["pink", "cyan", "amber", "violet", "green", "blue"];
// which sector art each of the 8 slots uses
export const COL = [0, 1, 2, 3, 4, 5, 0, 2];
// THE SET OF SECTORS: default = the shop wheel; ?set=reg = the newcomer's wheel (tries, a star try, the chest); ?set=star = the star wheel.
// r = which rig draws the prize (rigs.js). Sectors carry only a rig and a number, never a word.
// Only the star wheel is a page of the real game; the other sets are demos (?demo).
export const SET = (live.DEMO ? Q.get("set") : Q.get("set") === "star" ? "star" : "") || "";
// ?night: the star wheel stands in the secret room (night sky, the pass key instead of the ticket, the way back to the home)
export const NIGHT = Q.has("night");
/** The shop wheel plays on the real server (net/live.js): its sectors are the server's prizes. */
export const REAL = live.ON && !SET;
/** The star wheel of the secret room plays on the real server too: its sectors are the server's (stars n, 0 = empty). */
export const ROOM_REAL = SET === "star" && live.ROOM.length > 0 && live.ROOM.length <= 8;
// a server prize as a sector: its kind, its number and the rig that draws it (the rigs of the shop wheel, by size)
const sector = (p) =>
  p.videos
    ? { kind: "video", num: `×${p.videos}`, r: p.videos >= 10 ? 7 : p.videos >= 5 ? 4 : 0, live: p }
    : p.tries
      ? { kind: "ticket", num: `×${p.tries}`, r: p.tries >= 3 ? 1 : 5, live: p }
      : p.discount
        ? { kind: "discount", num: `${p.discount}%`, r: p.discount >= 50 ? 6 : 2, live: p }
        : { kind: "empty", num: "", r: 3, live: p };
const TK1 = { kind: "ticket", num: "×1", r: 5 },
  MISS = { kind: "empty", num: "", r: 3 },
  CHEST = { kind: "chest", num: "", r: 7 },
  st = (n, r) => ({ kind: "stars", num: String(n), r });
// a server star prize as a sector: the rig by size, as the demo's star wheel does
const star = (p) => (p.stars ? st(p.stars, p.stars >= 100 ? 12 : p.stars >= 50 ? 11 : p.stars >= 10 ? 10 : 9) : MISS);
export const PRIZES = (
  REAL
    ? live.WHEEL.map(sector)
    : ROOM_REAL
      ? live.ROOM.map(star)
      : SET === "reg"
        ? [TK1, MISS, { kind: "ticket", num: "×3", r: 1 }, { kind: "startry", num: "", r: 8 }, TK1, MISS, CHEST, TK1]
        : SET === "star"
          ? [st(100, 12), MISS, st(5, 9), st(20, 10), st(2, 9), CHEST, st(10, 10), st(50, 11)]
          : [
              { kind: "video", num: "×1" },
              { kind: "ticket", num: "×3" },
              { kind: "discount", num: "20%" },
              { kind: "empty", num: "" },
              { kind: "video", num: "×5" },
              { kind: "ticket", num: "×1" },
              { kind: "discount", num: "50%" },
              { kind: "video", num: "×10" },
            ]
).map((p, i) => ({ ...p, r: p.r ?? i }));
export const SLOTS = 8,
  CY0 = 330,
  HUBK = 1.18;
// idle size of the wheel: full width on a phone, larger where the window is wider than the stage (sizeWheel in state.js);
// its centre carries the КРУТИТЬ button, so the hub is drawn larger (HUBK)
export const K_PHONE = 0.43;
export const prizeAt = (i) => mod(i, SLOTS) % PRIZES.length;
export const randomPrize = () => Math.floor(Math.random() * PRIZES.length);

// the prize label art: its box, how far below the rim it sits, and how fast the idle light beams turn
export const LW = 260,
  LH = 270,
  LY = 40,
  WSP = 0.42;
// numbers: radius of their centre, clear gap kept from each divider (px), and the largest pop they get (idle call / win)
export const NUM_R = 198,
  NUM_GAP = 16,
  NUM_POP = 0.14;
// the rim segment sprite and the light wedge sprite
export const SEGW = 540,
  SEGH = 200,
  SEGY = 20,
  WGW = 240;

// Spin = launch (whole wheel) -> cruise at speed (camera comes in, taps add speed) -> exponential decay with a very long
// tail: the last three sectors take about half of the decay. The prize is fixed before the spin; taps never change it.
export const CONTACT = 0.14,
  DECAY = 5.4,
  DECAY_T = 9,
  BASE = 10.5,
  CRUISE = 4.4,
  ZOOM_AT = 0.8,
  BOOST = 2.8,
  BOOST_MAX = 9;

// what a sector gives, as the win window wants it
const VNAME = ["Обычное видео", "Редкий набор", "Эпический набор", "Легендарный набор"];
// a sector of the server's wheel shows what the play won (its own answer), not what the sector says: both are the same content
export const resOf = (p) => {
  const w = p.live?.prize_ids && lastWon(),
    q = w ? sector(playPrize(w)) : p;
  return { ...resOf0(q), pi: q.r, ...(q.live ? liveRes(q.live) : {}) };
};
const playPrize = (w) => ({
  videos: w.videos,
  tries: w.won_tries,
  discount: w.discount,
  rarity: w.rarity,
  name: w.product_name,
  price_cents: w.price_cents,
});
// the server's own word on a prize: its rarity (its rank among all the wheel's prizes), and for videos their name and price; the
// rarity of videos is not the server's: it comes from their number, as in resOf0, so one video is «обычное» whatever the wheel holds
const liveRes = (p) => (p.videos ? { name: p.name, price: p.price_cents / 100 } : { rarity: p.rarity });
function resOf0(p) {
  const n = parseInt(p.num.replace("×", ""), 10) || 1;
  if (p.kind === "video") {
    const rarity = n >= 10 ? 3 : n >= 5 ? 2 : n >= 2 ? 1 : 0;
    return { kind: "video", n, rarity, name: VNAME[rarity], price: n * 3.99 };
  }
  if (p.kind === "ticket") return { kind: "ticket", n, rarity: n >= 3 ? 1 : 0, name: "", tries: n + 2 };
  if (p.kind === "discount") return { kind: "discount", n, rarity: n >= 50 ? 2 : 1 };
  if (p.kind === "startry") return { kind: "startry", n: 1, rarity: 2 };
  if (p.kind === "chest") return { kind: "chest", n: 2, rarity: 3 };
  if (p.kind === "stars") return { kind: "stars", n, rarity: n >= 100 ? 3 : n >= 50 ? 2 : n >= 10 ? 1 : 0, have: n + 15 };
  return { kind: "empty", rarity: 0 };
}
