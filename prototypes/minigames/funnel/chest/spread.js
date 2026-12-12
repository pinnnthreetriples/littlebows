// The spread: the opening's cards laid out over the screen. A tap brings one card forward, two lamp buttons take it or sell it,
// it goes back to its place with its mark; when every card is decided one button leads on.
import { D, E } from "../../ds/tokens.js";
import { LIVE } from "../../ds/env.js";
import { motion, intro } from "../../ds/motion.js";
import { gsap, $, $$, put, rigHTML, lamp, qmark, sfx } from "../kit.js";
import { A, WEL, HOMEW, st, N, Z, top, mk, acts, fxl, whySheet, spray, settle } from "./page.js";
import { tell } from "./embed.js";

// 6. THE OPENING DOES NOT END - IT UNFOLDS. The cards that hang over the chest turn around once and fly apart into a spread that
// fills the screen; the chest bows out. From here the player works with the cards themselves: a tap brings one forward,
// two buttons decide it, it turns over with its mark and goes back to its place. Nothing scrolls, no page opens.
// scene: the opening's point (x, y), its camera drop DY, its layers, and pieces() to throw sparks. Returns deal(): call it once.
export function spread({ x, y, DY, cw, fan, cnt, ry, lite, shd, beams, pillar, ringo, ring2, dustr, pieces }) {
  // the grid: as many columns (up to four) as give the largest cards
  const GAP = 12,
    AW = Math.min(innerWidth, 430) - 28,
    a0 = 60,
    BZ = 140 * Z,
    AH = innerHeight - BZ - a0 - 6,
    lay = { w: 0 };
  for (let c = 1; c <= Math.min(4, N); c++) {
    const r = Math.ceil(N / c),
      w = Math.min((AW - GAP * (c - 1)) / c, (AH - GAP * (r - 1)) / r / 1.045, 190);
    if (w > lay.w + 1) Object.assign(lay, { w, c, r });
  }
  const SG = lay.w / 92,
    RH = lay.w * 1.045,
    GH = lay.r * RH + (lay.r - 1) * GAP,
    slot = st.map((_, i) => {
      const r = Math.floor(i / lay.c),
        n = r === lay.r - 1 ? N - r * lay.c : lay.c,
        k = i - r * lay.c;
      return { x: x - (n * lay.w + (n - 1) * GAP) / 2 + lay.w / 2 + k * (lay.w + GAP), y: a0 + (AH - GH) / 2 + RH / 2 + r * (RH + GAP) };
    });
  // the card in focus: its scale and where it stands
  const SF = Math.max(SG * 1.15, Math.min(innerWidth - 70, 290, AH * 0.74) / 92),
    FOC = { x, y: a0 + AH / 2 - 4 },
    how = (v) => st.filter((q) => q === v).length;
  const ui = mk("dui", '<div class="dtal"></div><div class="dact"></div>'),
    tal = $(".dtal", ui),
    kray = mk("kray"),
    veil = mk("dveil");
  let cds = [],
    foc = -1,
    busy = false;
  const to = (i, p, sc, o = {}) =>
    intro(gsap.to(cds[i], { x: p.x - 46, y: p.y - DY - 48, scale: sc, rotation: 0, duration: D.long4, ease: E.outStrong, overwrite: "auto", ...o }));
  // the tally at the top: how many taken, how many tries won
  const tally = () => {
    const g = how("g"),
      n = how("s"),
      gChip = `<span class="chip g"><img src="${A}ui_check.png" alt=""><span class="t"></span></span>`,
      sChip = `<span class="chip s"><img class="tk" src="${A}tks_body.png" alt=""><span class="t"></span></span>`;
    tal.innerHTML = `${g ? gChip : ""}${n ? sChip : ""}`;
    if (g) put($(".g .t", tal), g, "gold", 17);
    if (n) put($(".s .t", tal), `+${n}`, "gold", 17);
  };
  const pop = (sel) => {
    const e = $(sel, tal);
    if (e) intro(motion.bump(e, { from: 1.5, duration: D.long3 }));
  };
  function hint() {
    if (!how("l")) return fin();
    const h = mk("dhint", '<span class="t"></span>');
    put($(".t", h), "ВЫБЕРИ  ВИДЕО", "gold", 15);
    acts.replaceChildren(h);
    acts.classList.remove("wait");
    intro(motion.riseIn(h, { y: 14, duration: D.long1, ease: E.out, stagger: 0 }));
  }
  function buttons() {
    // two equal lamp buttons side by side, each with a line under it that says what the player gets
    const canGet = !(WEL && st.includes("g")),
      col = (img) => `<div class="col"><button class="main"></button><div class="dcap">${img}<span class="t"></span></div></div>`,
      duo = mk("duo", col(`<img src="${A}tks_body.png" alt="">`) + col(`<img class="ck" src="${A}ui_check.png" alt="">`));
    const [s2, g] = $$(".main", duo),
      [c1, c2] = $$(".dcap", duo),
      q = qmark(24);
    acts.replaceChildren(duo);
    acts.classList.remove("wait");
    c1.appendChild(q);
    lamp(s2, "ПРОДАТЬ", { violet: true, size: 15 });
    lamp(g, canGet ? "ЗАБРАТЬ" : "ТОЛЬКО  ОДНО", { idle: canGet, size: 15 });
    put($(".t", c1), "+1  ПОПЫТКА", "gold", 11);
    put($(".t", c2), canGet ? "ВИДЕО  В  ЧАТ" : "УЖЕ  ВЫБРАНО", "gold", 11);
    if (canGet) g.onclick = takeIt;
    else {
      g.classList.add("dis");
      c2.classList.add("dis");
    }
    s2.onclick = sellIt;
    q.onclick = () => whySheet.show();
    intro(motion.riseIn($$(".col", duo), { y: 26, duration: D.long1 }));
  }
  // a tap brings the card forward: the others step back into the dark, light opens behind it
  function focus(i) {
    if (busy || st[i] !== "l") return;
    if (foc === i) return blur();
    if (foc >= 0) to(foc, slot[foc], SG);
    foc = i;
    sfx.chip();
    cds.forEach((c, k) => {
      c.style.zIndex = k === i ? 6 : 1;
    });
    intro(gsap.to(veil, { opacity: 1, duration: D.medium4 }));
    veil.style.pointerEvents = "auto";
    intro(
      gsap
        .timeline()
        .to(cds[i], { x: FOC.x - 46, y: FOC.y - DY - 48, scale: SF * 1.06, duration: D.long1, ease: E.outStrong, overwrite: "auto" })
        .to(cds[i], { scale: SF, duration: D.long3, ease: E.spring }),
    );
    intro(gsap.fromTo(kray, { scale: SF * 0.2, opacity: 0 }, { scale: SF * 0.42, opacity: 0.85, duration: D.long4, ease: E.pop, overwrite: true }));
    buttons();
  }
  function blur(after) {
    const i = foc;
    foc = -1;
    intro(gsap.to(veil, { opacity: 0, duration: D.medium4 }));
    veil.style.pointerEvents = "none";
    intro(gsap.to(kray, { opacity: 0, duration: D.medium3, overwrite: true }));
    if (i >= 0)
      to(i, slot[i], SG, {
        duration: D.xlong1,
        ease: E.inOut,
        onComplete: () => {
          cds[i].style.zIndex = 1;
          if (after) after();
        },
      });
    if (!after) hint();
  }
  // "Забрать": the card swells, turns edge-on, comes back lit green with a tick in a spray of stars, and returns to its place
  function takeIt() {
    if (busy || foc < 0) return;
    busy = true;
    const i = foc,
      c = cds[i];
    acts.classList.add("wait");
    sfx.chip();
    intro(
      gsap
        .timeline()
        .to(c, { scale: SF * 1.1, duration: D.medium1, ease: E.out })
        .to(c, { rotationY: 90, duration: D.medium1, ease: E.in })
        .add(() => {
          st[i] = "g";
          c.dataset.st = "g";
          sfx.win(1);
          spray(18, "fx_star", FOC, 1.15);
          intro(gsap.fromTo($(".ffl", c), { opacity: 0.9 }, { opacity: 0, duration: D.xlong1 }));
        })
        .set(c, { rotationY: -90 })
        .to(c, { rotationY: 0, scale: SF, duration: D.long2, ease: E.pop })
        .fromTo(
          $(".fok", c),
          { scale: 3.2, opacity: 0, rotation: -40 },
          { scale: 1, opacity: 1, rotation: 0, duration: D.long1, ease: E.popStrong },
          "-=.28",
        )
        .add(() => {
          tally();
          pop(".g");
          blur(() => {
            busy = false;
          });
          gsap.delayedCall(0.25, hint);
        }, "+=.4"),
    );
  }
  // "Продать": the stamp slams onto the card, it goes grey, a star ticket jumps out of it and flies up into the count
  function sellIt() {
    if (busy || foc < 0) return;
    busy = true;
    const i = foc,
      c = cds[i],
      tk = document.createElement("img");
    acts.classList.add("wait");
    sfx.chip();
    tk.src = `${A}tks_body.png`;
    tk.className = "tkf";
    fxl.appendChild(tk);
    gsap.set(tk, { x: FOC.x - 50, y: FOC.y - 30, scale: 0 });
    intro(
      gsap
        .timeline()
        .slamIn($(".fst", c), { from: 3.4, duration: D.medium3 })
        .add(() => {
          st[i] = "s";
          c.dataset.st = "s";
          sfx.slam();
          spray(12, "fx_star", FOC, 0.9);
        })
        .fromTo(c, { scale: SF * 0.93 }, { scale: SF, duration: D.long3, ease: E.springStrong })
        .to(tk, { scale: 1.25, rotation: -10, y: FOC.y - 30 - 40, duration: D.long1, ease: E.popStrong }, "<.05")
        .add(() => sfx.win(1), "<")
        .to(tk, { x: innerWidth / 2 - 50, y: 2, scale: 0.34, rotation: 220, duration: D.long4, ease: E.in }, "+=.22")
        .add(() => {
          tk.remove();
          top.setTries(top.S.tries + 1);
          tally();
          pop(".s");
          spray(8, "fx_glint", { x: innerWidth / 2, y: 32 }, 0.5);
          blur(() => {
            busy = false;
          });
          gsap.delayedCall(0.25, hint);
        }),
    );
  }
  // every card has its mark: one button leads on
  function fin() {
    const star = top.S.tries > 0 || how("s") > 0,
      b = document.createElement("button");
    b.className = "main";
    acts.replaceChildren(b);
    acts.classList.remove("wait");
    lamp(b, star ? "К ЗВЁЗДАМ" : "К КОЛЕСУ", { idle: true, size: 17 });
    b.onclick = () => (window.parent.location.href = new URL(star ? "../index.html?set=star" : HOMEW, location.href).href);
    intro(motion.riseIn(b, { y: 40, duration: D.long3 }));
    sfx.win(2);
    if (LIVE) pieces(20, "fx_star", 1, x, FOC.y - DY);
  }
  return function deal() {
    if (ui.isConnected) return; // once only, even if the timeline's clock stumbles over this point twice
    tell("chest-in");
    busy = true;
    document.body.appendChild(ui);
    $(".dact", ui).appendChild(acts);
    acts.replaceChildren();
    $(".dact", ui).style.zoom = Z;
    $(".dact", ui).style.width = `${Math.min(430, innerWidth / Z)}px`;
    fan.append(veil, kray);
    gsap.set(kray, { x: FOC.x, y: FOC.y - DY, opacity: 0 });
    gsap.set(veil, { opacity: 0 });
    while (fan.querySelectorAll(".fcard").length < N) {
      veil.insertAdjacentHTML("beforebegin", `<div class="fcard"><span class="v">${rigHTML("vid", 74)}</span><i class="gt"></i></div>`);
      gsap.set(veil.previousElementSibling, { x: x - 46, y: y - 60, scale: 0.1, rotation: -90, opacity: 0 });
    }
    cds = [...fan.querySelectorAll(".fcard")];
    fan.style.pointerEvents = "auto";
    fan.classList.add("live");
    cds.forEach((c, i) => {
      c.insertAdjacentHTML("beforeend", `<i class="ffl"></i><img class="fok" src="${A}ui_check.png" alt=""><span class="fst"></span>`);
      put($(".fst", c), "ПРОДАНО", "btnViolet", 8);
      c.dataset.st = st[i];
      if (st[i] === "g") $(".fok", c).style.opacity = 1;
      if (st[i] === "s") $(".fst", c).style.opacity = 1;
      c.addEventListener("click", (e) => {
        e.stopPropagation();
        focus(i);
      });
      gsap.killTweensOf(c);
      settle(
        gsap
          .timeline({ delay: i * 0.07 })
          .set(c, { opacity: 1, transformPerspective: 700 })
          .to(c, { x: slot[i].x - 46, y: slot[i].y - DY - 48, scale: SG, rotation: 0, duration: D.xlong3, ease: E.inOut }, 0)
          .fromTo(c, { rotationY: 0 }, { rotationY: 360, duration: D.xlong3, ease: E.inOut }, 0)
          .set(c, { rotationY: 0 })
          .add(() => sfx.chip(), 0.6),
      );
    });
    veil.addEventListener("click", () => {
      if (!busy && foc >= 0) blur();
    });
    // the chest has given everything: it settles, bows and sinks away under the cards
    intro(gsap.to(cnt, { y: "+=26", scale: 0.6, opacity: 0, duration: D.medium3, ease: E.in, overwrite: true }));
    intro(
      gsap
        .timeline()
        .to(cw, { scaleX: 1.08, scaleY: 0.9, duration: D.medium1, ease: E.out }, 0.1)
        .to(cw, { y: innerHeight - DY + 30, scaleX: 0.7, scaleY: 0.7, rotation: 7, duration: D.xlong1, ease: E.windup }, 0.28)
        .set(cw, { visibility: "hidden" })
        .add(() => cw.classList.add("gone")),
    );
    // the burst's own layers are spent: once they are out of sight they give their GPU layers back (they never come back)
    intro(
      gsap.to([shd, beams, pillar], {
        opacity: 0,
        duration: D.long1,
        onComplete: () => {
          for (const n of [shd, beams, pillar, ringo, ring2, dustr, $("#flash")]) n.style.willChange = "auto";
        },
      }),
    );
    intro(gsap.to(ry, { opacity: 0.5, duration: D.xlong1 }));
    intro(gsap.to(lite, { y: FOC.y - DY - y, scale: 1.5, opacity: 0.3, duration: D.xlong3, ease: E.inOut }));
    tally();
    const start = () => {
      busy = false;
      if (N === 1 && st[0] === "l") focus(0);
      else hint();
    };
    if (LIVE) gsap.delayedCall(0.85 + N * 0.07, start);
    else start();
  };
}
