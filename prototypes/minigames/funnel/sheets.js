// Two sheets of the funnel: "almost enough" (three offers with what is left to pay) and "why do I need tries".
import { $, $$, put, rigHTML, sheet, closeSheet, bar, small } from "./kit.js";
import { STATE, ON, buyTries, refreshState } from "../net/live.js";
import { openPay } from "../net/frame.js";
import { topup } from "../shell/profile/wallet.js";
import { pic } from "../ds/webp.js";
const A = "../art/",
  star = (c = "") => `<img class="${c}" src="${pic(A, "fx_star")}" alt="">`;
// the demo's own numbers, shown only when nobody is signed in (a browser, a filming script)
const DEMO = {
  try1: { rig: "tk", name: "ПОПЫТКА", price: 20, count: 1 },
  try5: { rig: "tk3", name: "5 ПОПЫТОК", price: 90, hot: true, count: 5 },
  video: { rig: "vid", name: "ВИДЕО", price: 60 },
};
// signed in: every price is the server's (STATE.tries: the price of one try and the packs). The server states no star price of a
// video, so that offer is not shown rather than shown with an invented number.
const real = () => {
  const t = STATE.tries,
    one = t.price_stars ?? STATE.spin_price,
    five = t.packs?.find((k) => k.count === 5)?.stars ?? 5 * one;
  return { try1: { ...DEMO.try1, price: one }, try5: { ...DEMO.try5, price: five } };
};

// order: "video" = video first, "try" = one try first; the highlighted pack of five always sits in the middle
export function almost({ have = ON ? (STATE.stars ?? 0) : 15, order = "video" } = {}) {
  const OFFERS = ON ? real() : DEMO,
    ids = (order === "video" ? ["video", "try5", "try1"] : ["try1", "try5", "video"]).filter((id) => OFFERS[id]);
  // a row the player can already pay for is not "almost": it says so, and when every row is such the sheet says it too
  const ok = (id) => have >= OFFERS[id].price,
    short = ids.some((id) => !ok(id)),
    stz = `<span class="stz"><span class="w"><img src="${pic(A, "rb_star")}" alt=""></span><i class="gt"></i></span>`;
  const el = sheet({
    title: short ? "ПОЧТИ ХВАТАЕТ" : "ХВАТАЕТ",
    html:
      `<div class="have" data-in><span class="cap2">у тебя</span>${stz}<span class="n"></span>${short ? '<span class="cap2">— осталось чуть-чуть</span>' : ""}</div>` +
      '<div class="offs"></div><p class="err" role="alert" hidden></p>',
  });
  put($(".have .n", el), have, "gold", 20);
  let busy = false;
  const err = $(".err", el),
    // signed in, a row does its thing: a try the stars cover is spent by a spin (the page under the sheet starts it); a Stars pack of
    // several tries is an invoice; a short row opens the invoice of the smallest top-up pack that covers what is missing. After a
    // payment the page under the sheet gets the new numbers.
    act = async (id, o) => {
      busy = true;
      err.hidden = true;
      el.classList.add("busy");
      try {
        if (ok(id) && o.count === 1) {
          parent.postMessage("almost-spin", location.origin);
          return closeSheet();
        }
        let paid;
        if (ok(id)) paid = await openPay((await buyTries(o.count, "stars")).url, true);
        else {
          const packs = [...(STATE.topup?.packs ?? [])].sort((a, b) => a - b),
            need = o.price - have;
          paid = await topup(packs.find((n) => n >= need) ?? packs[packs.length - 1]);
        }
        if (!paid) return;
        parent.postMessage({ type: "almost-paid", ...(await refreshState()) }, location.origin);
        closeSheet();
      } catch (e) {
        err.textContent = e.status ? e.message : "Нет связи. Попробуйте ещё раз";
        err.hidden = false;
      } finally {
        busy = false;
        el.classList.remove("busy");
      }
    };
  for (const id of ids) {
    const o = OFFERS[id],
      b = document.createElement("button");
    b.className = `ofr${o.hot ? " hot" : ""}`;
    b.setAttribute("data-in", "");
    const fine = ok(id);
    b.setAttribute("aria-label", `${o.name}: ${o.price} звёзд, ${fine ? "хватает" : `доплатить ${o.price - have}`}`);
    const tag = o.hot ? '<i class="glw"></i><span class="tagb jel gold"><span class="in"></span></span>' : "",
      mid = `<span class="mid"><span class="r1"><span class="nm"></span><span class="pr"><span class="p"></span>${star()}</span></span></span>`;
    b.innerHTML = `${tag}<span class="ic">${rigHTML(o.rig, 54)}</span>${mid}<span class="pay">${fine ? "" : '<span class="cap2">доплатить</span>'}</span>`;
    put($(".nm", b), o.name, o.hot ? "gold" : "name", 12.5, { fit: Math.min(innerWidth, 430) - (fine ? 300 : 272) });
    put($(".p", b), o.price, "price", 13);
    if (o.hot) put($(".tagb .in", b), "ВЫГОДНО", "btnGreen", 9.5);
    $(".mid", b).appendChild(bar({ p: Math.min(1, have / o.price), tn: "gold" }));
    const pay = fine
      ? small("ХВАТАЕТ", {
          kind: o.hot ? "jel" : "cap",
          size: 11,
          style: o.hot ? "btnGreen" : "gold",
          icon: `<img class="ck" src="${pic(A, "ui_check")}" alt="">`,
        })
      : small(String(o.price - have), { kind: o.hot ? "jel" : "cap", size: 15, style: o.hot ? "btnGreen" : "gold" });
    if (!fine) $(".in", pay).insertAdjacentHTML("beforeend", star());
    $(".pay", b).appendChild(pay);
    if (ON) b.addEventListener("click", () => !busy && act(id, o));
    $(".offs", el).appendChild(b);
  }
  return el;
}

const ODDS = [
  ["emp", ""],
  ["s2", "2"],
  ["s2", "5"],
  ["s10", "10"],
  ["s10", "20"],
  ["s50", "50"],
  ["s100", "100"],
  ["chest", ""],
];
export function why() {
  const odds = ODDS.map(
    ([k, n], i) =>
      `<div class="oc" style="--d:${(-i * 0.45).toFixed(2)}s">${rigHTML(k, 36)}<span class="n" data-n="${n}" data-e="${k === "emp" ? "ПУСТО" : "СУНДУК"}"></span></div>`,
  ).join("");
  const el = sheet({
    title: "ЗАЧЕМ ПОПЫТКИ?",
    tn: "epic",
    cta: "ПОНЯТНО",
    violet: true,
    html: `<div class="flow" data-in style="padding-top:14px">
<div class="st"><span class="pic">${rigHTML("vid", 62)}<span class="lk">${rigHTML("lock", 34)}</span></span><span class="tt" data-t="ПРОДАЛ"></span></div><i class="chev"></i>
<div class="st"><span class="pic">${rigHTML("stk", 70)}</span><span class="tt" data-t="ПОПЫТКА"></span></div><i class="chev" style="animation-delay:-.7s"></i>
<div class="st"><span class="pic">${rigHTML("s100", 66)}</span><span class="tt" data-t="ДО 100"></span></div></div>
<p class="sub" data-in><b>Продал видео</b> — получил <b>звёздную попытку</b>.<br>На звёздном колесе призы <b>до 100 звёзд</b>.</p>
<div class="odds" data-in><div class="hd"><b></b><span class="cap2">призы звёздного колеса</span><b></b></div><div class="gr">${odds}</div></div>`,
  });
  $$("[data-t]", el).forEach((e) => put(e, e.dataset.t, "name", 11));
  $$("[data-n]", el).forEach((e) => {
    if (e.dataset.n) put(e, e.dataset.n, "gold", 13);
    else put(e, e.dataset.e, "name", 8.5);
  });
  return el;
}
