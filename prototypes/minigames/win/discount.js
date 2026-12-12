// The discount window: the quantity chips, the old price struck out and the new one landing, and the burn timer.
import { color, D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { sfx, hap } from "../ds/fx.js";
import { W } from "./state.js";

/** Sets up the chips and the price. Returns playPrice(): the price scene for the chip picked, played on the window's cue. */
export function discount(w, s) {
  const { c, q, all } = s,
    { TX, REDUCED } = w;
  q(".wb.b1 span").replaceChildren(TX.row("КУПИТЬ", "btnGreen", { fit: 142 }).el);
  all(".qc").forEach((b) => {
    const v = TX.row(b.dataset.n, "btnViolet", { tone: { size: 19 } }).el,
      g = TX.row(b.dataset.n, "btnGreen", { tone: { size: 19 } }).el;
    v.classList.add("lv");
    g.classList.add("lg");
    b.firstChild.append(v, g);
  });
  const setQty = (n, live) => {
    all(".qc").forEach((b) => {
      const on = +b.dataset.n === n;
      b.classList.toggle("on", on);
      if (b.classList.contains("lb")) b.classList.toggle("v", !on);
      if (live && !REDUCED) gsap.to(b, { scale: on ? 1.08 : 1, y: on ? -3 : 0, duration: D.medium4, ease: E.popMax });
      else gsap.set(b, { scale: on ? 1.08 : 1, y: on ? -3 : 0 });
    });
    if (live) {
      sfx.chip();
      hap("select");
    }
    priceSeq(n, REDUCED ? 2 : live ? 1 : 0);
  };
  let ptl = null,
    psh = null,
    qn = c.pick;
  const wold = q("#wold"),
    wnew = q("#wnew"),
    bar = wold.querySelector("u");
  // the old price shows first, a red line strikes it out, it steps aside and the new price lands.
  // mode: 0 = old price hidden, waiting for its cue · 1 = play the scene · 2 = stand at its end (reduced motion)
  const priceSeq = (n, mode) => {
    qn = n;
    if (ptl) ptl.kill();
    if (psh) psh.kill();
    const o = TX.row("$" + (3.99 * n).toFixed(2), "price", {
        tone: { size: 25, fill: [color("white"), color("violet-1"), color("violet-3")], stroke: color("violet-14"), under: color("ink-5") },
      }),
      r = TX.row("$" + (c.unit * n).toFixed(2), "price", { tone: { size: 27 } });
    wold.querySelector(".op").replaceChildren(o.el);
    wnew.replaceChildren(r.el);
    const aside = () => {
      wold.style.marginLeft = `${-o.width * 0.22}px`;
    };
    gsap.set(wold, { scale: 1, opacity: 1, x: 0 });
    wold.style.marginLeft = "0px";
    gsap.set(bar, { scaleX: 0, rotation: -4 });
    if (mode === 2) {
      aside();
      gsap.set(wold, { scale: 0.78, opacity: 1 });
      gsap.set(bar, { scaleX: 1 });
      wnew.style.display = "block";
      return;
    }
    wnew.style.display = "none";
    gsap.set(o.letters, { opacity: 0 });
    if (mode === 0) return;
    ptl = gsap.timeline();
    ptl
      .add(TX.stamp(o, { each: 0.04, from: 2.2 }), 0)
      .call(() => sfx.whoosh(), null, 0.55)
      .fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: D.medium3, ease: E.inOut }, 0.55)
      .to(o.letters, { x: 3, duration: D.short1, yoyo: true, repeat: 3, stagger: 0.035, ease: E.wave }, 0.6)
      .fromTo(wold, { scale: 1 }, { scale: 1.08, duration: D.short3, yoyo: true, repeat: 1, ease: E.out }, 0.87)
      .call(
        () => {
          if (!w.el) return;
          const k = w.stage.getBoundingClientRect().width / W,
            a = wold.getBoundingClientRect().left;
          aside();
          wnew.style.display = "block";
          const b = wold.getBoundingClientRect().left;
          gsap.fromTo(wold, { x: (a - b) / k }, { x: 0, scale: 0.78, opacity: 1, duration: D.long1, ease: E.outStrong });
          TX.slam(r);
          sfx.slam();
          hap("medium");
          gsap.fromTo(w.A, { flash: 0.14 }, { flash: 0, duration: D.medium4, ease: E.out });
          psh = TX.shine(r, { delay: 1, rest: 2, each: 0.05, lift: 3.5 });
          w.loops.push(psh);
        },
        null,
        1.1,
      );
    w.loops.push(ptl);
  };
  setQty(c.pick, false);
  all(".qc").forEach((b) => b.addEventListener("click", () => setQty(+b.dataset.n, true)));
  return () => priceSeq(qn, 1);
}

// timer: gold sprite digits in fixed cells; a digit that changes drops out and the new one lands with a flash
export function timer(w, s) {
  const { TX, REDUCED } = w,
    tmEl = s.q("#wtm"),
    two = (n) => String(n).padStart(2, "0"),
    TM = { size: 20, sw: 3, depth: 2 },
    cells = [];
  let left = 86399;
  const fmt = () => `${two(Math.floor(left / 3600))}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
  const DW = Math.max(...[..."0123456789"].map((d) => TX.row(d, "price", { tone: TM }).width)) + 1;
  const put = (cell, ch, live) => {
    const r = TX.row(ch, "price", { tone: TM }),
      old = cell.cur;
    r.el.style.position = "absolute";
    r.el.style.top = "0";
    r.el.style.left = `${(cell.w - r.width) / 2}px`;
    cell.cur = r;
    cell.ch = ch;
    cell.el.appendChild(r.el);
    if (live && !REDUCED) {
      if (old) gsap.to(old.el, { y: 13, opacity: 0, duration: D.medium1, ease: E.in, onComplete: () => old.el.remove() });
      gsap.fromTo(r.el, { y: -15, opacity: 0 }, { y: 0, opacity: 1, duration: D.medium4, ease: E.popStrong });
      motion.flashOut(r.hots, { from: 0.9, duration: D.long1 });
    } else if (old) old.el.remove();
  };
  tmEl.textContent = "";
  [...fmt()].forEach((ch) => {
    const span = document.createElement("span");
    span.className = "tc";
    const cw = ch === ":" ? DW * 0.5 : DW;
    span.style.width = `${cw}px`;
    tmEl.appendChild(span);
    const cell = { el: span, w: cw, cur: null, ch };
    cells.push(cell);
    put(cell, ch, false);
  });
  w.loops.push(
    gsap.to(
      {},
      {
        duration: D.xlong4,
        repeat: -1,
        onRepeat: () => {
          if (!w.el) return;
          left = Math.max(0, left - 1);
          [...fmt()].forEach((ch, n) => {
            if (cells[n].ch !== ch) put(cells[n], ch, true);
          });
        },
      },
    ),
  );
  if (!REDUCED)
    w.loops.push(
      gsap.to(
        cells.filter((cell) => cell.ch === ":").map((cell) => cell.el),
        { opacity: 0.45, duration: D.long3, ease: E.wave, yoyo: true, repeat: -1 },
      ),
    );
}
