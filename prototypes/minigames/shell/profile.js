// THE PROFILE: the player's wallet. Stars (large, with «Пополнить»), tries, keys, the total won, the history of moves and a
// short «how it works». Real numbers come from the server through net/live.js; outside Telegram the demo numbers stay.
import { D, E } from "../ds/tokens.js";
import { REDUCED } from "../ds/env.js";
import { STATE, ON, tries, call, onFresh } from "../net/live.js";
import { dev } from "../net/mode.js";
import { pic } from "../ds/webp.js";
import { room } from "../room/keys.js";
import { gsap, $, $$, Q, put, backdrop, ribbon, small, sheet, closeSheet, rigHTML, intro, toast, ready } from "../funnel/kit.js";
import { tgInit, tgBack } from "../net/tg.js";
import { OURS, UP } from "../net/frame.js";
import { loadHistory, topup, refresh, tg } from "./profile/wallet.js";

const A = "../art/",
  img = (n, c = "") => `<img class="${c}" src="${pic(A, n)}" alt="">`,
  star = (c = "") => img("rb_star", c),
  app = $("#app"),
  // Lying in the home's frame (shell/pages.js, ?in=1): the home owns the history and Telegram's back button, and the page leaves it by asking.
  FRAMED = OURS && Q.has("in"),
  SEARCH = location.search.replace(/([?&])in=1(&|$)/, (_, a, b) => (b ? a : "")),
  BACK = `v3.html${SEARCH}`;
backdrop(app);
tgInit();

// the live numbers; every one has its demo value
const W = ON
  ? {
      stars: STATE.stars ?? 0,
      keys: STATE.keys ?? 0,
      tries: tries(),
      won: STATE.won_total ?? 0,
      price: STATE.spin_price ?? STATE.tries?.price_stars ?? 25,
    }
  : { stars: 15, keys: room.keys, tries: 2, won: 340, price: 25 };
const PACKS = (ON && STATE.topup?.packs?.length ? STATE.topup.packs : [50, 100, 250, 500]).slice(0, 6);
tgBack(() => $(".pf-top .bk").click()); // Telegram's back button does what the arrow does (in the home's frame tg.js leaves it to the home)
const user = tg()?.initDataUnsafe?.user,
  name = user?.first_name || "Игрок";

app.insertAdjacentHTML(
  "beforeend",
  `<header class="top pf-top"><a class="bk" href="${BACK}" aria-label="Назад"></a><div class="pf-rib"></div><span class="sp"></span><span class="gslot"></span></header>
<section class="card pnl pf-me"><span class="pf-av"><i class="rng"></i><span class="ph"></span><i class="gt g1"></i><i class="gt g2"></i></span>
<span class="who"><span class="pnm"></span><span class="cap2">твой кошелёк</span></span><span class="deco">${star()}${star()}${star()}</span></section>
<section class="card pnl pf-main"><span class="coin"><span class="glow"></span>${star("big")}<i class="gt g1"></i><i class="gt g2"></i><i class="gt g3"></i></span>
<span class="bl"><span class="cap2">звёзды на счету</span><span class="pn" id="stars"></span></span>
<button class="add" id="topup"></button>
<p class="price">1 вращение = <b id="price"></b>${star("mini")}</p></section>
<div class="pf-row">

<section class="card pnl pf-mini"><span class="ico tk">
<span class="tkt">${img("tk_body", "bd")}${img("fx_star", "sr")}</span></span><span class="pn" id="tries"></span><span class="cap2">попытки</span></section>
<section class="card pnl pf-mini"><span class="ico ky">${img("nt_key", "ke")}<i class="gt"></i></span><span class="pn" id="keys"></span><span class="cap2">ключи</span></section>
<section class="card pnl pf-mini"><span class="ico wn">${img("st_coin", "cn")}${star("sr")}<i class="gt"></i></span><span class="pn" id="won"></span><span class="cap2">выиграно</span></section>
</div>
<section class="card pnl pf-hist"><div class="hd"><span class="ttl"></span></div><div class="list" id="list"></div><div class="more" id="more"></div></section>
<section class="card pnl pf-how"><div class="hd"><span class="ttl"></span></div>
<div class="steps"><span class="sp"><span class="pc"><span class="mw"><i class="disc"></i>${img("hub", "mh")}</span></span><span class="t">Крути колесо</span></span><i class="chv"></i>
<span class="sp"><span class="pc">${rigHTML("vid", 62)}</span><span class="t">Выиграй видео</span></span><i class="chv"></i>
<span class="sp"><span class="pc ky">${img("nt_key", "ke")}<i class="gt"></i></span><span class="t">Продай видео — получи ключ</span></span></div>
<p class="foot">1 видео = 1 ключ. Ключ открывает секретную комнату.</p></section>`,
);

$(".pf-rib", app).replaceChildren(ribbon("ПРОФИЛЬ", "", 0.74));
// the arrow asks the home to close the layer (one history step back, animated); capture phase, so the link's own navigation never starts
if (FRAMED)
  $(".pf-top .bk", app).addEventListener(
    "click",
    (e) => {
      e.preventDefault();
      try {
        UP.__lbPages.back();
      } catch {
        UP.location.href = BACK; // the home has no handle (it was not built to hold us): leave the old way
      }
    },
    true,
  );
// the owner (and only the owner: the room's admin route answers 200) gets a gold gear that opens the editor of the wheels; for anyone else the
// answer is 401 or 403 and nothing is shown, no error either
// its place is kept from the first paint (the slot), and a player who was the owner last time sees the gear at once: the answer only confirms it
const OWNER = "lbOwner",
  slot = $(".gslot", app);
let gear = null;
const showGear = (pop) => {
  if (gear) return;
  gear = slot.appendChild(document.createElement("a"));
  gear.className = "ib gold gear";
  gear.href = `../admin/editor.html${SEARCH}`;
  gear.target = "_top"; // the editor is a page of its own, never inside the home's frame
  gear.setAttribute("aria-label", "Редактор колёс");
  if (pop) intro(gsap.from(gear, { scale: 0, rotation: -90, duration: D.long1, ease: E.pop }));
};
if (ON) {
  if (localStorage.getItem(OWNER) === "1") showGear(false);
  call("/api/admin/room").then(
    () => {
      localStorage.setItem(OWNER, "1");
      showGear(true);
    },
    () => {
      localStorage.setItem(OWNER, "0");
      gear?.replaceWith();
      gear = null;
    },
  );
}
const photo = user?.photo_url;
if (photo) $(".pf-av .ph", app).style.backgroundImage = `url("${photo}")`;
else {
  $(".pf-av .ph", app).classList.add("none");
  put($(".pf-av .ph", app), [...name][0].toUpperCase(), "gold", 34);
}
put($(".who .pnm", app), name, "name", 22, { fit: 190 });
put($(".pf-hist .ttl"), "ИСТОРИЯ", "gold", 16);
put($(".pf-how .ttl"), "КАК ЭТО РАБОТАЕТ", "gold", 13, { fit: 300 });
put($("#price"), W.price, "gold", 13);
const add = $("#topup");
add.innerHTML = '<span class="in"></span>';
add.className = "sb jel gold add";
add.insertAdjacentHTML("afterbegin", '<i class="sheen"></i>');
put($(".in", add), "ПОПОЛНИТЬ", "btnGreen", 12);

// numbers: shown in our letters, counted up when they change
const shown = {};
// a long number shrinks to its plate (fit), so it never reaches the neighbours' titles
const SIZE = { stars: 40, tries: 20, keys: 20, won: 20 },
  FIT = { stars: 170, tries: 66, keys: 66, won: 66 };
function show(id, v, size) {
  shown[id] = v;
  put($(`#${id}`), String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, " "), "gold", size, { fit: FIT[id] });
}
function count(id, to) {
  if (shown[id] === to) return; // already on the plate: nothing is rebuilt and no tween reads the page's styles
  const o = { v: shown[id] ?? 0 };
  gsap.killTweensOf(o);
  if (REDUCED) return show(id, to, SIZE[id]);
  gsap.to(o, { v: to, duration: D.xlong2, ease: E.out, onUpdate: () => show(id, o.v, SIZE[id]), onComplete: () => show(id, to, SIZE[id]) });
  gsap.fromTo($(`#${id}`), { scale: 1.18 }, { scale: 1, duration: D.long3, ease: E.springStrong, overwrite: "auto" });
}
const sync = () => Object.keys(SIZE).forEach((k) => count(k, W[k]));
Object.keys(SIZE).forEach((k) => show(k, W[k], SIZE[k]));

// the top-up sheet: pick a pack, then press the pay button (once: it waits for the server and the invoice)
const sh = sheet({
  title: "ПОПОЛНИТЬ",
  tn: "epic",
  cta: "ОПЛАТИТЬ",
  html: `<p class="sub" data-in>Звёзды придут на счёт сразу после оплаты в Telegram.</p><div class="packs" data-in></div>
<p class="sum" data-in><span class="l">Выбрано</span><b id="sum"></b>${star("mini")}</p>
<p class="err" role="alert" hidden></p>`,
});
const packs = $(".packs", sh),
  err = $(".err", sh);
// the server's refusal stands in the sheet, between the sum and the button: nothing is covered, the button stays pressable
const refuse = (e) => {
  err.textContent = e.status ? e.message : "Нет связи. Попробуйте ещё раз";
  err.hidden = false;
};
let pick = PACKS[Math.min(1, PACKS.length - 1)],
  paying = false;
const choose = (n) => {
  pick = n;
  err.hidden = true;
  put($("#sum", sh), n, "gold", 20);
  $$(".pack", sh).forEach((b) => {
    b.classList.toggle("on", +b.dataset.n === n);
    b.setAttribute("aria-pressed", String(+b.dataset.n === n));
  });
};
for (const n of PACKS) {
  const b = small(String(n), { kind: "jel gold", size: 17, icon: star("pk") });
  b.classList.add("pack");
  b.dataset.n = n;
  b.setAttribute("aria-label", `${n} звёзд`);
  b.insertAdjacentHTML("beforeend", '<i class="tick"></i>');
  b.addEventListener("click", () => !paying && choose(n));
  packs.appendChild(b);
}
async function pay() {
  if (paying) return;
  paying = true;
  err.hidden = true;
  sh.classList.add("busy");
  const n = pick;
  try {
    if (!ON) {
      W.stars += n;
      count("stars", W.stars);
      closeSheet();
      return toast(`+${n} звёзд`);
    }
    if (await topup(n)) {
      closeSheet();
      Object.assign(W, await refresh(W));
      sync();
      history(true);
      toast(`+${n} звёзд`);
    }
  } catch (e) {
    refuse(e);
  } finally {
    paying = false;
    sh.classList.remove("busy");
  }
}
// the sheet's sum and button are set up when the page is built, so the tap only starts the slide
choose(pick);
$(".cta", sh).onclick = pay;
add.addEventListener("click", () => {
  err.hidden = true; // choose() cleared the last refusal on every open
  sh.show();
});

// the history: newest first, the next page when the end comes into view
const list = $("#list"),
  KIND = {
    topup: { ic: () => star("i"), label: "Пополнение" },
    spin: { ic: () => img("tk_body", "i"), label: "Вращение колеса" },
    win: { ic: () => img("st_coin", "i"), label: "Выигрыш в комнате" },
  };
const when = (at) => {
  const d = new Date(typeof at === "number" ? (at < 1e12 ? at * 1000 : at) : at);
  return Number.isNaN(+d) ? "" : d.toLocaleString("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "");
};
function row(it, k) {
  const m = KIND[it.kind] ?? KIND.win,
    r = document.createElement("div");
  r.className = "hr";
  r.style.setProperty("--k", k);
  r.innerHTML = `<span class="ico">${m.ic()}</span><span class="tx2"><b>${m.label}</b><span>${when(it.at)}</span></span>`;
  const s = document.createElement("span");
  s.className = `amt ${it.amount < 0 ? "neg" : "pos"}`;
  s.innerHTML = `${it.amount < 0 ? "−" : "+"}${Math.abs(it.amount)}${star("mini")}`;
  r.appendChild(s);
  return r;
}
function empty() {
  list.innerHTML = `<div class="empty">
<span class="art">${rigHTML("emp", 96)}</span><b>Пока пусто</b>
<span>Пополни счёт или покрути колесо — здесь появятся все движения звёзд.</span></div>`;
}
// Rows scrolled out of the visible area stand still (history.css .away); they go on from the same point when they come back.
const away = new IntersectionObserver((l) => l.forEach((e) => e.target.classList.toggle("away", !e.isIntersecting)), { rootMargin: "100px" });
let next = null,
  busy = false,
  rendered = ""; // what the first page of rows shows now: the same page again changes nothing on screen
async function history(fresh) {
  if (busy) return;
  busy = true;
  const r = await loadHistory(fresh ? null : next, ON, dev("empty"));
  busy = false;
  next = r.next;
  if (fresh) {
    const sig = JSON.stringify(r.items.map((it) => [it.id, it.kind, it.amount, it.at]));
    if (sig === rendered && list.children.length) return; // the page is shown as it is: no rows are rebuilt, no entrance runs again
    rendered = sig;
    away.disconnect();
    list.replaceChildren();
  }
  if (!r.items.length && !list.children.length) return empty();
  const base = list.children.length;
  const rows = r.items.map((it, k) => row(it, base + k));
  list.append(...rows);
  rows.forEach((el) => away.observe(el));
  intro(gsap.from(rows, { y: 22, opacity: 0, duration: D.long1, stagger: 0.05, ease: E.pop }));
  // the end may still be in view after a page: look again, so the next page comes without a scroll
  more.unobserve(end);
  more.observe(end);
}
const end = $("#more"),
  more = new IntersectionObserver((e) => e[0].isIntersecting && next && history(false), { rootMargin: "120px" });
more.observe(end);
history(true);

// The home that holds this page in a frame brings the numbers up to date each time the page is shown again (a top-up, a spin, the game may have
// changed them while it was hidden), and puts the sheets away when the page leaves. Not an assignment to window: a handle nothing else reads.
let freshAt = Date.now();
async function update() {
  if (!ON || paying) return;
  const was = JSON.stringify(W);
  Object.assign(W, await refresh(W));
  // numbers that did not change are not touched (count() skips them); the history is fetched again only when something changed or it is old,
  // and replaces its rows only when the answer differs from what is shown
  sync();
  if (JSON.stringify(W) !== was || Date.now() - freshAt > 30000) history(true);
  freshAt = Date.now();
}
// The home paints this page ahead, once, at 1 % (shell/warm.js): its pictures decoded and its top-up sheet painted where it opens.
async function warm() {
  await Promise.all([...document.images].map((i) => i.decode().catch(() => 0)));
  await sh.warm();
}
// The page was painted from a stored copy and the server says it is stale (net/live.js): numbers are updated in place, never by loading the page
// again. A page that is held (parked in the home's frame, data-held) does nothing at all: update() runs when the home has shown it.
onFresh(() => {
  const go = () => (document.documentElement.dataset.held !== undefined ? 0 : update());
  (window.requestIdleCallback || setTimeout)(go);
});
Object.defineProperty(window, "__lbProfile", { value: { update, reset: closeSheet, warm } });

ready(); // the loading screen of the design system stood until the page was built
intro(
  gsap
    .timeline()
    .from($$(".pf-top > *"), { y: -30, opacity: 0, duration: D.long1, stagger: 0.06, ease: E.pop })
    .from($$(".card", app), { y: 36, opacity: 0, duration: D.long2, stagger: 0.08, ease: E.pop }, 0.12),
);
