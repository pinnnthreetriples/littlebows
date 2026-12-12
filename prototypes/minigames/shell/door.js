// THE SECRET ROOM ON THE HOME SCREEN (?secret). The wheel is not shown: it stands behind an arched door. With a pass (the
// star key) a tap sends the key into the keyhole, the leaves swing open and the player goes through into the night; without
// one the door is padlocked and a tap explains the pass. A hint plate tells a newcomer the room exists.
// States for checks: ?pass=0 (no pass), ?hint=0 (no plate).
import { D, E } from "../ds/tokens.js";
import { motion } from "../ds/motion.js";

const gsap = window.gsap,
  Q = new URLSearchParams(location.search),
  $ = (s) => document.querySelector(s),
  RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const SECRET = Q.has("secret"),
  ROOM = "../index.html?set=star&night=1";
const HOLE = { x: 194, y: 252 }, // the keyhole's centre in the hero's own 390 x 468 box
  KEY = '<span class="fl"><img src="../art/nt_key.png" alt=""><img class="g" src="../art/nt_key_gem.png" alt=""><i class="gt"></i></span>',
  LOCK =
    '<img class="sh" src="../art/lk_shackle.png" alt=""><img class="b" src="../art/lk_body.png" alt=""><img class="o" src="../art/lk_hole.png" alt="">';
const el = (tag, cls, html = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
const st = { pass: Q.get("pass") !== "0", busy: false, hint: Q.get("hint") !== "0" };
let h = null, // what the home screen lends: put(), openSheet(), closeSheet(), openWheel()
  door = null,
  key = null,
  plate = null;

function build() {
  const comp = $("#comp"),
    win = $("#heroWin");
  let stars = "";
  for (let k = 0; k < 7; k++)
    stars += `<i style="left:${28 + ((k * 37) % 44)}%;top:${16 + ((k * 23) % 30)}%;animation-delay:${(-k * 0.6).toFixed(1)}s"></i>`;
  win.prepend(el("div", "dsky", stars));
  $(".app").append(el("div", "nveil"));
  door = el(
    "div",
    "door",
    '<span class="leaves"><span class="leaf l"><img src="../art/dr_leaf.png" alt=""></span>' +
      '<span class="leaf r"><img src="../art/dr_leaf.png" alt=""></span></span>' +
      '<i class="seam"></i><img class="dframe" src="../art/dr_frame.png" alt="">' +
      '<span class="dhole"><i></i><img src="../art/dr_hole.png" alt=""></span>' +
      `<span class="mic lck dlock">${LOCK}</span>` +
      '<i class="gt" style="left:4%;top:10%"></i><i class="gt" style="right:2%;top:34%;animation-delay:-1.1s"></i>' +
      '<i class="gt" style="left:8%;bottom:8%;animation-delay:-2s"></i>',
  );
  door.setAttribute("aria-hidden", "true");
  key = el("span", "dkey", KEY);
  comp.append(door, key);
}
// what the door looks like for the state: the key beside it or the padlock on it, and the tag underneath
function show() {
  key.style.visibility = st.pass ? "" : "hidden";
  door.querySelector(".dlock").style.visibility = st.pass ? "hidden" : "";
  const b = $("#heroBadge");
  b.style.filter = "";
  b.className = `fb dtag ${st.pass ? "jel" : "cap shadow"}`;
  b.innerHTML = `<span class="in">${st.pass ? "" : '<img src="../art/lk_body.png" alt="">'}<span class="tx"></span></span>`;
  h.put(b.querySelector(".tx"), st.pass ? "ВОЙТИ" : "НУЖЕН ПРОПУСК", st.pass ? "btnGreen" : "gold", { tone: { size: 13, sw: 3, depth: 2 } });
}

// THE WAY IN: the key leaves its place, its star lands on the star of the keyhole and turns; light breaks out of the seam,
// the leaves swing away, and the player is carried through the doorway while the night rises over the whole screen.
function enter() {
  if (st.busy) return;
  st.busy = true;
  hidePlate();
  if (RM) return h.openWheel();
  const comp = $("#comp"),
    kr = key.getBoundingClientRect(),
    cr = comp.getBoundingClientRect(),
    k = cr.width / 390,
    head = { x: (kr.left - cr.left) / k + 0.3 * 124, y: (kr.top - cr.top) / k + 0.5 * 65 },
    hole = door.querySelector(".dhole"),
    seam = door.querySelector(".seam");
  key.classList.add("fly");
  gsap.set(key, { transformOrigin: "30% 50%" });
  gsap
    .timeline()
    // wind-up: the key swings back, the door holds its breath
    .to(key, { x: 16, y: 10, rotation: -18, scale: 1.12, duration: D.medium2, ease: E.out })
    .to(key, { x: HOLE.x - head.x, y: HOLE.y - head.y, rotation: 24, scale: 0.62, duration: D.long2, ease: E.windup })
    // hit: star on star, the turn, the light
    .to(key, { rotation: 114, duration: D.medium3, ease: E.inOut })
    .fromTo(hole.querySelector("i"), { scale: 1 }, { scale: 2.6, opacity: 1, duration: D.medium3, ease: E.out }, "<")
    .to(door, { scale: 0.97, duration: D.short4, ease: E.out }, "<")
    .to(door, { scale: 1, duration: D.long1, ease: E.spring })
    .to([key, hole], { scale: 0.2, opacity: 0, duration: D.medium2, ease: E.in }, "<")
    .to(seam, { scaleX: 6, opacity: 1, duration: D.medium4, ease: E.in }, "<")
    .to(door.querySelectorAll(".gt"), { scale: 0, duration: D.medium1, ease: E.in }, "<")
    // the leaves swing away; the wheel and the night show in the doorway
    .to(door.querySelector(".leaf.l"), { rotationY: 104, duration: D.xlong2, ease: E.inOut }, "open")
    .to(door.querySelector(".leaf.r"), { rotationY: -104, duration: D.xlong2, ease: E.inOut }, "open")
    .to(seam, { opacity: 0, duration: D.medium4, ease: E.out }, "open+=0.2")
    // through the doorway: the frame rushes past, the night takes the whole screen, the wheel flies to its place
    .to(door, { scale: 4.2, opacity: 0, duration: D.xlong1, ease: E.in }, "open+=0.55")
    .to(".nveil", { opacity: 1, duration: D.long3, ease: E.inOut }, "open+=0.6")
    .to(comp, { "--dx": "-200px", "--dt": "-400px", "--db": "-400px", "--dr": "0px", duration: D.long4, ease: E.in }, "open+=0.6")
    .call(h.openWheel, null, "open+=0.78")
    .set([door, key], { display: "none" }, "open+=1.5");
}
// no pass: the door is tried, the padlock rattles, and the sheet says what the pass is
function knock() {
  if (!RM) {
    gsap.fromTo(door, { x: -7 }, { x: 0, duration: D.long3, ease: E.springMax });
    gsap.fromTo(door.querySelector(".dlock"), { rotation: -22 }, { rotation: 0, duration: D.xlong2, ease: E.springMax });
  }
  h.openSheet("#passSheet");
}
// the pass is given (here by the sheet's button): the padlock falls off, the key pops out and takes its place by the door
function grant() {
  if (st.pass) return;
  st.pass = true;
  h.closeSheet();
  const lock = door.querySelector(".dlock");
  show();
  lock.style.visibility = "";
  if (RM) {
    lock.style.visibility = "hidden";
    return;
  }
  gsap
    .timeline()
    .to(lock, { rotation: 30, y: 12, duration: D.medium2, ease: E.in }, 0.3)
    .to(lock, { y: 210, rotation: 120, opacity: 0, duration: D.long3, ease: E.in })
    .set(lock, { visibility: "hidden", clearProps: "transform,opacity" })
    .fromTo(
      key,
      { x: -120, y: -110, scale: 2.2, opacity: 0 },
      { x: -120, y: -110, scale: 1.7, opacity: 1, duration: D.long2, ease: E.popStrong },
      0.25,
    )
    .to(key, { x: 0, y: 0, scale: 1, duration: D.xlong1, ease: E.inOut }, 1.05);
  motion.popIn("#heroBadge", { delay: 0.5 });
  plateState();
  if (st.hint) showPlate(1.6);
}

// THE HINT PLATE: says the room exists; a tap acts on it, the cross sends it away for good
function buildPlate() {
  plate = el(
    "button",
    "offer hintp cap shadow",
    '<i class="sheen"></i><span class="in"><span class="mk"></span>' +
      '<span class="txt"><span class="l1"></span><span class="l2"></span></span><i class="chev"></i><i class="hx" role="button" aria-label="Закрыть"></i></span>',
  );
  $(".app").append(plate);
  plate.addEventListener("click", (e) => {
    if (e.target.classList.contains("hx")) {
      st.hint = false;
      return hidePlate();
    }
    hidePlate();
    st.pass ? enter() : knock();
  });
  plateState();
}
function plateState() {
  if (!plate) return;
  plate.setAttribute("aria-label", st.pass ? "Пропуск у тебя: войти в секретную комнату" : "Что такое секретная комната");
  plate.querySelector(".mk").innerHTML = st.pass ? `<span class="dkey">${KEY}</span>` : `<span class="mic lck">${LOCK}</span>`;
  plate.querySelector(".l2").textContent = st.pass ? "дверь открыта — загляни" : "там выигрывают звёзды";
  const l1 = plate.querySelector(".l1");
  h.put(l1, st.pass ? "ПРОПУСК У ТЕБЯ!" : "СЕКРЕТНАЯ КОМНАТА", "gold", {
    fit: Math.max(120, l1.clientWidth - 6),
    tone: { size: 14, sw: 3, depth: 2 },
  });
}
function showPlate(delay) {
  gsap.fromTo(plate, { y: -140, autoAlpha: 1 }, { y: 0, duration: RM ? 0.01 : D.long3, delay, ease: E.pop, overwrite: true });
}
function hidePlate() {
  if (plate)
    gsap.to(plate, { y: -140, duration: RM ? 0.01 : D.medium3, ease: E.in, overwrite: true, onComplete: () => gsap.set(plate, { autoAlpha: 0 }) });
}

export function setupDoor(home) {
  h = home;
  $("#heroTap").setAttribute("aria-label", "Секретная комната");
  build();
  show();
  buildPlate();
  // the plate waits until the screen has shown itself
  const ready = () => (document.body.classList.contains("ready") ? st.hint && showPlate(1.6) : setTimeout(ready, 80));
  ready();
  $("#passKey").innerHTML = KEY;
  h.put($("#passGetTxt"), "ПОЛУЧИТЬ ПРОПУСК", "btnViolet", { fit: 220, tone: { size: 13, sw: 3, depth: 2 } });
  $("#passGet").addEventListener("click", grant);
  if (!RM) {
    gsap.from(door, { scale: 0.6, opacity: 0, duration: D.xlong2, delay: 0.15, ease: E.pop });
    gsap.from(key, { scale: 0, duration: D.long3, delay: 0.9, ease: E.popStrong });
  }
  // the room's own "back" button: the night fades and the home screen comes back with the door shut
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "room-exit") return;
    gsap.to("#heroWin iframe", { opacity: 0, duration: D.medium2, ease: E.in, onComplete: () => location.reload() });
  });
  return { tap: () => (st.pass ? enter() : knock()) };
}
