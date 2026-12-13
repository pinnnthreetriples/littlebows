// THE WALLET: a spin takes one try; when the tries are over it is paid with stars from the balance; when the stars do not cover
// it, "almost enough" opens. Shows tries and stars in the corner (?tr=, ?bal=) and the price on the centre button.
import { D, E } from "../ds/tokens.js";
import { gsap, Q, REDUCED } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { SET, NIGHT, REAL, ROOM_REAL, resOf } from "./config.js";
import { STATE, tries, shown, say, onFresh } from "../net/live.js";
import { S, go, stageEl, TX } from "./state.js";
import { room } from "../room/keys.js";
import { noKeys } from "./night.js";

// the price of a spin in stars: the server's when signed in, the demo's 20 otherwise
const COST = STATE?.tries?.price_stars ?? STATE?.spin_price ?? 20;
// in the secret room the tries are the keys the player holds
export const WAL = {
    tries: REAL ? tries() : NIGHT ? room.keys : +(Q.get("tr") ?? 2),
    stars: REAL || ROOM_REAL ? (STATE.stars ?? 0) : +(Q.get("bal") ?? 15),
  },
  // signed in: the next spin is paid with stars when no try is left and the stars cover the price
  PAID = () => (REAL ? payStars() : !REAL && SET !== "star" && WAL.tries <= 0),
  payStars = () => REAL && WAL.tries <= 0 && WAL.stars >= COST;
export const hudEl = document.createElement("div");
hudEl.className = "hud";
const ticket = NIGHT ? "nt_key" : SET === "star" ? "tks_body" : "tk_body";
hudEl.innerHTML =
  `<span class="hc cap sm"><img class="tk" src="art/${ticket}.webp" alt=""><b id="hTr"></b></span>` +
  `<span class="hc cap sm"><img class="st" src="art/rb_star.webp" alt=""><b id="hSt"></b></span>`;
document.body.appendChild(hudEl);
const hudShown = { tries: null, stars: null };
// the wallet steps back while a win window is up: its cross lives in the same corner
new MutationObserver(() => hudEl.classList.toggle("off", !!stageEl.querySelector(".win"))).observe(stageEl, { childList: true });
export function hud() {
  for (const [k, id] of [
    ["tries", "#hTr"],
    ["stars", "#hSt"],
  ]) {
    if (hudShown[k] === WAL[k]) continue;
    const first = hudShown[k] === null;
    hudShown[k] = WAL[k];
    const b = hudEl.querySelector(id);
    b.replaceChildren(TX.row(String(WAL[k]), "gold", { tone: { size: 15, sw: 3, depth: 2 } }).el);
    if (!first && !REDUCED) motion.bump(b.parentNode, { from: 1.28, duration: D.long3, ease: E.spring });
  }
  goLabel();
}

// The page was painted from a stored copy and the server says it is stale (net/live.js): the corner is brought up to date in place, once the wheel
// stands idle (never in the middle of a spin), instead of the page loading again.
if (REAL)
  onFresh((s) => {
    const set = () => {
      if (S.spinning || S.mode !== "idle" || S.phase !== "") return void setTimeout(set, 500);
      WAL.tries = tries(s.tries?.balance ?? 0);
      WAL.stars = s.stars ?? 0;
      hud();
    };
    set();
  });

// the centre button says what the next spin costs: the word while there are tries, the price in stars when they are over
let goShine = null,
  goOffT = 0;
function goLabel() {
  const sp = go.querySelector("span"),
    paid = PAID(),
    key = `${paid}${REAL}`;
  if (sp.dataset.paid === key) return;
  sp.dataset.paid = key;
  if (!paid) {
    const r = TX.row("КРУТИТЬ", "btnGreen", { fit: 66, tone: { size: 12.5, sw: 2.6, depth: 1.6 } });
    sp.replaceChildren(r.el);
    if (goShine) goShine.kill();
    goShine = REDUCED ? null : TX.shine(r, { delay: 1.2, rest: 2.4, lift: 2 });
    return;
  }
  if (goShine) {
    goShine.kill();
    goShine = null;
  }
  const box = document.createElement("span"),
    price = REAL ? document.createElement("span") : box;
  box.className = REAL ? "cost stack" : "cost";
  // signed in: the word stays over the price, so the player sees that a spin is still a spin and what it takes
  if (REAL) {
    box.append(TX.row("КРУТИТЬ", "btnGreen", { fit: 58, tone: { size: 10.5, sw: 2.2, depth: 1.4 } }).el, price);
  }
  price.append(TX.row(String(COST), "btnGreen", { tone: { size: REAL ? 16 : 19, sw: 3, depth: 2 } }).el);
  const im = new Image();
  im.src = "art/rb_star.webp";
  im.alt = "";
  price.append(im);
  sp.replaceChildren(box);
  if (!REDUCED) gsap.fromTo(box, { scale: 0.4 }, { scale: 1, duration: D.long3, ease: E.popStrong });
}
// the КРУТИТЬ shine on the centre button stands still while the button is away (after its .2 s fade)
export function goLoop() {
  if (!goShine) return;
  const out = go.classList.contains("out");
  if (!out) goOffT = S.t;
  if (!out && goShine.paused()) goShine.paused(false);
  else if (out && !goShine.paused() && S.t - goOffT > 0.3) goShine.paused(true);
}

function almostOpen() {
  if (document.getElementById("almost")) return;
  const f = document.createElement("iframe");
  f.id = "almost";
  f.title = "Почти хватает";
  f.src = `funnel/almost.html?have=${WAL.stars}`;
  document.body.appendChild(f);
}
// the sheet's answer after a top-up (paid): the new numbers (a row for one try asks for a spin: spin.js)
addEventListener("message", (e) => {
  if (e.origin !== location.origin) return;
  if (e.data === "almost-closed") document.getElementById("almost")?.remove();
  if (e.data?.type === "almost-paid") {
    WAL.stars = e.data.stars;
    WAL.tries = e.data.tries;
    hud();
  }
});
// the server would not play: without tries the way to get more opens; anything else is said as it is
export function refuse(e) {
  if (e.code === "no_tries" || e.code === "no_stars") return almostOpen();
  if (e.code === "no_keys") return noKeys();
  say(e);
}
// takes the price of a spin; false when the player cannot pay
export function pay() {
  // the real server has already taken the try and said how many are left
  if (REAL) {
    WAL.tries = tries(S.won.tries - S.won.won_tries);
    if (S.won.stars_balance != null) WAL.stars = S.won.stars_balance; // a play paid with stars: the price is already taken
    hud();
    return true;
  }
  // the secret room: a spin takes a key; without one a sheet says where keys come from
  if (ROOM_REAL) {
    room.set(S.won.keys);
    WAL.tries = room.keys;
    hud();
    return true;
  }
  if (NIGHT) {
    if (room.keys <= 0) {
      noKeys();
      return false;
    }
    room.spend();
    WAL.tries = room.keys;
    hud();
    return true;
  }
  if (SET === "star") {
    WAL.tries = Math.max(0, WAL.tries - 1);
    hud();
    return true;
  }
  if (WAL.tries > 0) {
    WAL.tries--;
    hud();
    return true;
  }
  if (WAL.stars >= COST) {
    WAL.stars -= COST;
    hud();
    return true;
  }
  almostOpen();
  return false;
}
// what a prize does to the wallet, and what the window's button will say after it
export function prizeRes(p) {
  const r = resOf(p);
  if (REAL) {
    // the server has counted everything: show its numbers, and let the bot send the prize now that the win is seen
    WAL.tries = tries(S.won.tries);
    if (r.kind === "ticket") r.tries = WAL.tries;
    if (!S.won.held) shown(S.won); // a held prize (videos) is sent by the bot only after the player has chosen
    hud();
    return r;
  }
  if (ROOM_REAL) {
    // the star wheel: the server has taken the key and added the stars
    WAL.stars = S.won.stars_balance;
    if (r.kind === "stars") r.have = WAL.stars;
    if (room.keys <= 0) r.last = true;
    hud();
    return r;
  }
  if (r.kind === "ticket") {
    WAL.tries += r.n;
    r.tries = WAL.tries;
  }
  if (r.kind === "stars") {
    WAL.stars += r.n;
    r.have = WAL.stars;
  }
  if (PAID()) r.again = { cost: COST, ok: WAL.stars >= COST };
  if (NIGHT && room.keys <= 0) r.last = true; // that was the last key: the window's button does not promise another spin
  hud();
  return r;
}
