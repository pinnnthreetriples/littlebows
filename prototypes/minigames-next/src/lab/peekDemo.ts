// The demo of the blurred preview («предпоказ», games/chest/peek.ts), for the owner to compare its variants on the real
// game: a bar on top switches the path (one video = three chests, 5 or 10 videos = the deck) and the variant (`&peek=N`),
// and turns the pieces off (`&nopiece`: what a video without a piece looks like). The pieces here are STAND-INS drawn by
// code (fireworks, a rope walker, a carousel), blurred as the real ones will be (6 px on 160 × 160); in the game they
// will be cut from the very video won. Never in the bot's build (main.ts loads this only in the demo).
import fireworks from "./peek/fireworks.webp?url";
import rope from "./peek/rope.webp?url";
import carousel from "./peek/carousel.webp?url";

const SHEETS = [fireworks, rope, carousel];
const q = new URLSearchParams(location.search);

/** `&nopiece` (all) or `&nopiece=2,3` (those, counted from 1): videos without a piece */
function without(i: number): boolean {
  if (!q.has("nopiece")) return false;
  const v = q.get("nopiece");
  return !v || v.split(",").map(Number).includes(i + 1);
}

/** the stand-in sheets of `n` videos, in turn; null where `&nopiece` says so */
export function demoPeeks(n: number): (string | null)[] {
  return Array.from({ length: n }, (_, i) => (without(i) ? null : SHEETS[i % SHEETS.length]));
}

const PATHS = [
  { id: "trio", label: "1 видео: 3 сундука", q: "trio=1&bal=500", names: ["Как сейчас", "Щёлка после выбора", "Окошки на сундуках", "Зажми и подсмотри", "Только своё"] },
  { id: "5", label: "5 видео", q: "keys=0&show=4&cards=5", names: ["Как сейчас", "На каждой карте", "Веер из сундука", "В итоге"] },
  { id: "10", label: "10 видео", q: "keys=0&show=7&cards=10", names: ["Как сейчас", "На каждой карте", "Веер из сундука", "В итоге"] },
];

function go(path: string, peek: number, nopiece: boolean): void {
  const p = PATHS.find((x) => x.id === path) ?? PATHS[0];
  sessionStorage.removeItem("lbDemoTrioDone");
  location.search = `?demo&lang=ru&${p.q}&peek=${peek}${nopiece ? "&nopiece" : ""}&path=${p.id}`;
}

/** the bar on top of the demo */
export function peekBar(): void {
  if (q.get("bar") === "0") return;
  const path = q.get("path") ?? (q.has("trio") ? "trio" : q.get("cards") === "10" ? "10" : "5"), peek = Number(q.get("peek") ?? 0), off = q.has("nopiece");
  const p = PATHS.find((x) => x.id === path) ?? PATHS[0];
  const bar = document.createElement("div");
  bar.setAttribute("style", "position:fixed;left:0;right:0;top:0;z-index:9999;font:600 10px/1.2 system-ui,sans-serif;color:#fff;background:rgba(20,8,40,.8);padding:3px 4px 3px;display:flex;flex-wrap:wrap;gap:3px;align-items:center;pointer-events:auto");
  const btn = (text: string, on: boolean, fn: () => void, wide = false) => {
    const b = document.createElement("button");
    b.textContent = text;
    b.setAttribute("style", `font:inherit;color:${on ? "#2a1600" : "#fff"};background:${on ? "#ffcf4a" : "rgba(255,255,255,.12)"};border:0;border-radius:8px;padding:2px ${wide ? 6 : 5}px;cursor:pointer`);
    b.onclick = (e) => {
      e.stopPropagation();
      fn();
    };
    bar.appendChild(b);
  };
  PATHS.forEach((x) => btn(x.label, x.id === p.id, () => go(x.id, peek && peek < x.names.length ? peek : 1, off), true));
  btn("↻", false, () => go(p.id, peek, off));
  p.names.forEach((n, i) => btn(i ? `${i}. ${n}` : n, i === peek, () => go(p.id, i, off)));
  btn(off ? "☑ без кусочка" : "☐ без кусочка", off, () => go(p.id, peek, !off));
  const note = document.createElement("div");
  note.textContent = "Кусочки-заглушки (нарисованы). В игре — из того самого выигранного видео.";
  note.setAttribute("style", "flex-basis:100%;font-weight:400;opacity:.7;font-size:9px");
  bar.appendChild(note);
  document.body.appendChild(bar);
}
