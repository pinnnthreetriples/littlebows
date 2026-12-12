// The secret room: what the night adds around the star wheel. The wheel, its stand and its show are the same parts as by
// day; this file only hangs the sky behind them (stars, the moon, two constellations, a shooting star now and then), lays
// the clouds along the bottom and puts the way back in the corner. Does nothing unless the page is opened with ?night.
import { D, E } from "../ds/tokens.js";
import { gsap, Q, REDUCED } from "../ds/env.js";
import { pressable } from "../ds/fx.js";
import { NIGHT } from "./config.js";
import { stageEl } from "./state.js";

const el = (tag, cls, html = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
// a constellation: its stars and the lines between them, in a 100 x 80 box
const constellation = (cls, pts, links) =>
  `<svg class="${cls}" viewBox="0 0 100 80">` +
  links.map(([a, b], k) => `<path pathLength="100" style="--dl:${(k * 0.35).toFixed(2)}s" d="M${pts[a]} L${pts[b]}"/>`).join("") +
  pts.map((p, k) => `<circle cx="${p.split(" ")[0]}" cy="${p.split(" ")[1]}" r="${k % 3 ? 2.2 : 3.2}"/>`).join("") +
  "</svg>";

function sky() {
  const back = el("div", "nt"),
    front = el("div", "nt front");
  back.setAttribute("aria-hidden", "true");
  front.setAttribute("aria-hidden", "true");
  // stars: spread by the golden angle so they never bunch, kept to the upper two thirds where the sky is dark
  let stars = "";
  for (let k = 0; k < 26; k++) {
    const x = (k * 61.8 + 7) % 100,
      y = (k * 38.2 + 3) % 62,
      s = 7 + ((k * 5) % 11);
    stars += `<i class="tw" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--s:${s}px;--dl:${(-k * 0.37).toFixed(2)}s"></i>`;
  }
  back.innerHTML =
    stars +
    '<span class="moon"><i></i><img src="art/nt_moon.png" alt=""></span>' +
    constellation(
      "cs1",
      ["8 14", "34 6", "58 24", "82 12", "66 52", "40 70"],
      [
        [0, 1],
        [1, 2],
        [2, 3],
        [2, 4],
        [4, 5],
      ],
    ) +
    constellation(
      "cs2",
      ["6 40", "30 16", "56 30", "90 8"],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    ) +
    '<i class="shoot"></i>';
  front.innerHTML = '<img class="cl a" src="art/nt_cloud.png" alt=""><img class="cl b" src="art/nt_cloud.png" alt="">';
  back.insertAdjacentHTML("beforeend", '<img class="cl c" src="art/nt_cloud.png" alt="">');
  // the sky hangs behind the wheel and its light; two clouds lie in front of the stand
  stageEl.insertBefore(back, stageEl.firstChild);
  stageEl.insertBefore(front, stageEl.querySelector(".haze"));
  if (!REDUCED) shoot(back.querySelector(".shoot"), back);
}
// a shooting star crosses a corner of the sky every few seconds, each time somewhere else
function shoot(s, box) {
  const go = () => {
    const w = box.clientWidth,
      x = w * (0.25 + Math.random() * 0.7),
      y = 20 + Math.random() * 150,
      len = 150 + Math.random() * 110;
    gsap
      .timeline({ delay: 2.5 + Math.random() * 5, onComplete: go })
      .set(s, { x, y, rotation: 148, scaleX: 0.2, opacity: 0 })
      .to(s, { opacity: 1, scaleX: 1, duration: D.short4, ease: E.out })
      .to(s, { x: x - len * 0.85, y: y + len * 0.53, duration: D.xlong1, ease: E.in }, 0)
      .to(s, { opacity: 0, scaleX: 0.3, duration: D.medium1, ease: E.in }, 0.42);
  };
  go();
}
// the way out of the room: the home page that holds it closes it; a room opened on its own goes back where it came from
const leave = () => {
  if (parent !== window) parent.postMessage({ type: "room-exit" }, location.origin);
  else location.href = Q.get("from") === "home" ? "shell/v3.html?secret=1" : "index.html?secret=1";
};
/** No key for a spin: a sheet says where keys come from and leads back to the wheel. */
export function noKeys() {
  if (document.getElementById("nokeys")) return;
  const f = document.createElement("iframe");
  f.id = "nokeys";
  f.title = "Нужен ключ";
  f.src = "funnel/nokeys.html";
  document.body.appendChild(f);
}
addEventListener("message", (e) => {
  if (e.origin !== location.origin || !/^nokeys-/.test(e.data)) return;
  document.getElementById("nokeys")?.remove();
  if (e.data === "nokeys-exit") leave();
});
function back() {
  const b = el("button", "ntback");
  b.setAttribute("aria-label", "Назад");
  pressable(b, { weight: "light" });
  b.addEventListener("click", leave);
  document.body.appendChild(b);
}
if (NIGHT) {
  sky();
  back();
}
