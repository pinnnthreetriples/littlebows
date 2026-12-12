import { D, E } from "../ds/tokens.js";
import { gsap, $, Q, live, backdrop, topbar, lamp, put, rigHTML, bar, clock, intro, toast, TX } from "./kit.js";
import { almost, why } from "./sheets.js";
const A = "../art/",
  app = $("#app");
backdrop(app);
const TOP = Q.has("top"),
  WAIT = Q.get("daily") === "wait",
  LIVE = Q.get("super") === "live";
const top = topbar(app, { stars: +(Q.get("bal") || (TOP ? 0 : 15)), tries: 2, burn: Q.has("burn") ? 72 * 3600 - 3 : 0 });
const star = `<img src="${A}fx_star.png" alt="">`,
  el = (cls, html) => {
    const d = document.createElement("section");
    d.className = cls;
    d.innerHTML = html;
    app.appendChild(d);
    return d;
  };

// 11. daily spin
const wheelWin = `<div class="wwin"><iframe src="../index.html?home=1" title="Колесо" tabindex="-1" aria-hidden="true"></iframe></div>`,
  watch = `<span class="watch"><img class="k" src="${A}sw_btn.png" alt=""><img class="c" src="${A}sw_case.png" alt=""><img class="h" src="${A}sw_hand.png" alt=""></span>`,
  dailyTag = WAIT
    ? `<div class="tcap cap"><i class="sheen"></i><span class="in">${watch}<span class="tm"></span></span></div>`
    : '<div class="badge jel"><span class="in"></span></div>';
const daily = el(
  `card pnl daily${WAIT ? " wait" : ""}`,
  `<div class="row"><div class="wbox"><i class="halo"></i>${wheelWin}<span class="zz"></span></div>
<div class="txt"><span class="t1"></span><span class="t2"></span>${dailyTag}</div></div><button class="cta"></button>`,
);
{
  const w = $(".txt", daily).clientWidth - 22;
  TX.shine(put($(".t1", daily), "ЕЖЕДНЕВНЫЙ", "gold", 17, { fit: w }), { delay: 1.5, rest: 4 });
  put($(".t2", daily), "СПИН", "gold", 22, { fit: w });
  if (WAIT) {
    clock($(".tm", daily), 5 * 3600 + 12 * 60 + 44, 15);
    put($(".zz", daily), "Z", "name", 16);
  } else put($(".badge .in", daily), "ДОСТУПЕН", "btnGreen", 11.5);
  const b = $(".cta", daily);
  lamp(b, WAIT ? "ЗАВТРА" : "КРУТИТЬ", { idle: !WAIT, size: 21 });
  if (WAIT) b.classList.add("off");
  b.onclick = () => (location.href = "../index.html");
  // the wheel page inside is ours: only the wheel is kept, and it is fitted to the box
  const fr = $("iframe", daily),
    bare = () => {
      try {
        const d = fr.contentDocument;
        if (!d || d.getElementById("bare")) return;
        const s = d.createElement("style");
        s.id = "bare";
        s.textContent =
          "html,body,.screen{background:none!important}body>div:not(.screen),#fx,.spin,.demo,.haze,.vig,.glow,.rays,[class*=music],[id*=music],.snd,#snd{display:none!important}";
        d.head.appendChild(s);
      } catch (e) {
        /* same origin only */
      }
    };
  fr.addEventListener("load", bare);
  bare();
  const fit = () => {
    const bx = $(".wbox", daily);
    $(".wwin", daily).style.transform = `scale(${Math.min(bx.clientWidth, bx.clientHeight) / 372})`;
  };
  fit();
  new ResizeObserver(fit).observe($(".wbox", daily));
}

// 9. super prize scale
const spTag = LIVE
  ? '<div class="livec jel pink"><span class="in"><i class="dot"></i><span class="t"></span></span></div>'
  : `<span class="val"><span class="n"></span>${star}</span>`;
const sp = el(
  `card pnl${LIVE ? " live" : ""}`,
  `<div class="hd"><span class="ic">${rigHTML("s100", 46)}</span><span class="ttl"></span>${spTag}</div><div class="slot"></div>
<div class="ft"><span class="cap2">${LIVE ? "собрано 200 из 200" : "оплачено 20 из 200"}</span><span class="cap2">${LIVE ? 'итоги через <span class="n"></span>' : "до розыгрыша 180"}</span></div>`,
);
put($(".ttl", sp), "СУПЕР-ПРИЗ", "gold", 16, { fit: LIVE ? 120 : 150 });
if (LIVE) {
  put($(".livec .t", sp), "РОЗЫГРЫШ ИДЁТ", "btnViolet", 9.5);
  clock($(".ft .n", sp), 14 * 60 + 32, 10.5);
} else put($(".val .n", sp), "20/200", "price", 15);
$(".slot", sp).appendChild(
  bar({ p: LIVE ? 1 : 0.1, tn: LIVE ? "pink" : "gold", ticks: 9, marker: `<img class="mkst" src="${A}rb_star.png" alt="">` }),
);

// 10. credit towards full access
const fa = el(
  "card pnl",
  `<div class="hd"><span class="ic">${rigHTML("lock", 44)}</span><span class="ttl"></span><span class="val"><span class="n"></span>${star}</span></div><div class="slot"></div>
<div class="ft"><span class="cap2">оплачено <span class="n a"></span></span><span class="cap2">осталось <span class="n b"></span></span></div>`,
);
put($(".ttl", fa), "ПОЛНЫЙ ДОСТУП", "gold", 14, { fit: 170 });
put($(".val .n", fa), "900", "price", 15);
put($(".n.a", fa), "240", "btnGreen", 13);
put($(".n.b", fa), "660", "gold", 13);
$(".slot", fa).appendChild(bar({ p: 240 / 900, ticks: 8, marker: `<img class="mkst" src="${A}ui_check.png" alt="">` }));

intro(
  gsap
    .timeline()
    .from(top.el.children, { y: -30, opacity: 0, duration: D.long1, stagger: 0.06, ease: E.pop })
    .from(".card", { y: 40, opacity: 0, duration: D.long2, stagger: 0.1, ease: E.pop }, 0.15),
);
// 6. top-up: stars fly from the middle of the screen into the balance, then the burn tag drops down under it
if (TOP)
  setTimeout(
    () => {
      const from = $(".wbox", daily);
      top.addStars(15, from, { done: () => top.setBurn(72 * 3600) });
      if (!live) top.setBurn(72 * 3600);
    },
    live ? 1100 : 0,
  );
top.cap.addEventListener("click", () => almost({ have: top.S.stars, order: Q.get("ord") || "video" }).show());
if (Q.get("sheet") === "almost") almost({ have: 15, order: Q.get("ord") || "video" }).show();
if (Q.get("sheet") === "why") why().show();
