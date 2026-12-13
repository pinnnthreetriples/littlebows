// THE END OF THE DECK. The two piles come down side by side as the summary: how many videos were sold, how many kept.
// Then one of three things happens. A video was sold for the first time ever: the summary stands for a moment, then the two
// buttons come and the one to the room plays the scene of the first key (room/reveal.js). A video was sold and the room is known: a key for every video sold jumps out of the
// sold pile into the count of keys, and two buttons lead to the room or back to the wheel. Nothing was sold: a plate says
// what selling gives. On the real server the choice is sent first (c.commit): its answer says what was sold and kept and how
// many keys the player holds; when it cannot be sent the piles stay, a word says so and a button sends it again.
import { D, E } from "../../ds/tokens.js";
import { motion, intro } from "../../ds/motion.js";
import { gsap, $, Q, put, lamp, sfx } from "../kit.js";
import { A, mk, acts, fxl, spray } from "./page.js";
import { room } from "../../room/keys.js";
import { keyHTML } from "../../room/door.js";
import { reveal } from "../../room/reveal.js";
import { say } from "../../net/live.js";
import { UP } from "../../net/frame.js";
import { pic } from "../../ds/webp.js";

const IN_ROOM = Q.has("room"), // the deck was won on the star wheel: the player is in the room already
  ROOM = "../index.html?set=star&night=1",
  WHEEL = "../index.html?secret=1";
// the way on REPLACES the deck page in the history: a finished deck is never a page the player can go back to
const go = (url) => UP.location.replace(new URL(url, location.href).href);

let decided = false;
const HOLD = 1.6; // seconds the summary stands alone before the first key's buttons come (the numbers slam in about a second after it opens)
// c: what the deck hands over — its point x, the camera drop DY, the place of the facing card FOC, the piles' places PILE,
// its layer of words ui, the cards cds, what was done with them done = { s: [...], g: [...] }, and whether the room is known
export function summary(c) {
  const { x, DY, FOC, PILE, ui, cds, done } = c,
    // the room the summary has: from the top (the count of keys comes down over it when a video was sold and the room is known) to where the
    // buttons begin (nothing sold: the plate stands over the button and needs more). The title, the cards and the counters share it.
    BZ = parseFloat($(".dact", ui).style.zoom) || 1,
    sold = done.s.length > 0,
    L = innerHeight - (sold ? 106 : 168) * BZ - 8,
    m = sold && c.found ? c.top + 62 : 28,
    SS = Math.max(0.8, Math.min(1.45, Math.max(1, innerHeight / 340), (L - m - 154) / 96)), // a card in the summary, smaller where the room is short
    Y = Math.max(m + 48 * SS + 70, Math.min(FOC.y - 24, L - 84 - 48 * SS)),
    GX = Math.min(86, innerWidth * 0.22),
    T = { s: { x: x - GX, y: Y }, g: { x: x + GX, y: Y } },
    title = mk("dsum"),
    tl = gsap.timeline();
  acts.classList.add("wait");
  intro(motion.dropOut([...acts.children], { y: 30, duration: D.medium2 }));
  intro(gsap.to(c.kray, { opacity: 0, duration: D.medium3 }));
  intro(gsap.to(c.veil, { opacity: 0.82, duration: D.long1 }));
  ui.appendChild(title);
  title.style.top = `${Y - 48 * SS - 70}px`;
  put(title, "ТВОЙ  ВЫБОР", "gold", 24);
  for (const v of ["s", "g"]) {
    const p = $(`.pile.${v}`, ui),
      big = mk("pbig"),
      at = v === "s" ? 0.72 : 0.86;
    p.appendChild(big);
    big.style.top = `${48 * SS + 44}px`;
    put(big, String(done[v].length), "gold", 34);
    done[v].forEach((i, j) =>
      tl.to(cds[i], { x: T[v].x - 46 + j * 4, y: T[v].y - DY - 48 - j * 3, scale: SS, duration: D.xlong1, ease: E.inOut }, 0.1 + j * 0.03),
    );
    tl.to(p, { x: T[v].x - PILE[v].x, y: T[v].y - PILE[v].y, duration: D.xlong1, ease: E.inOut }, 0.1)
      .to($(".pslot", p), { scale: SS / c.SP, duration: D.xlong1, ease: E.inOut }, 0.1)
      .to($(".pnm", p), { y: 48 * SS - 22, scale: 1.3, duration: D.xlong1, ease: E.inOut }, 0.1)
      .to($(".pn", p), { opacity: 0, duration: D.medium1, ease: E.in }, 0.1)
      .slamIn(big, { from: 3, duration: D.medium3 }, at)
      .add(() => sfx.slam(), at + 0.3)
      .bump(big, { from: 1.2, duration: D.long1, immediateRender: false }, at + 0.3);
  }
  tl.riseIn(title, { y: 20, duration: D.long1, stagger: 0 }, 0.5).add(() => {
    if (decided) return; // the choice is sent once, even if the timeline's clock stumbles over this point twice
    decided = true;
    (c.commit ? send(c) : Promise.resolve(null)).then((r) => settle(c, r, T.s));
  }, 2.15);
  intro(tl);
}

// the choice goes to the server; until it is accepted the player can only send it again
function send(c) {
  return c.commit().catch((e) => {
    say(e);
    return new Promise((again) => {
      const b = document.createElement("button");
      b.className = "main";
      lamp(b, "ПОВТОРИТЬ", { idle: true, size: 17 });
      b.onclick = () => {
        acts.classList.add("wait");
        again(send(c));
      };
      acts.replaceChildren(b);
      acts.classList.remove("wait");
      intro(motion.riseIn(b, { y: 30, duration: D.long2 }));
    });
  });
}

// the choice is final: r = the server's answer { keys, sold, kept }, or null in the demo; what comes of it
function settle(c, r, at) {
  const n = r ? r.sold : c.done.s.length;
  if (r)
    for (const [v, m] of [
      ["s", r.sold],
      ["g", r.kept],
    ])
      put($(`.pile.${v} .pbig`, c.ui), String(m), "gold", 34);
  if (!n) return none(c, (r ? r.keys : room.keys) > 0);
  const before = room.keys,
    found = c.found;
  // the keys are the player's from this moment, whatever happens to the scene
  room.earn(n, r?.keys);
  room.find();
  if (found) return another(c, at, before, n);
  // the scene of the first key does not cut in on the summary: the player reads it, and enters the room with the button
  gsap.delayedCall(HOLD, () => exits(true, null, at));
}

// n more keys, one for every video sold: each jumps out of the sold pile, shows itself and flies into the count of keys at
// the top, which counts up from `before` as they land
function another(c, at, before, n) {
  const chip = mk("kchip cap shadow", `<span class="in"><span class="dkey flat">${keyHTML(A)}</span><span class="t"></span></span>`),
    cp = { x: innerWidth / 2, y: c.top + 34 },
    gap = Math.min(0.22, 1.2 / n),
    tl = gsap.timeline();
  let shown = before;
  const num = () => put($(".t", chip), String(shown), "gold", 17);
  chip.style.top = `${c.top + 12}px`;
  c.ui.appendChild(chip);
  num();
  tl.popIn(chip, { duration: D.long1 }, 0);
  for (let i = 0; i < n; i++) {
    const k = document.createElement("span"),
      t = i * gap;
    k.className = "dkey kfly";
    k.innerHTML = keyHTML(A);
    fxl.appendChild(k);
    gsap.set(k, { x: at.x - 62, y: at.y - 32, scale: 0 });
    tl.to(k, { scale: 1.8, rotation: 360, duration: D.long3, ease: E.popStrong }, t + 0.1)
      .add(() => {
        sfx.win(1);
        spray(14, "fx_star", at, 1);
      }, t + 0.25)
      .to(k, { y: "-=14", duration: D.medium4, ease: E.wave, yoyo: true, repeat: 1 }, t + 0.6)
      .to(k, { x: cp.x - 76, y: cp.y - 32, scale: 0.36, rotation: 720, duration: D.long4, ease: E.in }, t + 1.3)
      .add(() => {
        k.remove();
        shown++;
        num();
        sfx.chip();
        spray(8, "fx_glint", cp, 0.5);
        motion.bump(chip, { from: 1.35, duration: D.long3 });
        if (i === n - 1) exits(true);
      });
  }
  intro(tl);
}

// nothing was sold: a plate says what selling gives — the key if the room is known, a surprise if it is not; a player who
// already holds a key (`key`) gets the way to the room beside the way back to the wheel
function none(c, key) {
  const icon = c.found ? `<span class="dkey flat">${keyHTML(A)}</span>` : `<img class="sp" src="${pic(A, "fx_star")}" alt="">`,
    tip = mk(
      "dtip cap shadow",
      `<i class="sheen"></i><span class="in">${icon}<span class="txt"><span class="l1"></span><span class="l2"></span></span></span>`,
    );
  put($(".l1", tip), "ПРОДАЙ  ВИДЕО", "gold", 13);
  $(".l2", tip).textContent = c.found ? "получишь ключ за каждое видео" : "получишь кое-что особенное";
  exits(key, tip);
}

// the way on: to the room when there is a key for it, back to the wheel otherwise. first = where the first key is born: then the room button plays its scene
function exits(key, tip, first) {
  const btn = (text, o, url) => {
    const b = document.createElement("button");
    b.className = "main";
    lamp(b, text, o);
    b.onclick = () => {
      if (!first || url !== `${ROOM}&arrive=1`) return go(url);
      // the first key: the door scene begins here and carries the player into the room
      acts.classList.add("wait");
      reveal({ a: A, from: first, put, onDone: () => go(url) });
    };
    return b;
  };
  if (IN_ROOM) acts.replaceChildren(btn("КРУТИТЬ  ДАЛЬШЕ", { idle: true, size: 17 }, ROOM));
  else if (!key) acts.replaceChildren(tip, btn("К  КОЛЕСУ", { idle: true, size: 17 }, WHEEL));
  else {
    const duo = mk("duo", '<div class="col"></div><div class="col"></div>');
    duo.children[0].append(btn("К  КОЛЕСУ", { violet: true, size: 15 }, WHEEL));
    duo.children[1].append(btn("В  КОМНАТУ", { idle: true, size: 15 }, `${ROOM}&arrive=1`));
    acts.replaceChildren(...(tip ? [tip] : []), duo);
  }
  acts.classList.remove("wait");
  intro(motion.riseIn(acts.querySelectorAll(".main, .dtip"), { y: 30, duration: D.long2 }));
  sfx.win(2);
}
