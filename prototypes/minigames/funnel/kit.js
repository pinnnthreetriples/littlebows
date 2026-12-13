// Shared parts of the funnel screens: sprite text, the top bar with the star balance, rigs (prizes in layers),
// bars, sheets, flying stars. The numbers a screen shows are given to it by the page (from the server, or the demo's own).
import { D, E } from "../ds/tokens.js";
import { makeText } from "../ds/text.js";
import { ready } from "../ds/ready.js";
import { makeRibbon, ribbonTitle } from "../ds/ribbon.js";
import { layerBtn, pressable, sfx } from "../ds/fx.js";
import { pic } from "../ds/webp.js";
import { dev } from "../net/mode.js";
import { OURS } from "../net/frame.js";
import "../ds/rest.js";
import { tgBack } from "../net/tg.js";
export { sfx };
export const gsap = window.gsap,
  $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const Q = new URLSearchParams(location.search),
  STILL = dev("still");
const DPR = Math.min(window.devicePixelRatio || 1, 3),
  RM = matchMedia("(prefers-reduced-motion: reduce)").matches,
  MOVE = !RM;
if (location.protocol === "file:") location.replace(`http://127.0.0.1:8745/funnel/${location.pathname.split("/").pop()}${location.search}`);
await Promise.all([
  document.fonts.load("900 40px Unbounded", "ЖыAb1"),
  document.fonts.load("800 14px Unbounded", "ЖыAb1"),
  document.fonts.load("800 13px Manrope", "ЖыAb1"),
]);
// the page that imports this file builds itself at once; when its pictures have come the loading screen leaves. A page that must wait
// for the server (or for a scene to start) before it has anything to show says data-ready="page" on <html> and calls ready() itself.
export { ready };
if (document.documentElement.dataset.ready !== "page") queueMicrotask(ready);
export const TX = makeText(DPR),
  TX2 = makeText(Math.min(4, DPR * 2));
// ?still=1: for checking in a hidden tab, where frames do not run: the ticker is driven by a timer and every entrance jumps to its end
if (STILL) {
  gsap.ticker.lagSmoothing(0);
  setInterval(() => gsap.ticker.tick(), 40);
}
export const intro = (tl) => {
  if (STILL || RM) tl.progress(1);
  return tl;
};
export const live = MOVE && !STILL;
const tone = (size) => ({ size, sw: Math.max(2.2, size * 0.1 + 1.4), depth: Math.max(1.5, Math.round(size * 0.1)) });
// put(el, text, style, size, opts): our letters into an element
export function put(el, text, style = "gold", size = 20, opts = {}) {
  const r = (opts.x2 ? TX2 : TX).row(String(text), style, { ...opts, tone: { ...tone(size), ...(opts.tone || {}) } });
  el.replaceChildren(r.el);
  el.classList.add("tx");
  return r;
}
// ---- rigs ------------------------------------------------------------------------------------------------------------
const A = "../art/",
  im = (n, c) => `<img class="${c}" src="${pic(A, n)}" alt="">`;
const RIG = {
  tk: () => im("tk_body", "tkb sh") + im("tk_arrow", "tka") + im("tk_star", "tks"),
  tk3: () => im("tk_body", "tkf l sh") + im("tk_body", "tkf r sh") + im("tk_body", "tkb sh") + im("tk_arrow", "tka") + im("tk_star", "tks"),
  stk: () =>
    im("tks_body", "stb sh") +
    `<span class="sto">${im("fx_star", "")}</span><span class="sto b">${im("fx_star", "")}</span>` +
    im("tk_star", "sts sh") +
    '<i class="gt" style="margin:-48px 0 0 -62px"></i><i class="gt" style="margin:14px 0 0 40px;animation-delay:-1.3s"></i>',
  emp: () => im("eb_box", "ebb sh") + im("eb_lid", "ebl sh") + `<span class="ebo">${im("eb_moth", "ebm")}</span>`,
  // the chest is put together from its parts, each with a motion of its own: rays, back glow, lid, light column, heap, three clappers
  // (body, clapping stick, play sign) that stand INSIDE the box, behind its separate front wall, jumping coins, stars, rising sparks, seam light, box, ruby glow, padlock, crown, dust, glints
  chest: () =>
    '<i class="chry"></i>' +
    im("pc_spark", "chg") +
    im("ch_lid", "chl sh") +
    im("ch_box", "chb sh") +
    '<i class="chy"></i>' +
    im("ch_heap", "chh") +
    [1, 2, 3]
      .map((n) => `<span class="cv cv${n}"><span class="p0">${im("pc_body", "cb")}${im("pc_stick", "cst")}${im("pc_play", "cpl")}</span></span>`)
      .join("") +
    [1, 2, 3, 4].map((n) => im(n === 4 ? "st_coin" : "fx_coin", `cc cc${n}`)).join("") +
    im("fx_star", "cs cs1") +
    im("fx_star", "cs cs2") +
    [1, 2, 3, 4, 5].map((n) => `<i class="cp cp${n}"></i>`).join("") +
    '<i class="chs"></i>' +
    im("ch_front", "chf") +
    '<i class="chr"></i>' +
    `<span class="chk">${im("lk_shackle", "k1")}${im("lk_body", "k2")}${im("lk_hole", "k3")}</span>` +
    im("ch_crown", "chc sh") +
    '<i class="chd chd1"></i><i class="chd chd2"></i><i class="gt" style="margin:-10px 0 0 -70px"></i>' +
    '<i class="gt" style="margin:22px 0 0 46px;animation-delay:-1.1s"></i><i class="gt" style="margin:-4px 0 0 -6px;animation-delay:-1.9s;scale:.7"></i>',
  s2: () => im("rb_star", "s1 sh") + '<i class="gt" style="margin:-52px 0 0 -44px"></i>',
  s10: () =>
    im("rb_star", "s2 sh") +
    im("rb_star", "s3 sh") +
    im("rb_star", "s1 sh") +
    '<i class="gt" style="margin:-62px 0 0 -44px"></i><i class="gt" style="margin:8px 0 0 44px;animation-delay:-1.2s"></i>',
  s50: () =>
    im("st_heap", "sh1 sh") +
    im("st_coin", "sc1") +
    im("rb_star", "s1 sh") +
    '<i class="gt" style="margin:-70px 0 0 -40px"></i><i class="gt" style="margin:6px 0 0 50px;animation-delay:-1.2s"></i>',
  s100: () =>
    im("st_heap2", "sh2 sh") +
    im("st_coin", "sc1") +
    im("rb_star", "s1 sh") +
    im("ch_crown", "chc sh") +
    '<i class="gt" style="margin:-88px 0 0 -70px"></i><i class="gt" style="margin:-4px 0 0 56px;animation-delay:-.8s"></i><i class="gt" style="margin:30px 0 0 -30px;animation-delay:-1.7s"></i>',
  vid: () => im("pc_body", "vb sh") + im("pc_stick", "vs sh") + im("pc_play", "vp"),
  lock: () => im("lk_shackle", "lks sh") + im("lk_body", "lkb sh") + im("lk_hole", "lkh") + '<i class="gt"></i>',
};
RIG.s5 = RIG.s2;
RIG.s20 = RIG.s10;
// rig(kind, px): the prize as an element; px = the size it is shown at (its own box is 160)
export function rig(kind, px = 160, cls = "") {
  const w = document.createElement("span");
  w.className = "rgw";
  w.style.cssText = `position:relative;display:block;flex:none;width:${px}px;height:${px}px`;
  w.innerHTML = `<span class="rg ${kind} ${cls}" style="position:absolute;left:50%;top:50%;margin:-80px;scale:${px / 160}">${RIG[kind]()}</span>`;
  return w;
}
export const rigHTML = (kind, px, cls) => rig(kind, px, cls).outerHTML;

// ---- backdrop, ribbons, buttons --------------------------------------------------------------------------------------
export function backdrop(app, n = 9) {
  app.insertAdjacentHTML("afterbegin", '<div class="bg"></div><div class="rays"></div><div class="dust"></div>');
  if (!MOVE) return;
  const d = $(".dust", app);
  for (let k = 0; k < n; k++) {
    const i = document.createElement("i");
    d.appendChild(i);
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
}
// a ribbon is redrawn every frame only while it can be seen: one taken out of the page is dropped, one hidden (display, visibility,
// opacity of it or of a parent) is skipped; whether it is seen is asked every 12th painting, so the check itself costs nothing
const ribs = [];
let ribN = 0,
  ribMade = 0; // ribMade counts every ribbon ever made (phases and shine delays keep their old order)
const seen = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
// painted 30 times a second by the clock (not by the tick: a 120 Hz screen would still paint 60); the skipped time is added up and handed to the draw
let ribAcc = 0;
gsap.ticker.add((t, d) => {
  ribAcc += d;
  if (ribAcc < 1000 / 30 - 2.5) return;
  const ask = ++ribN % 12 === 0,
    dt = ribAcc / 1000;
  ribAcc = 0;
  for (let i = ribs.length - 1; i >= 0; i--) {
    const r = ribs[i];
    if (!r.el.isConnected) {
      ribs.splice(i, 1);
      continue;
    }
    if (ask || r.vis === undefined) r.vis = seen(r.el);
    if (r.vis) r.draw(dt);
  }
});
// ribbon(text, tone): the cloth ribbon with a title riding its wave. tone: "" red, common (rose), rare (blue), epic (violet), empty (grey)
export function ribbon(text, tn = "", scale = 0.74) {
  const el = document.createElement("div");
  el.className = "rib";
  el.innerHTML = '<div class="sw"><canvas></canvas><div class="tt"></div></div>';
  const r = makeRibbon($("canvas", el), { DPR: Math.min(DPR, 2), tone: tn, still: !live, phase: ribMade * 1.3 });
  r.el = el;
  ribs.push(r);
  ribMade++;
  const row = ribbonTitle(TX, text, tn);
  $(".tt", el).replaceChildren(row.el);
  r.ride(row);
  if (live) TX.shine(row, { delay: 0.8 + ribMade, rest: 3.6, lift: 3 });
  el.style.transform = `scale(${scale})`;
  el.row = row;
  return el;
}
// lamp button (gold frame, glass, lamps): call when the element is in the page
export function lamp(el, text, { violet = false, size = 22, idle = false } = {}) {
  el.classList.add("cta");
  if (!el.querySelector("span")) el.appendChild(document.createElement("span"));
  layerBtn(el, { violet });
  el.classList.toggle("idle", idle);
  const r = put(el.querySelector(":scope > span"), text, violet ? "btnViolet" : "btnGreen", size, { fit: el.offsetWidth * 0.64 });
  if (!el.dataset.pr) {
    el.dataset.pr = 1;
    pressable(el);
  }
  return r;
}
// small jelly / capsule button with our letters
export function small(text, { kind = "jel", size = 11, style, icon = "" } = {}) {
  const b = document.createElement("button");
  b.className = `sb ${kind}`;
  b.innerHTML = `<i class="sheen"></i><span class="in">${icon}<span class="t"></span></span>`;
  put($(".t", b), text, style || (kind.startsWith("jel") ? "btnGreen" : "btnViolet"), size);
  b.style.setProperty("--sl", `${(Math.random() * 3).toFixed(1)}s`);
  b.addEventListener("pointerdown", () => sfx.press());
  return b;
}
export function qmark(size = 38) {
  const b = document.createElement("button");
  b.className = "qb";
  b.style.width = b.style.height = `${size}px`;
  b.setAttribute("aria-label", "Зачем мне попытки?");
  b.innerHTML = "<span></span>";
  put($("span", b), "?", "btnViolet", size * 0.5);
  return b;
}
let toastT = null;
/** how far the toast rises from its resting line (bottom: 24px + --toast-lift) when it shows */
export const TOAST_RISE = 90;
export function toast(text) {
  let t = $(".toast");
  if (!t) {
    t = document.createElement("div");
    t.className = "toast";
    document.body.appendChild(t);
    gsap.set(t, { autoAlpha: 0 }); // out of sight until shown, wherever --toast-lift puts the resting line
  }
  t.textContent = text;
  clearTimeout(toastT);
  gsap.to(t, { y: -TOAST_RISE, autoAlpha: 1, duration: D.medium4, ease: E.pop });
  toastT = setTimeout(() => gsap.to(t, { y: 0, autoAlpha: 0, duration: D.medium2, ease: E.in }), 2200);
}

// ---- top bar: back, tries, star balance --------------------------------------------------------------
// topbar(app, { stars, tries, back }) -> { el, setStars(n), addStars(n, fromEl), setTries(n), starEl }
export function topbar(app, { stars = 0, tries = null, back = "../shell/v3.html", stt = false } = {}) {
  const el = document.createElement("header");
  el.className = "top";
  const tryCap =
      tries === null
        ? ""
        : `<div class="bal tr cap shadow" aria-label="Попытки"><i class="sheen"></i><span class="in">` +
          `<span class="tkt">${im(stt ? "tks_body" : "tk_body", "b")}${im("fx_star", "s")}</span><span class="num" id="trnum"></span></span></div>`,
    starIn = `<span class="stz"><span class="w">${im("rb_star", "")}</span><i class="gt"></i></span><span class="num" id="stnum"></span><span class="plus"></span>`;
  el.innerHTML = `<a class="bk" href="${back}" aria-label="Назад"></a><span class="sp"></span>${tryCap}
<button class="bal st cap shadow" aria-label="Звёзды"><i class="sheen"></i><span class="in">${starIn}</span>
</button>`;
  app.appendChild(el);
  if (!OURS) tgBack(() => $(".bk", el).click()); // a page of its own: Telegram's back button does what the arrow does
  const S = { stars, tries },
    num = $("#stnum", el),
    stz = $(".stz", el),
    cap = $(".bal.st", el);
  const draw = () => put(num, S.stars, "gold", 19);
  draw();
  if (tries !== null) put($("#trnum", el), tries, "gold", 19);
  // top-up: stars fly from `from` to the balance one by one; every arrival pops the capsule and the number ticks up
  function addStars(n, from, { count = Math.min(12, n), done } = {}) {
    const a = from.getBoundingClientRect(),
      b = stz.getBoundingClientRect(),
      x0 = a.left + a.width / 2,
      y0 = a.top + a.height / 2,
      x1 = b.left + b.width / 2,
      y1 = b.top + b.height / 2,
      start = S.stars;
    const fin = () => {
      S.stars = start + n;
      draw();
      done && done();
    };
    if (!live) return fin();
    let got = 0;
    for (let k = 0; k < count; k++) {
      const s = document.createElement("img");
      s.src = `${pic(A, "fx_star")}`;
      s.className = "fly";
      document.body.appendChild(s);
      const an = Math.random() * 6.28,
        r = 30 + Math.random() * 46,
        mx = x0 + Math.cos(an) * r,
        my = y0 + Math.sin(an) * r,
        t0 = k * 0.07;
      gsap
        .timeline({
          delay: t0,
          onComplete: () => {
            s.remove();
            got++;
            S.stars = Math.round(start + (n * got) / count);
            draw();
            sfx.coin();
            gsap.fromTo(cap, { scale: 1.16 }, { scale: 1, duration: D.long1, ease: E.springStrong, overwrite: "auto" });
            gsap.fromTo(stz, { scale: 1.6, rotation: -30 }, { scale: 1, rotation: 0, duration: D.long3, ease: E.popMax, overwrite: "auto" });
            const g = document.createElement("i");
            g.className = "fly g gt";
            g.style.animation = "none";
            document.body.appendChild(g);
            gsap.fromTo(
              g,
              { x: x1, y: y1, scale: 0.2, opacity: 1, rotation: 0 },
              { scale: 2.2, opacity: 0, rotation: 90, duration: D.long2, ease: E.out, onComplete: () => g.remove() },
            );
            if (got === count) {
              plusPop(`+${n}`);
              done && done();
            }
          },
        })
        .fromTo(s, { x: x0, y: y0, scale: 0, rotation: 0 }, { x: mx, y: my, scale: 1.25, rotation: 120, duration: D.medium3, ease: E.pop })
        .to(s, { x: x1, duration: D.xlong1, ease: E.in }, 0.38)
        .to(s, { y: y1, duration: D.xlong1, ease: E.windup }, 0.38)
        .to(s, { scale: 0.7, rotation: 480, duration: D.xlong1, ease: E.in }, 0.38);
    }
  }
  function plusPop(text) {
    const p = document.createElement("div"),
      b = cap.getBoundingClientRect();
    p.className = "pop";
    document.body.appendChild(p);
    put(p, text, "btnGreen", 18);
    gsap.fromTo(
      p,
      { x: b.left + b.width / 2 - 20, y: b.bottom - 4, scale: 0.4, opacity: 0 },
      { y: b.bottom + 12, scale: 1, opacity: 1, duration: D.long1, ease: E.popStrong },
    );
    gsap.to(p, { y: b.bottom + 34, opacity: 0, duration: D.long3, delay: 1, ease: E.in, onComplete: () => p.remove() });
  }
  return {
    el,
    S,
    cap,
    stz,
    addStars,
    setStars: (n) => {
      S.stars = n;
      draw();
    },
    setTries: (n) => {
      S.tries = n;
      put($("#trnum", el), n, "gold", 19);
      gsap.fromTo($(".bal.tr", el), { scale: 1.2 }, { scale: 1, duration: D.long3, ease: E.spring });
    },
  };
}

// ---- progress bar ----------------------------------------------------------------------------------------------------
// bar({ p: 0..1, tone: "" green | gold | pink, ticks, marker: element }) -> element; set(p) moves it
export function bar({ p = 0.1, tn = "", ticks = 0, marker = "" } = {}) {
  const el = document.createElement("div");
  el.className = "bar cap";
  el.innerHTML = `<div class="fill jel ${tn}"><span class="fw"></span></div>${ticks ? `<div class="ticks">${"<i></i>".repeat(ticks)}</div>` : ""}<div class="mk">${marker}</div>`;
  el.set = (v) => el.style.setProperty("--p", Math.max(0, Math.min(1, v)));
  el.set(STILL || RM ? p : 0);
  if (!(STILL || RM)) requestAnimationFrame(() => setTimeout(() => el.set(p), 350));
  return el;
}

// ---- sheets ----------------------------------------------------------------------------------------------------------
let open = null,
  dim = null;
export function sheet({ title, tn = "", html = "", cta = "", violet = false }) {
  if (!dim) {
    dim = document.createElement("div");
    dim.className = "dim";
    document.body.appendChild(dim);
    dim.addEventListener("click", closeSheet);
  }
  const el = document.createElement("div");
  el.className = "sheet off";
  // "off": closed, out of sight, its motion stands still (funnel.css)
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", title);
  el.innerHTML = `<div class="box pnl"><button class="x" aria-label="Закрыть"></button>${html}${cta ? '<button class="cta"></button>' : ""}</div>`;
  $(".box", el).prepend(ribbon(title, tn));
  document.body.appendChild(el);
  $(".x", el).addEventListener("click", closeSheet);
  // Everything that measures or draws is done here, while the sheet is built and hidden (a hidden sheet is still laid out): the lamp
  // button (its bulbs and its text need the button's width), and the decoding of the pictures, which would otherwise happen on the
  // first frame of the slide. show() then only starts the tweens.
  if (cta) {
    lamp($(".cta", el), cta, { violet, size: 20 });
    $(".cta", el).onclick = closeSheet;
  }
  $$("img", el).forEach((i) => i.decode?.().catch(() => 0));
  el.show = () => {
    if (open) closeSheet();
    open = el;
    dim.classList.add("on");
    // its own layer for the move only; its loops (.off) start when it has arrived, so the slide has the frame to itself
    const moved = [el, $(".rib", el), $(".x", el)];
    moved.forEach((e) => (e.style.willChange = "transform"));
    intro(
      gsap
        .timeline({
          onComplete: () => {
            // the layers stay while the sheet is open (closeSheet drops them); the loops start two frames after the slide, not in its last frame
            requestAnimationFrame(() => requestAnimationFrame(() => open === el && el.classList.remove("off")));
          },
        })
        .fromTo(el, { yPercent: 105, autoAlpha: 1 }, { yPercent: 0, duration: D.long2, ease: E.pop })
        .fromTo($(".rib", el), { scale: 0.3, y: 30 }, { scale: 0.74, y: 0, duration: D.long3, ease: E.popStrong }, 0.16)
        .fromTo($(".x", el), { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: D.long1, ease: E.pop }, 0.3)
        .from($$("[data-in]", el), { y: 18, opacity: 0, duration: D.medium4, stagger: 0.07, ease: E.pop }, 0.22),
    );
    sfx.whoosh();
    return el;
  };
  // Painted ahead: the sheet is put where it opens, at 1 % and with the layers the slide makes, for three frames, then put back. The page that
  // holds this one in a frame (shell/warm.js) calls it while the frame is veiled too; a hidden sheet is not painted at all, so its pictures
  // and text rows would be uploaded on the first frame of the slide.
  el.warm = async () => {
    if (open) return;
    const parts = [el, $(".rib", el), $(".x", el)],
      st = el.style;
    st.visibility = "visible";
    st.opacity = "0.01";
    st.pointerEvents = "none";
    for (const p of parts) p.style.willChange = "transform";
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))));
    if (st.opacity !== "0.01") return; // shown meanwhile: its tween owns the styles
    st.visibility = st.opacity = st.pointerEvents = "";
    for (const p of parts) p.style.willChange = "";
  };
  return el;
}
export function closeSheet() {
  if (!open) return;
  const o = open;
  open = null;
  dim.classList.remove("on");
  gsap.to(o, {
    yPercent: 105,
    duration: RM ? 0.01 : 0.26,
    ease: E.in,
    overwrite: true,
    onComplete: () => {
      gsap.set(o, { autoAlpha: 0 });
      for (const e of [o, $(".rib", o), $(".x", o)]) e.style.willChange = "";
      if (open !== o) o.classList.add("off");
    },
  });
}
