// THE END OF THE DECK. The two piles come down side by side as the summary: how many videos were sold, how many kept.
// Then one of three things happens. A video was sold for the first time ever: the scene of the first key (room/reveal.js)
// takes the player to the secret room. A video was sold and the room is known: a key jumps out of the sold pile into the
// count of keys, and two buttons lead to the room or back to the wheel. Nothing was sold: a plate says what selling gives.
import { D, E } from "../../ds/tokens.js";
import { motion, intro } from "../../ds/motion.js";
import { gsap, $, Q, put, lamp, sfx } from "../kit.js";
import { A, mk, acts, fxl, spray } from "./page.js";
import { room } from "../../room/keys.js";
import { keyHTML } from "../../room/door.js";
import { reveal } from "../../room/reveal.js";

const IN_ROOM = Q.has("room"), // the deck was won on the star wheel: the player is in the room already
  ROOM = "../index.html?set=star&night=1",
  WHEEL = "../index.html?secret=1";
const go = (url) => {
  window.parent.location.href = new URL(url, location.href).href;
};

// c: what the deck hands over — its point x, the camera drop DY, the place of the facing card FOC, the piles' places PILE,
// its layer of words ui, the cards cds, what was done with them done = { s: [...], g: [...] }, and whether the room is known
export function summary(c) {
  const { x, DY, FOC, PILE, ui, cds, done } = c,
    Y = FOC.y - 24,
    SS = 1.45, // a card in the summary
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
    if (!done.s.length) return none(c);
    if (c.found) return another(c, T.s);
    // the key is the player's from this moment, whatever happens to the scene
    room.add(1);
    room.find();
    reveal({ a: A, from: T.s, put, onDone: () => go(`${ROOM}&arrive=1`) });
  }, 2.15);
  intro(tl);
}

// one more key: it jumps out of the sold pile, shows itself and flies into the count of keys at the top
function another(c, at) {
  const chip = mk("kchip cap shadow", `<span class="in"><span class="dkey flat">${keyHTML(A)}</span><span class="t"></span></span>`),
    k = document.createElement("span"),
    cp = { x: innerWidth / 2, y: c.top + 34 },
    num = () => {
      $(".t", chip).replaceChildren();
      put($(".t", chip), String(room.keys), "gold", 17);
    };
  chip.style.top = `${c.top + 12}px`;
  c.ui.appendChild(chip);
  num();
  k.className = "dkey kfly";
  k.innerHTML = keyHTML(A);
  fxl.appendChild(k);
  gsap.set(k, { x: at.x - 62, y: at.y - 32, scale: 0 });
  intro(
    gsap
      .timeline()
      .popIn(chip, { duration: D.long1 }, 0)
      .to(k, { scale: 1.8, rotation: 360, duration: D.long3, ease: E.popStrong }, 0.1)
      .add(() => {
        sfx.win(1);
        spray(14, "fx_star", at, 1);
      }, 0.25)
      .to(k, { y: "-=14", duration: D.medium4, ease: E.wave, yoyo: true, repeat: 1 }, 0.6)
      .to(k, { x: cp.x - 76, y: cp.y - 32, scale: 0.36, rotation: 720, duration: D.long4, ease: E.in }, 1.3)
      .add(() => {
        k.remove();
        room.add(1);
        num();
        sfx.chip();
        spray(8, "fx_glint", cp, 0.5);
        motion.bump(chip, { from: 1.35, duration: D.long3 });
        exits(true);
      }),
  );
}

// nothing was sold: a plate says what selling gives — the key if the room is known, a surprise if it is not
function none(c) {
  const icon = c.found ? `<span class="dkey flat">${keyHTML(A)}</span>` : `<img class="sp" src="${A}fx_star.png" alt="">`,
    tip = mk(
      "dtip cap shadow",
      `<i class="sheen"></i><span class="in">${icon}<span class="txt"><span class="l1"></span><span class="l2"></span></span></span>`,
    );
  put($(".l1", tip), "ПРОДАЙ  ВИДЕО", "gold", 13);
  $(".l2", tip).textContent = c.found ? "получишь ключ от комнаты" : "получишь кое-что особенное";
  exits(false, tip);
}

// the way on: to the room when there is a key for it, back to the wheel otherwise
function exits(key, tip) {
  const btn = (text, o, url) => {
    const b = document.createElement("button");
    b.className = "main";
    lamp(b, text, o);
    b.onclick = () => go(url);
    return b;
  };
  if (IN_ROOM) acts.replaceChildren(btn("КРУТИТЬ  ДАЛЬШЕ", { idle: true, size: 17 }, ROOM));
  else if (!key) acts.replaceChildren(tip, btn("К  КОЛЕСУ", { idle: true, size: 17 }, WHEEL));
  else {
    const duo = mk("duo", '<div class="col"></div><div class="col"></div>');
    duo.children[0].append(btn("К  КОЛЕСУ", { violet: true, size: 15 }, WHEEL));
    duo.children[1].append(btn("В  КОМНАТУ", { idle: true, size: 15 }, `${ROOM}&arrive=1`));
    acts.replaceChildren(duo);
  }
  acts.classList.remove("wait");
  intro(motion.riseIn(acts.querySelectorAll(".main, .dtip"), { y: 30, duration: D.long2 }));
  sfx.win(2);
}
