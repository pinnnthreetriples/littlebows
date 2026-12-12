import { color, D, E } from "../ds/tokens.js";
import { makeText } from "../ds/text.js";
import { makeRibbon } from "../ds/ribbon.js";
import { layerBtn, pressable } from "../ds/fx.js";
import { SECRET, setupDoor } from "./door.js";
import { reopenDeck, STATE, ON, free as freeTry } from "../net/live.js";
import { UP } from "../net/frame.js";
import { setupBuy } from "./buy.js";
import { pic } from "../ds/webp.js";
const gsap = window.gsap,
  $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  STILL = location.search.includes("still");
const DPR = Math.min(window.devicePixelRatio || 1, 3),
  RM = matchMedia("(prefers-reduced-motion: reduce)").matches,
  MOVE = !RM;
// a font that fails to arrive is asked for again; the page never stays empty because of it
const font = (f, n = 0) =>
  document.fonts.load(f, "ЖыAb1").catch(() => (n < 3 ? new Promise((r) => setTimeout(r, 300)).then(() => font(f, n + 1)) : null));
await Promise.all(["900 40px Unbounded", "800 14px Unbounded", "800 13px Manrope"].map((f) => font(f)));
const TX = makeText(DPR),
  TX2 = makeText(Math.min(4, DPR * 2)),
  TP = +(new URLSearchParams(location.search).get("tp") || 1);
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
  $("#me").addEventListener("click", () => (location.href = SECRET ? "profile.html?secret=1" : "profile.html"));
}
// every ribbon is cloth in layers; its title rides the cloth's wave
const ribs = $$("canvas[data-rib]").map((c, k) => makeRibbon(c, { DPR, still: !MOVE || STILL, phase: k * 1.3 }));
let inGame = false,
  gone = false,
  open = null; // declared before the first frame can ask for them
// only ribbons that are on screen are redrawn: the two in the closed sheets cost nothing until their sheet opens
const ribCv = $$("canvas[data-rib]"),
  ribSheet = ribCv.map((c) => c.closest(".sheet"));
gsap.ticker.add((time, delta) => {
  if (gone || document.hidden) return;
  for (let k = 0; k < ribs.length; k++) if (!ribSheet[k] || ribSheet[k] === open) ribs[k].draw(delta / 1000);
});
const tHero = put($("#heroTtl"), "КОЛЕСО УДАЧИ", "title", { arc: true });
ribs[0].ride(tHero);
$$("[data-b]").forEach((e) => put(e, e.dataset.b, "btnGreen", { tone: { size: 10.5, sw: 2.5, depth: 1.5 } }));
// names take the room that is left beside their neighbours, on any phone
put($("#offtm"), hms(S.offer), "gold", { tone: { size: 13, sw: 2.5, depth: 2 } });
const tOff = put($("#offTtl"), "СКИДКА -50%", "gold", { fit: $("#offTtl").clientWidth - 6, tone: { size: 15, ...SM } });
const tNames = $$(".game .nm").map((e) => put(e, e.dataset.t, "name", { fit: e.parentNode.clientWidth - 8, tone: { size: 15, ...SM } }));
if (MOVE && !STILL) {
  TX.shine(tOff, { delay: 1.6, rest: 4.2, lift: 2 });
  tNames.forEach((r, k) => TX.shine(r, { delay: 3 + k * 2.3, rest: 6, each: 0.08, lift: 2 }));
}
ribs[1].ride(put($("#shopTtl"), "ПОПЫТКИ", "title", { arc: true }));
ribs[2].ride(put($("#offSheetTtl"), "ЛИЧНАЯ СКИДКА", "title", { arc: true }));
put($("#offBig"), "-50%", "gold", { fit: 74, tone: { size: 27, sw: 4, depth: 3 } });
if (MOVE && !STILL) {
  TX.shine(tTtl, { delay: 2, rest: 5 });
  TX.shine(tHero, { delay: 0.8, rest: 3.4, lift: 3 });
}

// the badge under the wheel says what a tap costs
function state() {
  put($("#balnum"), String(S.balance), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
  put($("#starnum"), String(S.stars ?? 15), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
  if (!$("#mSuperT").firstChild) {
    const tn = (size) => ({ tone: { size, sw: Math.max(2.2, size * 0.1 + 1.4), depth: Math.max(1.5, Math.round(size * 0.1)) } });
    put($("#mSuperT"), "СУПЕР-ПРИЗ", "gold", tn(16));
    put($("#mSuperV"), "20/200", "gold", tn(15));
    put($("#mFullT"), "ПОЛНЫЙ ДОСТУП", "gold", tn(14));
    put($("#mFullV"), "900", "gold", tn(15));
    put($("#mFullA"), "240", "btnGreen", tn(13));
    put($("#mFullB"), "660", "gold", tn(13));
  }
  const b = $("#heroBadge"),
    free = S.free,
    text = free ? "БЕСПЛАТНО" : S.balance ? `ПОПЫТОК: ${S.balance}` : "НЕТ ПОПЫТОК";
  const on = free || S.balance > 0;
  b.className = `fb v5 p${TP}`;
  b.innerHTML =
    '<img class="b" src="../art/tk_body.png" alt=""><i class="sh"></i><span class="t"></span><img class="st" src="../art/tk_star.png" alt="">';
  const r = TX2.row(free ? "БЕСПЛАТНО" : S.balance ? `×${S.balance}` : "НЕТ ПОПЫТОК", "gold", {
    fit: 84,
    tone: { size: free || !S.balance ? 13 : 24, sw: 3, depth: 2 },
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
      gsap
        .timeline({ onComplete: go, delay: Math.random() * 3 })
        .to(i, { opacity: 0.9, scale: 1, duration: D.xlong1, ease: E.out })
        .to(i, { y: -40 - Math.random() * 40, rotation: 90, duration: D.loop6, ease: E.wave }, 0)
        .to(i, { opacity: 0, scale: 0.2, duration: D.xlong3, ease: E.in }, 1.8);
    };
    go();
  }

// the wheel itself, alive, fitted to the room it has
const comp = $("#comp"),
  heroWin = $("#heroWin"),
  frame = heroWin.querySelector("iframe"),
  CROP = { y: 88, h: 440 };
function fit() {
  const h = $(".hero"),
    k = Math.min(h.clientWidth / 386, h.clientHeight / 468);
  comp.style.transform = `scale(${k})`;
  if (inGame) place();
}
frame.style.transform = `translateY(${-CROP.y}px)`;
fit();
new ResizeObserver(fit).observe($(".hero"));
// in the game the same wheel page fills the whole window, whatever the layout around it does
function place() {
  const wr = heroWin.getBoundingClientRect(),
    kk = wr.width / 390;
  frame.style.width = `${document.documentElement.clientWidth / kk}px`;
  frame.style.height = `${innerHeight / kk}px`;
  frame.style.transform = `translate(${-wr.left / kk}px, ${-wr.top / kk}px)`;
}
// ENTERING THE GAME. Nothing reloads: the wheel on the home screen IS the game's wheel. It dips under the finger, then flies to
// its place in the game with one free whirl while everything else leaves in its own way and the game's stage builds up around it.
function openWheel() {
  $("#scroll").scrollTop = 0;
  if (inGame) return;
  const d = frame.contentDocument,
    w = frame.contentWindow,
    wrap = d && d.getElementById("wrap"),
    WT = w && w.lbTest,
    WS = WT && WT.S;
  if (RM || !wrap || !WS) {
    location.href = SECRET ? "../index.html?secret=1" : "../index.html";
    return;
  }
  inGame = true;
  history.pushState({ game: 1 }, "");
  const root = d.documentElement,
    app = $(".app"),
    wr0 = heroWin.getBoundingClientRect(),
    k0 = wr0.width / 390,
    CYW = WT.CY0,
    KW0 = WT.V.K0,
    old = { x: wr0.left + 195 * k0, y: wr0.top + (CYW - CROP.y) * k0 };
  document.documentElement.classList.add("ingame");
  app.classList.add("ingame");
  place();
  root.classList.add("enter");
  root.classList.remove("home");
  void root.clientWidth;
  w.dispatchEvent(new Event("resize"));
  // where the wheel stood a moment ago, in the units of the game's own stage: it starts there and is let go
  const sr = d.getElementById("stage").getBoundingClientRect(),
    s1 = sr.width / 390,
    kk = heroWin.getBoundingClientRect().width / 390;
  const P = {
    x: (old.x / kk - (sr.left + 195 * s1)) / s1,
    y: (old.y / kk - (sr.top + CYW * s1)) / s1,
    q: ((k0 / (s1 * kk)) * KW0) / WT.V.K0,
    dip: 1,
    turn: 0,
  }; // the wheel may be drawn larger in a wide window: it starts at the size it had on the home screen
  const put = () => {
    const q = P.q * P.dip;
    wrap.style.translate = `${P.x.toFixed(2)}px ${(P.y + (CYW - 300) * (1 - q)).toFixed(2)}px`;
    wrap.style.scale = q.toFixed(4);
  };
  put();
  const th0 = WS.theta,
    q = (sel) => d.querySelector(sel),
    A = [],
    fade = (el, kf, o) => el && A.push(el.animate(kf, { fill: "backwards", ...o }));
  const tl = gsap.timeline({
    onComplete: () => {
      wrap.style.translate = wrap.style.scale = "";
      root.classList.remove("enter");
      app.classList.add("gone");
      gone = true;
      frame.removeAttribute("aria-hidden");
      frame.removeAttribute("tabindex");
      frame.style.pointerEvents = "auto";
      w.focus();
    },
  });
  window.lbTest.enter = { tl, A }; // for frame-by-frame checks
  // the wheel: a dip under the finger, the flight with a soft landing, one whirl that dies out as it settles
  tl.to(P, { dip: 0.93, duration: D.short3, ease: E.out, onUpdate: put }, 0)
    .to(P, { dip: 1, duration: D.xlong1, ease: E.popStrong, onUpdate: put }, 0.11)
    .to(P, { x: 0, y: 0, duration: D.xlong3, ease: E.outStrong, onUpdate: put }, 0.11)
    .to(P, { q: 1, duration: D.xlong3, ease: E.outStrong }, 0.11)
    .to(
      P,
      {
        turn: 1,
        duration: D.loop1,
        ease: E.outStrong,
        onUpdate: () => {
          WS.theta = th0 + P.turn * Math.PI * 2;
        },
      },
      0.08,
    )
    .to(WS, { ped: 1, duration: D.long4, ease: E.pop }, 0.5)
    // landing: a flash of light behind the hub and sparks struck off the rim all round
    .call(
      () => {
        WS.fx = 195;
        WS.fy = CYW;
        for (let k = 0; k < 10; k++) {
          const an = k * 0.628 + 0.3;
          WT.sparks(195 + 437 * WT.V.K0 * Math.cos(an), CYW + 437 * WT.V.K0 * Math.sin(an), 2, 0.45);
        }
      },
      null,
      0.56,
    )
    .fromTo(WS, { flash: 0.6 }, { flash: 0, duration: D.long3, ease: E.out }, 0.56);
  // the home screen leaves, every part in its own way
  tl.to(".comp .fb", { x: 190, y: 90, rotation: 70, scale: 0.5, opacity: 0, duration: D.long1, ease: E.windup }, 0)
    .to(".comp .rib", { y: -210, opacity: 0, duration: D.long1, ease: E.windup }, 0.02)
    .to(".top", { y: -110, opacity: 0, duration: D.medium3, ease: E.in }, 0)
    .to(".tick", { y: -150, opacity: 0, duration: D.medium3, ease: E.in }, 0.07)
    .to(".offer", { y: 320, opacity: 0, duration: D.long1, ease: E.windup }, 0.04)
    .to(".game", { y: 340, rotation: (i) => (i ? 7 : -7), opacity: 0, duration: D.long1, ease: E.windup, stagger: 0.07 }, 0.08);
  // the game's own stage builds up inside: light behind the wheel opens, the button springs up from below
  fade(
    q(".burst"),
    [
      { opacity: 0, scale: 0.45 },
      { opacity: 1, scale: 1 },
    ],
    { duration: D.xlong2 * 1000, delay: 220, easing: "cubic-bezier(.2, .9, .3, 1)" },
  );
  // the start button in the middle of the wheel comes last, softly, when everything else has settled
  fade(
    q(".go"),
    [
      { opacity: 0, scale: ".5" },
      { opacity: 1, scale: "1.1", offset: 0.65 },
      { opacity: 1, scale: "1" },
    ],
    { duration: D.xlong1 * 1000, delay: 950, easing: "cubic-bezier(.3, .7, .3, 1)" },
  );
  for (const el of d.querySelectorAll("body > div:not(.screen)"))
    fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: D.long1 * 1000, delay: 900 });
}
addEventListener("resize", () => inGame && fit()); // fit() re-reads the layout and puts the game back over the whole window

addEventListener("popstate", () => inGame && location.reload());
// once the secret room is found a small door stands by the wheel: a tap on it belongs to the door
const door = SECRET ? setupDoor({ put }) : null;
// a deck of videos the player left in the middle (the app was closed) opens again
reopenDeck("../funnel/chest.html?kind=normal&from=shop&secret=1&st=open");
$("#heroTap").addEventListener("click", (e) => (door && door.hit(e) ? door.tap() : S.free || S.balance ? openWheel() : (openSheet("#shop"), shop())));

let toastT = null;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  clearTimeout(toastT);
  gsap.to(t, { y: -90, duration: D.medium4, ease: E.pop });
  toastT = setTimeout(() => gsap.to(t, { y: 0, duration: D.medium2, ease: E.in }), 2200);
}
$$(".game").forEach((b) => b.addEventListener("click", () => toast(`«${b.dataset.game}» — экран появится здесь`)));

function openSheet(sel) {
  if (open) closeSheet();
  open = $(sel);
  $("#dim").classList.add("on");
  gsap.fromTo(open, { yPercent: 105, autoAlpha: 1 }, { yPercent: 0, duration: RM ? 0.01 : 0.45, ease: E.pop, overwrite: true });
  if (MOVE) {
    gsap.fromTo(open.querySelector(".rib"), { scale: 0.3, y: 30 }, { scale: 0.74, y: 0, duration: D.long3, delay: 0.16, ease: E.popStrong });
    gsap.fromTo(open.querySelector(".x"), { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: D.long1, delay: 0.3, ease: E.pop });
  }
}
function closeSheet() {
  if (!open) return;
  const o = open;
  open = null;
  $("#dim").classList.remove("on");
  gsap.to(o, { yPercent: 105, duration: RM ? 0.01 : 0.26, ease: E.in, overwrite: true, onComplete: () => gsap.set(o, { autoAlpha: 0 }) });
}
$("#dim").addEventListener("click", closeSheet);
$$("[data-close]").forEach((b) => b.addEventListener("click", closeSheet));

function shop(pop) {
  $("#packs").innerHTML = S.packs
    .map((p, i) => {
      const k = p.n === 1 ? 1 : p.n <= 5 ? 3 : 5;
      const stack = [...Array(k)]
        .map(
          (_, j) =>
            `<img src="../art/tk_body.png" alt="" style="transform:translate(${(j - (k - 1) / 2) * 6}px,${-j * 1.2}px) rotate(${(j - (k - 1) / 2) * 9}deg)">`,
        )
        .join("");
      return (
        `<button class="pack${i === S.pick ? " on" : ""}" data-i="${i}" aria-label="${p.n}"><img class="ok" src="../art/ui_check.png" alt=""><span class="stack">${stack}</span>` +
        `<span class="n" data-n="×${p.n}"></span><span class="pr"><img src="../art/fx_star.png" alt=""><span data-pr="${p.stars}"></span></span></button>`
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
  openSheet("#shop");
  shop();
});
// star balance: the tag counts down; a tap opens "almost enough" (for now still the funnel's own page)
{
  let left = 72 * 3600 - 7;
  const f = (n) => String(n).padStart(2, "0"),
    tick = () => {
      left = Math.max(0, left - 1);
      $("#burnt").textContent = `${f((left / 3600) | 0)}:${f((left / 60) % 60 | 0)}:${f(left % 60)}`;
    };
  tick();
  setInterval(tick, 1000);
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
$("#offer").addEventListener("click", () => {
  openSheet("#offerSheet");
  const b = $("#offBuy");
  layerBtn(b, { bulbs: 22 });
  put($("#offBuyTxt"), "КУПИТЬ ВИДЕО", "btnGreen", { fit: b.offsetWidth * 0.62, tone: { size: 22, sw: 4, depth: 3 } });
});
$("#offBuy").addEventListener("click", () => {
  closeSheet();
  toast("Здесь откроется бот с покупкой видео");
});

setInterval(() => {
  S.offer = Math.max(0, S.offer - 1);
  S.wait = Math.max(0, S.wait - 1);
  put($("#offtm"), hms(S.offer), "gold", { tone: { size: 13, sw: 2.5, depth: 2 } });
  put($("#offBigTm"), hms(S.offer), "gold", { tone: { size: 19, sw: 3.5, depth: 3 } });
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
window.lbTest = { S, state, openSheet, closeSheet, shop };

// show the screen only when the wheel inside has drawn itself too and every picture the screen is framed with has come: the plates and
// borders of the first screen (they are CSS pictures, so the page does not wait for them by itself) and the page's own images. Without
// that the offer would show first with no frame and the frame would pop in. The wait is cut at 6 s for the wheel and 25 s for the pictures,
// so a lost file never leaves the screen blank. The pictures below the first screen are asked for after it is shown.
{
  const t0 = performance.now(),
    got = (i) => new Promise((ok) => (i.complete ? ok() : (i.addEventListener("load", ok), i.addEventListener("error", ok)))),
    FRAMES = ["button2", "bt_glass", "panel", "cx_base", "rd_green", "tk_cross", "bt_on"].map((n) =>
      Object.assign(new Image(), { src: `../art/${n}.png` }),
    );
  let picsOk = false;
  Promise.all([...FRAMES, ...$$("img[src]")].map(got)).then(() => (picsOk = true));
  const wait = () => {
    let ok = false;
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
    } else setTimeout(wait, 60);
  };
  wait();
}
