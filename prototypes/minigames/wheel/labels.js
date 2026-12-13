// The prize on each sector, baked once: the prize art (rig rest pose or icon) and its gold number, as two sprites so
// the draw loop can move the number on its own.
import { color } from "../ds/tokens.js";
import { DPR, canvas } from "../ds/env.js";
import { art, rigs } from "./art.js";
import { RS, LW, LH, LY, STEP, WIDE, NUM_R, NUM_GAP, NUM_POP, PRIZES } from "./config.js";

function bakeLabel(p, part) {
  const [c, x] = canvas(LW, LH);
  const ic =
      p.num === "×10" && art.ic_vchest ? art.ic_vchest : p.num === "×5" && art.ic_vstack ? art.ic_vstack : art[`ic_${p.kind}`] || art.ic_ticket,
    s = (p.kind === "empty" ? 112 : 158) / Math.max(ic.width, ic.height);
  const iw = ic.width * s,
    ih = ic.height * s,
    cy = p.num ? 84 : 104; // where the prize's centre stands in its box (config.js moves the box with N)
  x.shadowColor = color("ink-5", 0.55);
  x.shadowBlur = 10 * DPR;
  x.shadowOffsetY = 7 * DPR;
  // the number sits at radius NUM_R from the centre (the wedge is wider there than it was before), under the prize
  const ty = rigs.ready ? RS - LY - NUM_R : cy + ih / 2 + 12;
  c.cy = cy;
  c.ty = ty;
  if (part !== "num") {
    if (rigs.ready) {
      x.shadowColor = "transparent";
      x.save();
      x.translate(LW / 2, cy);
      rigs.draw(x, p.r, 99, 0, 0);
      x.restore();
      x.shadowColor = color("ink-5", 0.55);
    } else x.drawImage(ic, LW / 2 - iw / 2, cy - ih / 2, iw, ih);
  }
  if (p.num && part !== "icon") {
    // NUMBER: the multiplier sign and the percent sign are set smaller than the digits (as on real prize wheels), and the whole
    // number is fitted into the wedge of one sector at its narrow (inner) edge with a clear margin from both dividers: first it is
    // tightened a little, then made smaller if it still does not fit. So no number can touch its neighbour at any angle.
    const pcs =
      p.num[0] === "×"
        ? [
            ["×", 0.64],
            [p.num.slice(1), 1],
          ]
        : p.num.endsWith("%")
          ? [
              [p.num.slice(0, -1), 1],
              ["%", 0.62],
            ]
          : [[p.num, 1]];
    // the digits start at 54 px for eight sectors, a little larger on wide sectors (they are shrunk below until they fit)
    let F = 54 * Math.max(1, Math.min(1.2, WIDE));
    const wOf = (f) =>
      pcs.reduce((w, [t, k]) => {
        x.font = `900 ${f * k}px Unbounded`;
        return w + x.measureText(t).width;
      }, 0) + 12;
    const room = (f) => (2 * ((NUM_R - f * 0.52 - NUM_POP * f * 0.52) * Math.tan(STEP / 2) - NUM_GAP)) / (1 + NUM_POP);
    let sx = Math.max(0.86, Math.min(1, room(F) / wOf(F)));
    for (let n = 0; n < 12 && wOf(F) * sx > room(F); n++) F *= 0.97;
    const tw = wOf(F) - 12,
      cap = F * 0.76,
      base = ty + cap / 2;
    x.save();
    x.translate(LW / 2, 0);
    x.scale(sx, 1);
    x.textBaseline = "alphabetic";
    x.textAlign = "left";
    x.lineJoin = "round";
    const each = (fn) => {
      let px = -tw / 2;
      for (const [t, k] of pcs) {
        x.font = `900 ${F * k}px Unbounded`;
        fn(t, px);
        px += x.measureText(t).width;
      }
    };
    x.shadowBlur = 8 * DPR;
    x.shadowOffsetY = 5 * DPR;
    x.shadowColor = color("ink-5", 0.7);
    x.lineWidth = (12 * F) / 54;
    x.strokeStyle = color("violet-16");
    each((t, px) => x.strokeText(t, px, base));
    x.shadowColor = "transparent";
    x.lineWidth = (5 * F) / 54;
    x.strokeStyle = color("orange-7");
    each((t, px) => x.strokeText(t, px, base + 1.5));
    const g = x.createLinearGradient(0, base - cap, 0, base);
    g.addColorStop(0, color("yellow-2"));
    g.addColorStop(0.5, color("gold-5"));
    g.addColorStop(1, color("gold-9"));
    x.fillStyle = g;
    each((t, px) => x.fillText(t, px, base));
    const hl = x.createLinearGradient(0, base - cap, 0, base - cap * 0.45);
    hl.addColorStop(0, color("white", 0.7));
    hl.addColorStop(1, color("white", 0));
    x.fillStyle = hl;
    each((t, px) => x.fillText(t, px, base));
    x.restore();
  }
  return c;
}

export const icons = PRIZES.map((p) => bakeLabel(p, "icon")),
  nums = PRIZES.map((p) => (p.num ? bakeLabel(p, "num") : null));
