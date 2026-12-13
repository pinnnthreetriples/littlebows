// The window's DOM: its markup for one prize, the fx canvas, and the drawn letter rows of the title, the prize name,
// the shop price and the button labels; then the buttons get their frames and their answer to the finger.
import { pressable, layerBtn } from "../ds/fx.js";
import { W, H, MX, MY } from "./state.js";
import { ribbonTitle } from "../ds/ribbon.js";

// a window button: the ds lamp button, variant .mid
const btn = (cls, text) =>
  `<button class="cta mid wb ${cls}${text.length > 12 ? " long" : ""}" data-a="${text}"><span data-t="${text}"></span></button>`;

/** Makes the window element for scene `s` and puts it on the stage. Sets w.el, w.cv, w.x and s.title, s.name, s.priceRow. */
export function build(w, s) {
  const { c, res, q } = s,
    { TX, DPR } = w;
  const el = document.createElement("div");
  el.className = `win k-${res.kind} t-${c.tone}`;
  el.innerHTML =
    `<div class="dark"></div><canvas></canvas>` +
    `<div class="rib rb"><canvas></canvas><div class="tt"></div>` +
    `<img class="gs g1" src="art/fx_glint.webp" alt=""><img class="gs g2" src="art/fx_glint.webp" alt=""></div>` +
    `<div class="body">${c.value ? `<div class="val"><span></span></div>` : ""}` +
    `<div class="pn"><div class="orn"><b></b><img src="art/fx_star.webp" alt=""><b></b></div>${c.name ? `<div class="nm"></div>` : ""}` +
    `<div class="ln">${c.line}</div>` +
    (c.sent ? `<div class="sn"><span class="ck"><u></u><img src="art/ui_check.webp" alt=""></span><span class="st">${c.sent}</span></div>` : "") +
    `</div>` +
    (c.qty
      ? `<div class="qt">Сколько видео?</div><div class="qty">${c.qty.map((n) => `<button class="qc" data-n="${n}"><span></span></button>`).join("")}</div>` +
        `<div class="tot"><span id="wold"><span class="op"></span><u></u></span><span id="wnew"></span></div>`
      : "") +
    (c.cross ? `<button class="wx xb" aria-label="Закрыть"></button>` : "") +
    `<div class="acts">${c.acts.map(([cls, text]) => btn(cls, text)).join("")}</div></div>`;
  w.stage.appendChild(el);
  w.el = el;
  w.cv = el.querySelector("canvas");
  w.cv.width = (W + 2 * MX) * DPR;
  w.cv.height = (H + 2 * MY) * DPR;
  w.x = w.cv.getContext("2d");
  s.title = ribbonTitle(TX, c.title.toUpperCase(), c.tone);
  q(".tt").appendChild(s.title.el);
  s.name = c.name ? TX.row(c.name, "name", { fit: 330 }) : null;
  if (s.name) q(".nm").appendChild(s.name.el);
  s.priceRow = null;
  const pr = q("#wprice");
  if (res.price && pr) {
    s.priceRow = TX.row("$" + res.price.toFixed(2), "price");
    pr.replaceChildren(s.priceRow.el);
  }
}

/** Button labels as drawn letter rows (the discount's buy button is labelled by the discount itself), frames and press. */
export function buttons(w, s) {
  const { c, all } = s;
  s.labels = [];
  all(".wb > span").forEach((sp) => {
    if (c.qty) return;
    const r = w.TX.row(sp.dataset.t, "btnGreen", { fit: c.star ? 112 : 142 });
    sp.appendChild(r.el);
    s.labels.push(r);
    if (c.star) {
      sp.classList.add("cst");
      const im = new Image();
      im.src = "art/rb_star.webp";
      im.alt = "";
      sp.appendChild(im);
    }
  });
  all(".wb").forEach((b) => layerBtn(b));
  all(".qc").forEach((b) => {
    layerBtn(b);
    b.classList.toggle("v", !b.classList.contains("on"));
  });
  all(".wb, .qc, .wx").forEach((b) => pressable(b, { weight: b.classList.contains("wb") ? "medium" : "light" }));
}
