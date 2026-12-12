import { D, E } from "../ds/tokens.js";
import { gsap, $, Q, STILL, backdrop, topbar, ribbon, lamp, put, rigHTML, intro, sfx, live } from "./kit.js";
import { makeWheel } from "./wheelkit.js";
import { showResult } from "./result.js";
import { almost } from "./sheets.js";
const STAR = Q.get("w") === "star",
  PAID = Q.has("paid"),
  app = $("#app");
if (STAR) app.classList.add("night");
backdrop(app);
const top = topbar(app, {
  stars: +(Q.get("bal") || 0),
  tries: +(Q.get("tr") || (STAR ? 1 : 2)),
  burn: Q.has("burn") ? 72 * 3600 - 12 : 0,
  stt: STAR,
});
const rb = ribbon(STAR ? "ЗВЁЗДНОЕ КОЛЕСО" : "КОЛЕСО УДАЧИ", STAR ? "epic" : "", 0.62);
app.appendChild(rb);
const host = document.createElement("section");
host.className = "whost";
app.appendChild(host);
const vig = document.createElement("div");
vig.className = "vig";
app.appendChild(vig);
const REG = [
  { k: "tk", n: "+1", col: "amber", res: "try1" },
  { k: "emp", n: "", col: "green", res: "empty" },
  { k: "tk3", n: "+3", col: "pink", res: "try3" },
  { k: "stk", n: "", col: "cyan", res: "startry" },
  { k: "tk", n: "+1", col: "amber", res: "try1" },
  { k: "emp", n: "", col: "blue", res: "empty" },
  { k: "chest", n: "", col: "violet", res: "chest" },
  { k: "tk", n: "+1", col: "green", res: "try1" },
];
const STARS = [
  { k: "s100", n: "100", col: "violet", res: "s100" },
  { k: "emp", n: "", col: "blue", res: "empty" },
  { k: "s5", n: "5", col: "pink", res: "s5" },
  { k: "s20", n: "20", col: "cyan", res: "s20" },
  { k: "s2", n: "2", col: "violet", res: "s2" },
  { k: "chest", n: "", col: "pink", res: "chest" },
  { k: "s10", n: "10", col: "blue", res: "s10" },
  { k: "s50", n: "50", col: "cyan", res: "s50" },
];
const SECT = STAR ? STARS : REG;
if (PAID) {
  const p = document.createElement("div");
  p.className = "paid";
  const pips = [0, 1, 2, 3, 4].map((k) => `<i class="pip${k < 3 ? " on" : k === 3 ? " next" : ""}" style="--d:${-k * 0.3}s"></i>`).join("");
  p.innerHTML = `<div class="gua jel"><span class="in"><img src="../art/ui_check.png" alt=""><span class="t"></span></span></div>
<div class="cnt cap shadow" aria-label="До сундука 3 из 5"><i class="sheen"></i><span class="in"><span class="cap2">до сундука</span><span class="pips">${pips}</span>\
<span class="of"></span><span class="chw">${rigHTML("chest", 62)}</span></span></div>`;
  app.appendChild(p);
  put($(".gua .t", p), "ПЕРВАЯ — ПРИЗ ГАРАНТИРОВАН", "btnGreen", 10.5, { fit: Math.min(innerWidth, 430) - 110 });
  put($(".cnt .of", p), "3 ИЗ 5", "gold", 14);
}
const btn = document.createElement("button");
app.appendChild(btn);
const wheel = makeWheel(host, { sectors: SECT, star: STAR, ped: !PAID });
const label = (t) => lamp(btn, t, { size: 26, idle: t === "КРУТИТЬ" });
label("КРУТИТЬ");
const idx = (res) => {
  const all = SECT.map((s, i) => (s.res === res ? i : -1)).filter((i) => i >= 0);
  return all[Math.floor(Math.random() * all.length)];
};
const toChest = () => {
  if (STILL) return;
  gsap.to("#flash", {
    opacity: 1,
    duration: D.medium4,
    delay: 0.2,
    ease: E.in,
    onComplete: () => {
      location.href = "chest.html?st=drop";
    },
  });
};
const sheetAfter = (c) => {
  if (c.burn) almost({ have: top.S.stars, order: Q.get("ord") || "video" }).show();
};
function result(s) {
  label("КРУТИТЬ");
  btn.classList.remove("off");
  if (s.res === "chest") return toChest();
  showResult(s.res, {
    top,
    onClose: (c) => {
      wheel.reset();
      sheetAfter(c);
    },
  });
}
btn.addEventListener("click", () => {
  if (wheel.T.busy) return;
  sfx.unlock();
  btn.classList.add("off");
  label("УДАЧИ!");
  const want = Q.get("to");
  wheel.spin(want ? idx(want) : Math.floor(Math.random() * 8), { vig, onDone: result });
});
intro(
  gsap
    .timeline()
    .from(top.el.children, { y: -30, opacity: 0, duration: D.long1, stagger: 0.06, ease: E.pop })
    .from(wheel.el, { opacity: 0, duration: D.long3 }, 0.1)
    .from(host, { scale: 0.6, duration: D.xlong2, ease: E.pop }, 0.1)
    .from([...document.querySelectorAll(".paid > *"), rb], { y: 20, opacity: 0, duration: D.long1, stagger: 0.1, ease: E.pop }, 0.5)
    .from(btn, { y: 40, opacity: 0, duration: D.long2, ease: E.pop }, 0.55),
);
// direct states for the contents page: ?land=<result> shows the wheel stopped on it, ?res=<result> its win screen
if (Q.get("land")) {
  wheel.show(idx(Q.get("land")));
  if (Q.get("land") === "chest") toChest();
}
if (Q.get("res")) showResult(Q.get("res"), { top, onClose: (c) => sheetAfter(c) });
if (Q.get("go")) setTimeout(() => btn.click(), 600);
