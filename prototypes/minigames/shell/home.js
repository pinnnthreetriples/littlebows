import { D, E } from "../ds/tokens.js";
import { scales } from "./scales.js";
import { makeText } from "../ds/text.js";
import { makeRibbon, ribbonTitle } from "../ds/ribbon.js";
import { layerBtn, pressable } from "../ds/fx.js";
import { SECRET, setupDoor } from "./door.js";
import { reopenDeck, refreshState, STATE, ON, free as freeTry } from "../net/live.js";
import { UP } from "../net/frame.js";
import { tgInit, tgBack, tgAwake, isAway } from "../net/tg.js";
import { setupBuy } from "./buy.js";
import { G, setupGame } from "./game.js";
import { setupPages } from "./pages.js";
import { pic } from "../ds/webp.js";
import { dev } from "../net/mode.js";
import { restBusy } from "../ds/rest.js";
import { primeSheets } from "./warm.js";
import "../ds/meter.js"; // the hidden frame meter (off unless asked for)
const gsap = window.gsap,
  $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  STILL = dev("still");
const DPR = Math.min(window.devicePixelRatio || 1, 3),
  RM = matchMedia("(prefers-reduced-motion: reduce)").matches,
  MOVE = !RM;
// a font that fails to arrive is asked for again; the page never stays empty because of it
const font = (f, n = 0) =>
  document.fonts.load(f, "ЖыAb1").catch(() => (n < 3 ? new Promise((r) => setTimeout(r, 300)).then(() => font(f, n + 1)) : null));
await Promise.all(["900 40px Unbounded", "800 14px Unbounded", "800 13px Manrope"].map((f) => font(f)));
const TX = makeText(DPR),
  TX2 = makeText(Math.min(4, DPR * 2)),
  TP = dev("tp") ? +new URLSearchParams(location.search).get("tp") || 1 : 1;
if (STILL) {
  gsap.ticker.lagSmoothing(0);
  setInterval(() => gsap.ticker.tick(), 40);
} // checking in a hidden tab, where frames do not run
const put = (el, text, style, opts) => {
  const r = TX.row(text, style, opts);
  el.replaceChildren(r.el);
  return r;
};
const SM = { sw: 3, depth: 2 };
const S = {
  balance: 2,
  free: true,
  packs: [
    { n: 1, stars: 25, usd: 0.5 },
    { n: 5, stars: 125, usd: 2.5 },
    { n: 10, stars: 250, usd: 5 },
  ],
  pick: 1,
  offer: 23 * 3600 + 59 * 60 + 41,
  wait: 5 * 3600 + 12 * 60 + 44,
};
// signed in through Telegram: the real numbers of the player
if (ON) {
  Object.assign(S, { balance: STATE.tries.balance, free: !!freeTry, stars: STATE.stars ?? 0 });
  const real = STATE.tries.packs?.map((p) => ({ n: p.count, stars: p.stars, usd: p.cents / 100 }));
  if (real?.length) Object.assign(S, { packs: real, pick: Math.min(1, real.length - 1) });
}
const hms = (s) => [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":");
const usd = (v) => `$${v.toFixed(2).replace(/\.00$/, "")}`;

// titles: our own letters
// the title takes what the profile button and the two chips leave it, so nothing overlaps on a narrow phone
const titleRoom = () => {
  const t = $(".top"),
    w = (id) => $(id).offsetWidth;
  return Math.max(48, t.clientWidth - w("#me") - w("#stars") - w("#bal") - 3 * 6 - 4);
};
let tFit = 0,
  tTtl;
const title = () => {
  const f = Math.floor(titleRoom());
  if (f === tFit) return;
  tFit = f;
  tTtl = put($("#ttl"), "ИГРЫ", "gold", { fit: f, tone: { size: 24, sw: 4, depth: 3 } });
};
title();
new ResizeObserver(title).observe($("#bal"));
new ResizeObserver(title).observe($("#stars"));
// the profile button: the player's photo (or the first letter of the name) in a turning gold ring; the sign-in stays in sessionStorage
{
  const u = (UP.Telegram?.WebApp ?? window.Telegram?.WebApp)?.initDataUnsafe?.user,
    ph = $("#me .ph");
  if (u?.photo_url) ph.style.backgroundImage = `url("${u.photo_url}")`;
  else {
    ph.classList.add("none");
    put(ph, [...(u?.first_name || "Игрок")][0].toUpperCase(), "gold", { tone: { size: 20, sw: 3, depth: 2 } });
  }
  pressable($("#me"));
  $("#me").addEventListener("click", () => pages.open()); // the profile lies over the home (shell/pages.js); before it is ready, or in the checks, it is a page of its own
}
// every ribbon is cloth in layers; its title rides the cloth's wave
const ribs = $$("canvas[data-rib]").map((c, k) => makeRibbon(c, { DPR, still: !MOVE || STILL, phase: k * 1.3 }));
let open = null,
  heroSeen = true; // declared before the first frame can ask for them
// WHAT NOBODY SEES DOES NOT RUN. While the game covers the home (or the tab is hidden) the endless loops of this page sleep: the glints'
// timelines and the letters' shine loops are paused (their references are kept to wake them), the two clocks skip their work, and the
// stylesheet pauses the CSS loops of the hidden parts (.app.gone). The ticker and the sheets stay alive: a sheet can open over the game.
const loops = [],
  dust = [];
let asleep = false;
const napping = () => G.gone || (isAway() && !STILL); // isAway: the tab is hidden or Telegram sent the app to the background
function nap() {
  const on = napping();
  if (on === asleep) return;
  asleep = on;
  for (const t of [...loops, ...dust]) if (t) on ? t.pause() : t.resume();
}
// not at rest while the game's entrance flies, or a sheet lies over the home (the wheel's frame says for itself what it is doing)
restBusy(() => (G.in && !G.gone) || !!open || !!$("#almost"));
// what is scrolled out of view does not animate: the two scale cards below the first screen get .away (the stylesheet pauses their loops)
// while they are farther than 100px from the scroll area
const away = new IntersectionObserver((list) => list.forEach((e) => e.target.classList.toggle("away", !e.isIntersecting)), {
  root: $("#scroll"),
  rootMargin: "100px",
});
$$(".more .mcard").forEach((c) => away.observe(c));
tgAwake(nap, nap); // nap() re-reads napping() itself, so one function serves both directions
tgBack(null); // a back button left over from the profile page is not wanted here
tgInit(); // once: no swipe-down close during a spin, Telegram's bars in the page's dark
// whole seconds since the last call: a clock that slept catches up at once when it wakes
const secs = () => {
  let at = Date.now();
  return () => {
    const n = Math.round((Date.now() - at) / 1000);
    at += n * 1000;
    return n;
  };
};
// only ribbons that are on screen are redrawn: the two in the closed sheets cost nothing until their sheet opens
const ribCv = $$("canvas[data-rib]"),
  ribSheet = ribCv.map((c) => c.closest(".sheet"));
// the cloth is painted 30 times a second by the clock, not by the tick (a 120 Hz screen would still paint 60): the time of the skipped ticks is
// added up and handed to the draw, so the cloth moves as fast as before
let ribAcc = 0;
gsap.ticker.add((time, delta) => {
  if (G.gone || document.hidden) return;
  ribAcc += delta;
  if (ribAcc < 1000 / 30 - 2.5) return;
  const dt = ribAcc / 1000;
  ribAcc = 0;
  // the hero's ribbon is not painted while the wheel's place is scrolled out of the scroll area
  for (let k = 0; k < ribs.length; k++) if (ribSheet[k] ? ribSheet[k] === open : heroSeen) ribs[k].draw(dt);
});
const ribTitle = (el, text, r = ribbonTitle(TX, text)) => (el.replaceChildren(r.el), r);
const tHero = ribTitle($("#heroTtl"), "КОЛЕСО УДАЧИ");
ribs[0].ride(tHero);
$$("[data-b]").forEach((e) => put(e, e.dataset.b, "btnGreen", { tone: { size: 10.5, sw: 2.5, depth: 1.5 } }));
// names take the room that is left beside their neighbours, on any phone
put($("#offtm"), hms(S.offer), "gold", { tone: { size: 13, sw: 2.5, depth: 2 } });
const tOff = put($("#offTtl"), "СКИДКА -50%", "gold", { fit: $("#offTtl").clientWidth - 6, tone: { size: 15, ...SM } });
const tNames = $$(".game .nm").map((e) => put(e, e.dataset.t, "name", { fit: e.parentNode.clientWidth - 8, tone: { size: 15, ...SM } }));
if (MOVE && !STILL) {
  loops.push(TX.shine(tOff, { delay: 1.6, rest: 4.2, lift: 2 }));
  tNames.forEach((r, k) => loops.push(TX.shine(r, { delay: 3 + k * 2.3, rest: 6, each: 0.08, lift: 2 })));
}
ribs[1].ride(ribTitle($("#shopTtl"), "ПОПЫТКИ"));
ribs[2].ride(ribTitle($("#offSheetTtl"), "ЛИЧНАЯ СКИДКА"));
put($("#offBig"), "-50%", "gold", { fit: 74, tone: { size: 27, sw: 4, depth: 3 } });
if (MOVE && !STILL) {
  loops.push(TX.shine(tTtl, { delay: 2, rest: 5 }));
  loops.push(TX.shine(tHero, { delay: 0.8, rest: 3.4, lift: 3 }));
}

// the badge under the wheel says what a tap costs
function state() {
  put($("#balnum"), String(S.balance), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
  put($("#starnum"), String(S.stars ?? 15), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
  scales(put, ON ? S.stars : null);
  const b = $("#heroBadge"),
    free = S.free;
  // no try left but the wallet covers a spin: the wheel is still open, the spin costs stars
  const paid = (S.paid = !free && !S.balance && ON && STATE.spin_price > 0 && S.stars >= STATE.spin_price);
  const on = free || S.balance > 0 || paid;
  b.className = `fb v5 p${TP}`;
  b.innerHTML = `<img class="b" src="${pic("../art/", "tk_body")}" alt=""><i class="sh"></i><span class="t"></span><img class="st" src="${pic("../art/", "tk_star")}" alt="">`;
  const r = TX2.row(free ? "БЕСПЛАТНО" : S.balance ? `×${S.balance}` : paid ? `ЗА ${STATE.spin_price}` : "×0", "gold", {
    fit: 84,
    tone: { size: free ? 13 : paid ? 18 : 24, sw: 3, depth: 2 },
  });
  b.querySelector(".t").replaceChildren(r.el);
  b.style.filter = on ? "" : "grayscale(.75)";
}
state();

// winners
const WINS = [
  ["Дима", "3 видео", "ic_vstack"],
  ["Лера", "скидку 50%", "ic_discount"],
  ["Макс", "2 видео", "ic_video"],
  ["Аня", "3 попытки", "ic_ticket"],
  ["Ира", "10 видео", "ic_vchest"],
  ["Олег", "1 видео", "ic_video"],
];
$("#run").innerHTML = [...WINS, ...WINS].map(([n, p, ic]) => `<span><img src="${pic("../art/", ic)}" alt="">${n} — <b>${p}</b></span>`).join("");

// glints drift up over the scene, each on its own path
if (MOVE)
  for (let k = 0; k < 9; k++) {
    const i = document.createElement("i");
    $("#dust").appendChild(i);
    const go = () => {
      const sz = 8 + Math.random() * 12;
      gsap.set(i, {
        left: `${Math.random() * 100}%`,
        top: `${20 + Math.random() * 75}%`,
        width: sz,
        height: sz,
        y: 0,
        scale: 0.3,
        rotation: 0,
        opacity: 0,
      });
      dust[k] = gsap
        .timeline({ onComplete: go, delay: Math.random() * 3 })
        .to(i, { opacity: 0.9, scale: 1, duration: D.xlong1, ease: E.out })
        .to(i, { y: -40 - Math.random() * 40, rotation: 90, duration: D.loop6, ease: E.wave }, 0)
        .to(i, { opacity: 0, scale: 0.2, duration: D.xlong3, ease: E.in }, 1.8);
      if (asleep) dust[k].pause();
    };
    go();
  }

// the wheel itself, alive, fitted to the room it has
const comp = $("#comp"),
  heroWin = $("#heroWin"),
  frame = heroWin.querySelector("iframe"),
  CROP = { y: 88, h: 440 },
  frameSrc = frame.src; // the wheel page as the home first embedded it (with its query): the way back builds it anew from here
function fit() {
  const h = $(".hero"),
    k = Math.min(h.clientWidth / 386, h.clientHeight / 468);
  comp.style.transform = `scale(${k})`;
  if (G.in) game.place(); // (game is built just below; G.in is false until the player enters)
}
frame.style.transform = `translateY(${-CROP.y}px)`;
// THE WHEEL IN THE FRAME STANDS STILL WHEN NOBODY CAN SEE IT: while a sheet lies over the home (its dim is dark, the wheel behind only idles slowly)
// and while the wheel's place is scrolled out of the scroll area. Never while the game is open or being entered/rebuilt: then the frame IS the
// game. The frame's page keeps its own state; a rebuilt page (the way back from the game) is held again once it has drawn its first frame.
const holding = new Set();
function syncHold() {
  const play = G.in || G.waking,
    want = { covered: !!open && !play, offscreen: !heroSeen && !play };
  let r;
  try {
    r = frame.contentWindow.__lbRest;
    if (r && !frame.contentDocument.documentElement.classList.contains("ready") && (want.covered || want.offscreen)) r = null; // not drawn yet
  } catch {
    r = null; // not a page of ours
  }
  if (!r) {
    holding.clear(); // a page that is not there holds nothing; look again soon if a hold is wanted
    if (want.covered || want.offscreen) setTimeout(syncHold, 250);
    return;
  }
  for (const k in want) {
    if (want[k] && !holding.has(k)) (holding.add(k), r.hold(k));
    else if (!want[k] && holding.has(k)) (holding.delete(k), r.release(k));
  }
}
new IntersectionObserver(
  (list) => {
    heroSeen = list.at(-1).isIntersecting;
    syncHold();
  },
  { root: $("#scroll") },
).observe(heroWin);
frame.addEventListener("load", () => (holding.clear(), syncHold()));
fit();
new ResizeObserver(fit).observe($(".hero"));
const game = setupGame({ S, state, fit, nap, syncHold, frame, heroWin, frameSrc, CROP, RM }),
  { openWheel, closeWheel } = game,
  pages = setupPages({ nap, reread: game.reread, STILL, RM });
addEventListener("resize", () => G.in && fit()); // fit() re-reads the layout and puts the game back over the whole window

addEventListener("popstate", () => G.in && closeWheel());
// once the secret room is found a small door stands by the wheel: a tap on it belongs to the door
const door = SECRET ? setupDoor({ put }) : null;
// a deck of videos the player left in the middle (the app was closed) opens again
reopenDeck("../funnel/chest.html?kind=normal&from=shop&secret=1&st=open");
$("#heroTap").addEventListener("click", (e) =>
  door && door.hit(e) ? door.tap() : S.free || S.balance || S.paid ? openWheel() : (shopFresh(), openSheet("#shop")),
);

let toastT = null;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  clearTimeout(toastT);
  gsap.to(t, { y: -90, duration: D.medium4, ease: E.pop });
  toastT = setTimeout(() => gsap.to(t, { y: 0, duration: D.medium2, ease: E.in }), 2200);
}
$$(".game").forEach((b) => b.addEventListener("click", () => toast(`«${b.dataset.game}» — экран появится здесь`)));

// A tap only flips classes and starts the tweens: the content of both sheets is built ahead (shopFresh, offerReady, warmSheets below).
// While the sheet slides it has its own layer (will-change, only for the move) and its endless loops (.calm) stand still; they start
// when it has arrived. The two parts that move inside it are promoted the same way.
const moving = (el, on) => {
  for (const e of [el, el.querySelector(".rib"), el.querySelector(".x")]) e.style.willChange = on ? "transform" : "";
};
function openSheet(sel) {
  if (open) closeSheet();
  const el = (open = $(sel));
  syncHold();
  $("#dim").classList.add("on");
  moving(el, true);
  gsap.fromTo(
    el,
    { yPercent: 105, autoAlpha: 1 },
    {
      yPercent: 0,
      duration: RM ? 0.01 : 0.45,
      ease: E.pop,
      overwrite: true,
      onComplete: () => {
        // the loops start two frames after the slide ends, not in its last frame
        requestAnimationFrame(() => requestAnimationFrame(() => open === el && el.classList.remove("calm")));
      },
    },
  );
  if (MOVE) {
    gsap.fromTo(el.querySelector(".rib"), { scale: 0.3, y: 30 }, { scale: 0.74, y: 0, duration: D.long3, delay: 0.16, ease: E.popStrong });
    gsap.fromTo(el.querySelector(".x"), { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: D.long1, delay: 0.3, ease: E.pop });
    // the layers stay for as long as the sheet is open (dropping them would paint the sheet into the page again); closeSheet lets them go
  } else moving(el, false);
}
function closeSheet() {
  if (!open) return;
  const o = open;
  open = null;
  syncHold();
  $("#dim").classList.remove("on");
  gsap.to(o, {
    yPercent: 105,
    duration: RM ? 0.01 : 0.26,
    ease: E.in,
    overwrite: true,
    onComplete: () => {
      gsap.set(o, { autoAlpha: 0 });
      if (open !== o) (moving(o, false), o.classList.add("calm")); // out of sight: its layers go and its loops stand still
    },
  });
}
$("#dim").addEventListener("click", closeSheet);
$$("[data-close]").forEach((b) => b.addEventListener("click", closeSheet));

// what the packs on the sheet were drawn for: the sheet is drawn at idle time and again only when this has changed
let shopKey = "";
const shopFresh = () => shopKey === JSON.stringify([S.packs, S.pick]) || shop();
function shop(pop) {
  shopKey = JSON.stringify([S.packs, S.pick]);
  $("#packs").innerHTML = S.packs
    .map((p, i) => {
      const k = p.n === 1 ? 1 : p.n <= 5 ? 3 : 5;
      const stack = [...Array(k)]
        .map(
          (_, j) =>
            `<img src="${pic("../art/", "tk_body")}" alt="" style="transform:translate(${(j - (k - 1) / 2) * 6}px,${-j * 1.2}px) rotate(${(j - (k - 1) / 2) * 9}deg)">`,
        )
        .join("");
      return (
        `<button class="pack${i === S.pick ? " on" : ""}" data-i="${i}" aria-label="${p.n}"><img class="ok" src="${pic("../art/", "ui_check")}" alt=""><span class="stack">${stack}</span>` +
        `<span class="n" data-n="×${p.n}"></span><span class="pr"><img src="${pic("../art/", "fx_star")}" alt=""><span data-pr="${p.stars}"></span></span></button>`
      );
    })
    .join("");
  $$(".pack .n").forEach((e) => put(e, e.dataset.n, "gold", { tone: { size: 20, sw: 3.5, depth: 3 } }));
  $$(".pack [data-pr]").forEach((e) => put(e, e.dataset.pr, "price", { tone: { size: 13, sw: 2.5, depth: 2 } }));
  $$(".pack").forEach((b) =>
    b.addEventListener("click", () => {
      S.pick = +b.dataset.i;
      $("#shopErr").hidden = true;
      shop(true);
    }),
  );
  if (pop && MOVE)
    gsap.fromTo(`.pack[data-i="${S.pick}"] .stack`, { scale: 1.3, rotation: -8 }, { scale: 1, rotation: 0, duration: D.long4, ease: E.spring });
  const p = S.packs[S.pick],
    b = $("#payStars");
  layerBtn(b, { bulbs: 22 });
  put($("#payStarsTxt"), `${p.stars} ЗВЁЗД`, "btnGreen", { fit: b.offsetWidth * 0.6, tone: { size: 24, sw: 4, depth: 3 } });
  put($("#payCryptoTxt"), `CRYPTOBOT · ${usd(p.usd)}`, "btnViolet", { fit: 210, tone: { size: 13, sw: 3, depth: 2 } });
}
pressable($("#payStars"));
setupBuy({ S, state, closeSheet, toast, bump: () => MOVE && gsap.fromTo("#bal", { scale: 1.2 }, { scale: 1, duration: D.xlong1, ease: E.spring }) });
$("#bal").addEventListener("click", () => {
  $("#shopErr").hidden = true;
  shopFresh();
  openSheet("#shop");
});
// star balance: the tag counts down; a tap opens "almost enough" (for now still the funnel's own page)
{
  let left = 72 * 3600 - 7;
  const f = (n) => String(n).padStart(2, "0"),
    since = secs(),
    tick = (n = since()) => {
      left = Math.max(0, left - n);
      $("#burnt").textContent = `${f((left / 3600) | 0)}:${f((left / 60) % 60 | 0)}:${f(left % 60)}`;
    };
  tick(1);
  setInterval(() => napping() || tick(), 1000);
  $("#stars").addEventListener("click", () => {
    if ($("#almost")) return;
    const f = document.createElement("iframe");
    f.id = "almost";
    f.title = "Почти хватает";
    f.src = `../funnel/almost.html?have=${S.stars ?? 15}`;
    document.body.appendChild(f);
  });
  addEventListener("message", (e) => {
    if (e.origin !== location.origin) return;
    if (e.data === "almost-closed") $("#almost")?.remove();
    if (e.data === "almost-spin") location.href = "../index.html";
    if (e.data?.type === "almost-paid") {
      Object.assign(S, { balance: e.data.tries - (freeTry ? 1 : 0), stars: e.data.stars });
      state();
    }
  });
}
pressable($("#offBuy"));
// the offer sheet's button is drawn once (a hidden sheet is laid out, so its width can be measured), its clock is drawn when it opens
let offerBuilt = false;
function offerReady() {
  if (!offerBuilt) {
    offerBuilt = true;
    const b = $("#offBuy");
    layerBtn(b, { bulbs: 22 });
    put($("#offBuyTxt"), "КУПИТЬ ВИДЕО", "btnGreen", { fit: b.offsetWidth * 0.62, tone: { size: 22, sw: 4, depth: 3 } });
  }
  put($("#offBigTm"), hms(S.offer), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
}
$("#offer").addEventListener("click", () => {
  offerReady();
  openSheet("#offerSheet");
});
$("#offBuy").addEventListener("click", () => {
  closeSheet();
  toast("Здесь откроется бот с покупкой видео");
});

const sinceClock = secs();
setInterval(() => {
  if (napping()) return;
  const n = sinceClock();
  if (!n) return;
  S.offer = Math.max(0, S.offer - n);
  S.wait = Math.max(0, S.wait - n);
  put($("#offtm"), hms(S.offer), "gold", { tone: { size: 13, sw: 2.5, depth: 2 } });
  if (open?.id === "offerSheet") put($("#offBigTm"), hms(S.offer), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } }); // a closed sheet is drawn when it opens
  $("#wait").textContent = hms(S.wait);
}, 1000);

// the first second: the scene assembles itself from top to bottom, every part with its own entrance
if (MOVE && !STILL) {
  gsap.from("#me", { scale: 0, rotation: -90, duration: D.long2, delay: 0.1, ease: E.popStrong });
  gsap.from("#ttl", { x: -30, opacity: 0, duration: D.long2, ease: E.pop });
  gsap.from("#bal", { x: 30, opacity: 0, duration: D.long2, ease: E.pop });
  gsap.from(".tick", { scaleX: 0.3, opacity: 0, duration: D.long2, delay: 0.1, ease: E.pop });
  gsap.from(heroWin, { scale: 0.55, opacity: 0, duration: D.xlong2, delay: 0.15, ease: E.pop });
  gsap.from(".hero .rib", { y: -40, opacity: 0, duration: D.long3, delay: 0.45, ease: E.pop });
  gsap.from("#heroBadge", { scale: 0, duration: D.long2, delay: 0.7, ease: E.popStrong });
  gsap.from("#offer", { y: 30, opacity: 0, duration: D.long2, delay: 0.5, ease: E.pop });
  gsap.from(".game", { y: 40, opacity: 0, duration: D.long2, delay: 0.6, stagger: 0.08, ease: E.pop });
}

// shown only when the wheel and the first screen's frame pictures have come; the wait is capped; the rest loads after
{
  const t0 = performance.now(),
    got = (i) => new Promise((ok) => (i.complete ? ok() : (i.addEventListener("load", ok), i.addEventListener("error", ok)))),
    // these are the pictures the stylesheets draw with (border-image, backgrounds): asked for as the very same files (WebP, like the stylesheets), so the browser holds one copy
    FRAMES = ["button2", "bt_glass", "panel", "cx_base", "rd_green", "tk_cross", "bt_on"].map((n) =>
      Object.assign(new Image(), { src: pic("../art/", n) }),
    );
  let picsOk = false;
  Promise.all([...FRAMES, ...$$("img[src]")].map(got)).then(() => (picsOk = true));
  const wait = () => {
    let ok;
    try {
      ok = frame.contentDocument.documentElement.classList.contains("ready");
    } catch (e) {
      ok = true;
    }
    const age = performance.now() - t0;
    if ((ok || age > 6000) && (picsOk || age > 25000)) {
      document.body.classList.add("ready");
      document.documentElement.classList.add("ready");
      for (const el of $$(".app > :not(.bg):not(.rays):not(.dust)"))
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D.long1 * 1000, easing: "ease-out" });
      setTimeout(() => $$("img[data-src]").forEach((i) => (i.src = i.dataset.src)), 800);
      // the sheets are made ready one after another once the first screen is calm, so that no tap has to build or decode anything
      if (!STILL) primeSheets([shopFresh, offerReady], [$("#shop"), $("#offerSheet")], () => !!open || G.in || G.waking);
    } else setTimeout(wait, 60);
  };
  wait();
}
