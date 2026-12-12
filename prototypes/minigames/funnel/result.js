// Result overlay for both wheels: ribbon, the prize rig, the value in our letters, one lamp button.
import { D, E } from "../ds/tokens.js";
import { burst as throwPieces } from "../ds/dom-burst.js";
import { gsap, $, TX, put, rig, ribbon, lamp, intro, live, sfx, clock, STILL } from "./kit.js";
const A = "../art/";
export const RES = {
  try1: {
    rib: "ПОВЕЗЛО!",
    tn: "common",
    rays: "rays_common",
    rig: "tk",
    val: "+1 ПОПЫТКА",
    ln: "Ещё одна прокрутка уже на счету",
    btn: "КРУТИТЬ",
    tier: 0,
    tries: 1,
  },
  try3: {
    rib: "ОТЛИЧНО!",
    tn: "rare",
    rays: "rays_rare",
    rig: "tk3",
    val: "+3 ПОПЫТКИ",
    ln: "Три прокрутки уже на счету",
    btn: "КРУТИТЬ",
    tier: 1,
    tries: 3,
  },
  empty: { rib: "НЕ ПОВЕЗЛО", tn: "empty", rays: "", rig: "emp", val: "", ln: "Повезёт в следующий раз!", btn: "ПОНЯТНО", violet: true, tier: -1 },
  startry: {
    rib: "РЕДКИЙ ПРИЗ",
    tn: "epic",
    rays: "rays_epic",
    rig: "stk",
    val: "ЗВЁЗДНАЯ ПОПЫТКА",
    ln: "Крути звёздное колесо — призы до <b>100 звёзд</b>",
    btn: "К ЗВЁЗДАМ",
    tier: 2,
    go: "wheel.html?w=star",
  },
  welcome: {
    rib: "ПОДАРОК",
    tn: "",
    rays: "winrays",
    rig: "s10",
    val: "+15",
    star: true,
    burn: 72 * 3600,
    ln: "Приветственные звёзды. Успей потратить — они сгорят",
    btn: "ПОТРАТИТЬ",
    tier: 2,
    stars: 15,
  },
};
for (const [n, tn, rays, tier] of [
  [2, "common", "rays_common", 0],
  [5, "common", "rays_common", 0],
  [10, "rare", "rays_rare", 1],
  [20, "rare", "rays_rare", 1],
  [50, "epic", "rays_epic", 2],
  [100, "", "winrays", 3],
])
  RES[`s${n}`] = {
    rib: n >= 100 ? "ДЖЕКПОТ!" : "ЗВЁЗДЫ!",
    tn,
    rays,
    rig: `s${n}`,
    val: `+${n}`,
    star: true,
    ln: "Звёзды летят на твой баланс",
    btn: "ЗАБРАТЬ",
    tier,
    stars: n,
  };

// showResult(id, { top (topbar api), onClose }) -> element
export function showResult(id, { top, onClose, onBtn } = {}) {
  const c = RES[id],
    el = document.createElement("div");
  el.className = `res t-${c.tn || "legend"}`;
  const rays = c.rays
      ? `<div class="ry" style="background-image:url(${A}${c.rays}.jpg)"></div><div class="ry b" style="background-image:url(${A}${c.rays}.jpg)"></div>`
      : "",
    watch = `<span class="watch"><img class="k" src="${A}sw_btn.png" alt=""><img class="c" src="${A}sw_case.png" alt=""><img class="h" src="${A}sw_hand.png" alt=""></span>`,
    burnCap = c.burn
      ? `<div class="bcap cap shadow"><span class="in">${watch}<span class="cap2">сгорят через</span><span class="tm"></span><img class="fl" src="${A}sw_flame.png" alt=""></span></div>`
      : "";
  el.innerHTML = `<div class="dark"></div>${rays}<div class="cf"></div>
<div class="col"><div class="hero"><i class="halo"></i><span class="hw"></span></div><div class="val"><span class="v"></span></div>
<div class="orn"><b></b><img src="${A}fx_star.png" alt=""><b></b></div>${burnCap}
<p class="sub">${c.ln}</p><span class="sp2"></span><button class="cta"></button></div>`;
  const col = $(".col", el),
    rb = ribbon(c.rib, c.tn, 0.9);
  col.prepend(rb);
  document.body.appendChild(el);
  const hero = $(".hw", el),
    hsz = Math.max(170, Math.min(250, $(".hero", el).clientHeight * 0.86));
  hero.appendChild(rig(c.rig, hsz));
  const long = c.val.length > 10,
    v = c.val ? put($(".v", el), c.val, "gold", long ? 30 : 46, { fit: Math.min(340, innerWidth - 40) }) : null;
  if (!c.val) $(".val", el).style.display = "none";
  if (c.star)
    $(".val", el).insertAdjacentHTML(
      "beforeend",
      `<span class="stz"><span class="w"><img src="${A}rb_star.png" alt=""></span><i class="gt"></i></span>`,
    );
  if (c.burn) clock($(".bcap .tm", el), c.burn, 19);
  const btn = $(".cta", el);
  lamp(btn, c.btn, { violet: c.violet, idle: true });
  const cf = $(".cf", el),
    W = innerWidth,
    H = innerHeight;
  // confetti falls, coins and stars burst from the prize
  function confetti(n) {
    for (let k = 0; k < n; k++) {
      const i = document.createElement("img");
      i.src = `${A}c${k % 6}.png`;
      const s = 14 + Math.random() * 20;
      i.style.width = `${s}px`;
      cf.appendChild(i);
      gsap.fromTo(
        i,
        { x: Math.random() * W, y: -40, rotation: Math.random() * 360, scaleY: 1 },
        {
          y: H + 40,
          x: `+=${(Math.random() - 0.5) * 160}`,
          rotation: `+=${(Math.random() - 0.5) * 900}`,
          duration: D.loop6 + Math.random() * 2.4,
          delay: Math.random() * 2.2,
          ease: E.linear,
          repeat: c.tier >= 2 ? 2 : 0,
          onComplete: () => i.remove(),
        },
      );
      gsap.to(i, { scaleY: -1, duration: D.medium3 + Math.random() * 0.4, repeat: -1, yoyo: true, ease: E.wave });
    }
  }
  function burst(n, what) {
    const b = hero.getBoundingClientRect();
    throwPieces(cf, {
      image: `${A}${what}.png`,
      count: n,
      origin: { x: b.left + b.width / 2, y: b.top + b.height / 2 },
      size: [18, 18],
      speed: [150, 190],
      time: [1, 0.6],
      spread: 2.6,
      fall: 320,
      fade: { before: 0.25, duration: D.medium2 },
      delay: 0.25,
      each: () => sfx.coin(),
    });
  }
  intro(
    gsap
      .timeline()
      .fromTo($(".dark", el), { opacity: 0 }, { opacity: 1, duration: D.medium3 })
      .fromTo($$r(el, ".ry"), { scale: 0.2, opacity: 0 }, { scale: 1, opacity: (i) => (i ? 0.5 : 1), duration: D.xlong2, ease: E.pop }, 0.1)
      .fromTo(hero, { scale: 0, y: 120, rotation: -14 }, { scale: 1, y: 0, rotation: 0, duration: D.xlong2, ease: E.pop }, 0.15)
      .fromTo(rb, { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: D.long3, ease: E.pop }, 0.35)
      .add(() => {
        if (c.tier >= 0) {
          sfx.win(c.tier);
          if (live) {
            confetti(c.tier >= 2 ? 34 : 16);
            burst(8 + c.tier * 8, c.star || c.tier >= 2 ? "fx_star" : "fx_coin");
          }
        } else sfx.lose();
      }, 0.5)
      .add(v && !STILL ? TX_slam(v) : gsap.timeline(), 0.7)
      .from($$r(el, ".val .stz, .orn, .bcap, .sub"), { y: 16, opacity: 0, duration: D.medium4, stagger: 0.08, ease: E.pop }, 0.85)
      .fromTo(btn, { scale: 0 }, { scale: 1, duration: D.long2, ease: E.popStrong }, 1.15),
  );
  if (v && live) {
    TX.live(v, { amp: 5, rot: 1.6 });
    TX.shine(v, { delay: 2, rest: 3 });
    gsap.to(hero, { y: -6, duration: D.loop2, ease: E.wave, repeat: -1, yoyo: true, delay: 1 });
  }
  const close = () => {
    gsap.to(el, {
      opacity: 0,
      duration: D.medium3,
      onComplete: () => {
        el.remove();
        onClose && onClose(c);
      },
    });
  };
  btn.addEventListener("click", () => {
    if (onBtn && onBtn(c, el, close) === true) return;
    if (c.stars && top) {
      btn.classList.add("off");
      top.el.style.zIndex = 30;
      top.addStars(c.stars, hero, {
        done: () =>
          setTimeout(() => {
            top.el.style.zIndex = "";
            if (c.burn) top.setBurn(c.burn);
            close();
          }, 500),
      });
      return;
    }
    if (c.tries && top && top.S.tries !== null) top.setTries(top.S.tries + c.tries);
    if (c.go) {
      location.href = c.go;
      return;
    }
    close();
  });
  return el;
}
const $$r = (r, s) => [...r.querySelectorAll(s)];
function TX_slam(r) {
  const tl = gsap.timeline();
  tl.add(() => sfx.slam(), 0)
    .fromTo(r.el, { scale: 1.7, opacity: 0 }, { scale: 1, opacity: 1, duration: D.short4, ease: E.inStrong }, 0)
    .fromTo(r.hots, { opacity: 1 }, { opacity: 0, duration: D.long4, ease: E.out, stagger: { each: 0.03, from: "center" } }, 0.15)
    .fromTo(
      r.letters,
      { scaleX: 1.2, scaleY: 0.78 },
      { scaleX: 1, scaleY: 1, duration: D.xlong2, ease: E.springStrong, stagger: { each: 0.028, from: "center" } },
      0.16,
    );
  return tl;
}
