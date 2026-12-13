// The long bar under the wheel (#spin): its word, its lamps along the gold frame, and the stars a press knocks out.
// It is the tap-to-boost meter during a spin; turbo.js decides its states.
import { D, E } from "../ds/tokens.js";
import { gsap, REDUCED } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { pressable } from "../ds/fx.js";
import { S, btn, btnText, stageEl, TX } from "./state.js";

let btnWave = null;
export function setBtn(text, cls) {
  if (S.popped && cls === "off") return; // the bar has burst: there is nothing left to write on
  btn.className = `spin ${cls}`;
  if (btnWave) btnWave.kill();
  const r = TX.row(text, "btnGreen", { fit: 236, tone: { size: 34, sw: 4.5, depth: 4 } });
  btnText.replaceChildren(r.el);
  // a meter word keeps surging; every new word springs in instead of just appearing.
  // "idle": the bar is see-through while it waits, its word needs no shine
  btnWave = REDUCED ? null : cls.includes("meter") ? TX.surge(r) : null;
  if (!REDUCED && S.spins) motion.popIn(r.el, { from: 0.6, duration: D.medium4 });
}
// the bar has burst: its word stops
export function stopBtnWave() {
  if (btnWave) btnWave.kill();
}

export function setupBar() {
  pressable(btn, { weight: "medium" });
  // button bulbs: separate lamps set along the gold frame, lit one after another as two running lights
  const bl = btn.querySelector(".bl"),
    N = 22,
    R = 53.3,
    L = 217,
    X0 = 64.5,
    YC = 64.25,
    per = 2 * L + 2 * Math.PI * R; // same ring as layerBtn() in fx.js, for a 346px box
  for (let n = 0; n < N; n++) {
    let d = ((n + 0.5) / N) * per,
      x,
      y;
    if (d < L) {
      x = X0 + d;
      y = YC - R;
    } else if ((d -= L) < Math.PI * R) {
      const an = d / R;
      x = X0 + L + R * Math.sin(an);
      y = YC - R * Math.cos(an);
    } else if ((d -= Math.PI * R) < L) {
      x = X0 + L - d;
      y = YC + R;
    } else {
      const an = (d - L) / R;
      x = X0 - R * Math.sin(an);
      y = YC + R * Math.cos(an);
    }
    const u = document.createElement("u");
    u.style.left = `${x.toFixed(1)}px`;
    u.style.top = `${y.toFixed(1)}px`;
    u.style.setProperty("--d", `${(-((n % (N / 2)) / (N / 2)) * 1.7).toFixed(2)}s`);
    u.appendChild(document.createElement("b"));
    bl.appendChild(u);
  }
  // a press knocks gold stars out from under the glass
  btn.addEventListener("pointerdown", () => {
    if (REDUCED) return;
    for (let n = 0; n < 7; n++) {
      const im = new Image();
      im.src = "art/bt_star.webp";
      im.className = "fxstar";
      stageEl.appendChild(im);
      const an = -Math.PI * (0.08 + (0.84 * (n + Math.random() * 0.6)) / 7),
        r = 90 + Math.random() * 70,
        x0 = 195 + Math.cos(an) * 120,
        y0 = 620;
      gsap.fromTo(
        im,
        { x: x0, y: y0, scale: 0.2, rotation: Math.random() * 90, opacity: 1 },
        {
          x: x0 + Math.cos(an) * r,
          y: y0 + Math.sin(an) * r,
          scale: 0.5 + Math.random() * 0.6,
          rotation: "+=" + (120 + Math.random() * 200),
          duration: D.long4 + Math.random() * 0.25,
          ease: E.out,
        },
      );
      motion.dropOut(im, { delay: 0.5, onComplete: () => im.remove() });
    }
  });
}
