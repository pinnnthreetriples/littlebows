// THE DECK: the opening's cards gathered into one stack in the middle of the screen. One video faces the player at a time:
// a swipe to the left or «Продать» stamps it and sends it to the pile of sold cards, a swipe to the right or «Оставить»
// ticks it and sends it to the pile of kept ones; the next card steps forward. When the stack is empty the two piles come
// down as the summary (deck-end.js). Used instead of the spread when the page is opened with ?secret.
import { D, E } from "../../ds/tokens.js";
import { LIVE } from "../../ds/env.js";
import { motion, intro } from "../../ds/motion.js";
import { gsap, $, $$, put, rigHTML, lamp, sfx } from "../kit.js";
import { A, WEL, HELD, FRAMED, st, N, mk, acts, spray, settle } from "./page.js";
import { tell } from "./embed.js";
import { bowOut } from "./bow.js";
import { room } from "../../room/keys.js";
import { choose } from "../../net/live.js";
import { keyHTML } from "../../room/door.js";
import { summary } from "./deck-end.js";
import { preload } from "../../room/reveal.js";
import { pic } from "../../ds/webp.js";

const clamp = (v) => Math.max(0, Math.min(1, v));
const keys = (n) => (n % 10 === 1 && n % 100 !== 11 ? "КЛЮЧ" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "КЛЮЧА" : "КЛЮЧЕЙ");

// scene: the opening's point (x, y), its camera drop DY, its layers, and pieces() to throw sparks. Returns deal(): call it once.
export function deck({ x, y, DY, cw, fan, cnt, ry, lite, shd, beams, pillar, ringo, ring2, dustr, pieces }) {
  const SP = 0.56, // a card in a pile
    FOC = { x, y: 0 },
    PILE = { s: { x, y: 0 }, g: { x, y: 0 } },
    order = st.map((_, i) => i).filter((i) => st[i] === "l"), // the cards still in the stack, the top one first
    done = { s: [], g: [] },
    found = room.found;
  let a0 = 60, // the top of the piles
    SF = 1, // the card that faces the player
    STEP = 30, // how far each card behind it peeks out
    BZ = 1; // the zoom of the buttons: never so small that a finger misses them
  // THE LAYOUT, from the window as it is now (a tall phone, or the short panel of Telegram on a computer): the piles on top, the buttons
  // at the bottom, and the card as large as the space between them lets it be. Called again when the window changes size.
  const fit = () => {
    const cx = FRAMED ? x : innerWidth / 2,
      q = Math.max(0, Math.min(N - 1, 3));
    BZ = Math.max(0.85, Math.min(1.2, innerWidth / 390, innerHeight / 748));
    a0 = Math.round(Math.max(28, Math.min(60, innerHeight * 0.085)));
    const top = a0 + 96,
      H = Math.max(120, innerHeight - (126 * BZ + 16) - top);
    STEP = Math.max(14, Math.min(30, H * 0.08));
    const S = Math.max(90, Math.min(innerWidth - 120, 280, (H - q * STEP) / (1.04 - 0.036 * q))),
      over = q * (STEP - 0.036 * S);
    SF = S / 92;
    FOC.x = cx;
    FOC.y = top + over + (H - over) / 2;
    const dx = Math.min(118, innerWidth * 0.3);
    PILE.s = { x: cx - dx, y: a0 + 36 };
    PILE.g = { x: cx + dx, y: a0 + 36 };
  };
  fit();
  const ui = mk(
      "dui deckui",
      '<div class="pile s"><i class="pslot"></i><span class="pnm"></span><span class="pn"></span></div>' +
        '<div class="pile g"><i class="pslot"></i><span class="pnm"></span><span class="pn"></span></div>' +
        '<div class="dcount"></div><div class="dact"></div>',
    ),
    kray = mk("kray"),
    veil = mk("dveil");
  let cds = [],
    busy = true,
    idle = null,
    capS = null,
    keepBtn = null;
  // where a card stands: k places behind the one that faces the player (three show, the rest wait hidden behind them)
  const lvl = (k) => {
    const q = Math.min(k, 3);
    return { x: FOC.x + (q % 2 ? 14 : -14) * q * 0.6, y: FOC.y - q * STEP, sc: SF * (1 - q * 0.07), rot: q ? (q % 2 ? 5 : -5) : 0, o: k > 3 ? 0 : 1 };
  };
  const inPile = (v, j) => ({ x: PILE[v].x + j * 2.5, y: PILE[v].y - j * 2, rot: (j % 2 ? 6 : -6) + (v === "s" ? -3 : 3) });
  const canKeep = () => !(WEL && st.includes("g"));
  const count = () => {
    const c = $(".dcount", ui);
    c.replaceChildren();
    if (!order.length) return;
    put(c, `${N - order.length + 1}  ИЗ  ${N}`, "gold", 15);
    intro(motion.bump(c, { from: 1.3, duration: D.long1 }));
  };
  const pileNum = (v) => {
    const n = $(`.pile.${v} .pn`, ui);
    n.replaceChildren();
    put(n, String(done[v].length), "gold", 13);
    n.classList.add("on");
    n.parentNode.classList.add("has");
    intro(motion.bump(n, { from: 1.7, duration: D.long3 }));
  };
  // the card that faces the player breathes; any touch stops it
  const rest = () => {
    if (idle) idle.kill();
    idle = null;
    if (LIVE && order.length) idle = gsap.to(cds[order[0]], { y: "-=7", rotation: 1.4, duration: D.loop3, ease: E.wave, yoyo: true, repeat: -1 });
  };
  // the stack steps forward: every card takes the place in front of it
  function advance() {
    order.forEach((i, k) => {
      const p = lvl(k);
      cds[i].style.zIndex = 6 + order.length - k;
      gsap.to(cds[i], {
        x: p.x - 46,
        y: p.y - DY - 48,
        scale: p.sc,
        rotation: p.rot,
        opacity: p.o,
        duration: D.long2,
        delay: k * 0.04,
        ease: E.pop,
        overwrite: "auto",
      });
    });
    count();
    if (keepBtn && !canKeep()) lock();
    gsap.delayedCall(LIVE ? 0.34 : 0, () => {
      busy = false;
      acts.classList.remove("wait");
      rest();
    });
  }
  // the welcome chest lets one video be kept: after that the second button goes grey
  function lock() {
    keepBtn.classList.add("dis");
    $$(".dcap", acts)[1].classList.add("dis");
  }
  // the marks follow the finger: the stamp shows as the card goes left, the tick as it goes right
  const marks = (c, v) => gsap.set([$(".fst", c), $(".fok", c)], { opacity: (k) => clamp(k ? v : -v), scale: 1, rotation: 0 });
  function grab(e) {
    const c = e.currentTarget;
    if (ended || busy || c !== cds[order[0]]) return;
    const x0 = e.clientX,
      y0 = e.clientY,
      home = lvl(0);
    let dx = 0;
    c.setPointerCapture(e.pointerId);
    if (idle) idle.kill();
    const move = (ev) => {
      dx = ev.clientX - x0;
      if (dx > 0 && !canKeep()) dx = Math.min(dx, 26);
      gsap.set(c, { x: home.x - 46 + dx, y: home.y - DY - 48 + (ev.clientY - y0) * 0.25, rotation: dx * 0.05 });
      marks(c, dx / 110);
    };
    const up = () => {
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
      if (Math.abs(dx) > 84) return decide(dx < 0 ? "s" : "g");
      marks(c, 0);
      gsap.to(c, { x: home.x - 46, y: home.y - DY - 48, rotation: 0, duration: D.long3, ease: E.spring, onComplete: rest });
    };
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
  }
  // THE CHOICE. Sold: the stamp slams onto the card, it goes grey. Kept: the card swells, turns edge-on and comes back lit
  // with its tick. Then it is thrown in an arc onto its pile while the next card steps forward.
  function decide(v) {
    if (ended || busy || !order.length || (v === "g" && !canKeep())) return;
    busy = true;
    acts.classList.add("wait");
    if (idle) idle.kill();
    const i = order.shift(),
      c = cds[i],
      P = inPile(v, done[v].length),
      tl = gsap.timeline();
    done[v].push(i);
    sfx.chip();
    tl.to(c, { x: FOC.x - 46, y: FOC.y - DY - 48, rotation: 0, duration: D.short4, ease: E.out }, 0);
    if (v === "s")
      tl.slamIn($(".fst", c), { from: 3.4, duration: D.medium3 }, 0)
        .add(() => {
          st[i] = "s";
          c.dataset.st = "s";
          sfx.slam();
          spray(12, "fx_star", FOC, 0.9);
          if (found || done.s.length === 1) earned();
        }, 0.3)
        .fromTo(c, { scale: SF * 0.93 }, { scale: SF, duration: D.medium4, ease: E.pop, immediateRender: false }, 0.3)
        .addLabel("fly", 0.68);
    else
      tl.set($(".fst", c), { opacity: 0 }, 0)
        .to(c, { scale: SF * 1.08, duration: D.medium1, ease: E.out }, 0)
        .to(c, { rotationY: 90, duration: D.short4, ease: E.in }, 0.2)
        .add(() => {
          st[i] = "g";
          c.dataset.st = "g";
          sfx.win(1);
          spray(16, "fx_star", FOC, 1.1);
          gsap.fromTo($(".ffl", c), { opacity: 0.9 }, { opacity: 0, duration: D.xlong1 });
        }, 0.36)
        .set(c, { rotationY: -90 }, 0.36)
        .to(c, { rotationY: 0, scale: SF, duration: D.medium4, ease: E.pop }, 0.36)
        .fromTo(
          $(".fok", c),
          { scale: 3.2, opacity: 0, rotation: -40 },
          { scale: 1, opacity: 1, rotation: 0, duration: D.long1, ease: E.popStrong },
          0.46,
        )
        .addLabel("fly", 0.92);
    // the throw: sideways fast, upwards late — an arc; the card lands on its pile, the pile's number jumps
    tl.add(() => {
      c.style.zIndex = 5;
      c.style.pointerEvents = "none";
      advance();
    }, "fly")
      .to(c, { x: P.x - 46, duration: D.long3, ease: E.out, overwrite: "auto" }, "fly")
      .to(c, { y: P.y - DY - 48, duration: D.long3, ease: E.in }, "fly")
      .to(c, { scale: SP, rotation: P.rot, duration: D.long3, ease: E.inOut }, "fly")
      .add(() => {
        sfx.chip();
        pileNum(v);
        spray(6, "fx_glint", PILE[v], 0.4);
        if (!order.length) end();
      });
    intro(tl);
  }
  // a sale earns its prize: the line under «Продать» says so (a key for every video sold; the first ever sale a surprise)
  function earned() {
    const n = done.s.length;
    put($(".t", capS), found ? `ТВОЁ:  ${n}  ${keys(n)}` : "СЮРПРИЗ  ТВОЙ", "btnGreen", 11);
    intro(motion.bump(capS, { from: 1.35, duration: D.long3 }));
  }
  function buttons() {
    // two lamp buttons side by side, on the sides their piles lie on; a line under each says what the player gets
    const col = (img) => `<div class="col"><button class="main"></button><div class="dcap">${img}<span class="t"></span></div></div>`,
      prize = found ? `<span class="dkey flat">${keyHTML(A)}</span>` : `<img class="sp" src="${pic(A, "fx_star")}" alt="">`,
      duo = mk("duo", col(prize) + col(`<img class="ck" src="${pic(A, "ui_check")}" alt="">`)),
      [s, g] = $$(".main", duo),
      [c1, c2] = $$(".dcap", duo);
    capS = c1;
    keepBtn = g;
    acts.replaceChildren(duo);
    lamp(s, "ПРОДАТЬ", { violet: true, size: 15 });
    lamp(g, "ОСТАВИТЬ", { idle: true, size: 15 });
    put($(".t", c1), found ? "+1  КЛЮЧ" : "+  СЮРПРИЗ", "gold", 11);
    put($(".t", c2), "ВИДЕО  В  ЧАТ", "gold", 11);
    s.onclick = () => decide("s");
    g.onclick = () => decide("g");
    if (!canKeep()) lock();
    intro(motion.riseIn($$(".col", duo), { y: 26, duration: D.long1 }));
  }
  // on the real server the choice is made once, when every card is decided: the ids of the sold cards, the rest go to the chat
  const commit =
    HELD &&
    (() =>
      choose(
        HELD.play_id ?? HELD.id,
        done.s.map((i) => HELD.cards[i].id),
      ));
  let ended = false;
  const end = () => ((ended = true), summary({ x, DY, FOC, PILE, ui, fan, cds, done, veil, kray, pieces, found, inPile, SP, top: a0, commit }));

  // the piles, the count and the buttons stand where the layout says
  function place() {
    $(".dact", ui).style.zoom = BZ;
    $(".dact", ui).style.width = `${Math.min(430, innerWidth / BZ)}px`;
    for (const v of ["s", "g"]) {
      const p = $(`.pile.${v}`, ui);
      p.style.left = `${PILE[v].x}px`;
      p.style.top = `${PILE[v].y}px`;
    }
    $(".dcount", ui).style.top = `${PILE.s.y - 12}px`;
  }
  // the window changed size: lay it out again and put every card where it belongs now (not in the middle of a throw, and not once the summary has begun)
  let again = 0;
  addEventListener("resize", () => {
    clearTimeout(again);
    const refit = () => {
      if (ended || !ui.isConnected) return;
      if (busy) return void (again = setTimeout(refit, 300));
      fit();
      place();
      if (idle) idle.kill();
      cds.forEach((c, i) => {
        const k = order.indexOf(i),
          j = done.s.includes(i) ? ["s", done.s.indexOf(i)] : done.g.includes(i) ? ["g", done.g.indexOf(i)] : null,
          p = j ? inPile(...j) : lvl(Math.max(0, k));
        gsap.set(c, { x: p.x - 46, y: p.y - DY - 48, scale: j ? SP : p.sc, rotation: p.rot });
      });
      gsap.set(kray, { x: FOC.x, y: FOC.y - DY });
      rest();
    };
    again = setTimeout(refit, 150);
  });

  return function deal() {
    if (ui.isConnected) return; // once only, even if the timeline's clock stumbles over this point twice
    tell("chest-in");
    if (!found) setTimeout(() => preload(A), 3500); // the scene of the first key may follow: its pictures come while the player sorts the cards, after the deck's own
    document.body.appendChild(ui);
    $(".dact", ui).appendChild(acts);
    acts.replaceChildren();
    acts.classList.add("wait");
    place();
    for (const v of ["s", "g"]) put($(".pnm", $(`.pile.${v}`, ui)), v === "s" ? "ПРОДАНО" : "ОСТАВЛЕНО", "name", 9);
    fan.append(veil, kray);
    gsap.set(kray, { x: FOC.x, y: FOC.y - DY, opacity: 0 });
    gsap.set(veil, { opacity: 0 });
    while (fan.querySelectorAll(".fcard").length < N) {
      veil.insertAdjacentHTML("beforebegin", `<div class="fcard"><span class="v">${rigHTML("vid", 74)}</span><i class="gt"></i></div>`);
      gsap.set(veil.previousElementSibling, { x: x - 46, y: y - 60, scale: 0.1, rotation: -90, opacity: 0 });
    }
    cds = [...fan.querySelectorAll(".fcard")];
    fan.style.pointerEvents = "auto";
    fan.classList.add("live", "deck");
    // the cards turn around once and gather into the stack, the last one first, so the top card lands on top
    cds.forEach((c, i) => {
      const k = order.indexOf(i),
        p = lvl(Math.max(0, k));
      c.insertAdjacentHTML("beforeend", `<i class="ffl"></i><img class="fok" src="${pic(A, "ui_check")}" alt=""><span class="fst"></span>`);
      put($(".fst", c), "ПРОДАНО", "btnViolet", 8);
      c.dataset.st = st[i];
      if (HELD) c.title = HELD.cards[i].name;
      c.style.zIndex = 6 + order.length - k;
      c.addEventListener("pointerdown", grab);
      gsap.killTweensOf(c);
      settle(
        gsap
          .timeline({ delay: (order.length - 1 - k) * 0.08 })
          .set(c, { opacity: 1, transformPerspective: 700 })
          .to(c, { x: p.x - 46, y: p.y - DY - 48, scale: p.sc, rotation: p.rot, duration: D.xlong2, ease: E.inOut }, 0)
          .fromTo(c, { rotationY: 0 }, { rotationY: 360, duration: D.xlong2, ease: E.inOut }, 0)
          .set(c, { rotationY: 0, opacity: p.o })
          .add(() => sfx.chip(), 0.55),
      );
    });
    intro(gsap.to(veil, { opacity: 0.62, duration: D.long3 }));
    intro(gsap.fromTo(kray, { scale: SF * 0.2, opacity: 0 }, { scale: SF * 0.42, opacity: 0.85, duration: D.xlong2, delay: 0.5, ease: E.pop }));
    intro(motion.riseIn($$(".pile", ui), { y: -16, duration: D.long1, delay: 0.5, stagger: 0.08 }));
    bowOut({ cw, cnt, shd, beams, pillar, ringo, ring2, dustr, ry, lite }, FOC.y - DY - y, innerHeight - DY + 30);
    const start = () => {
      buttons();
      count();
      busy = false;
      acts.classList.remove("wait");
      rest();
    };
    if (LIVE) gsap.delayedCall(0.8 + order.length * 0.08, start);
    else start();
  };
}
