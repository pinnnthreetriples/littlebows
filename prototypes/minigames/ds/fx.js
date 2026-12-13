// Sound (synthesised with WebAudio, no files), haptics and the one press behaviour shared by every button.
import { D, E } from "./tokens.js";
import { tg } from "../net/tg.js";
const gsap = window.gsap;
let ac = null,
  master = null,
  muted = false;

function audio() {
  if (muted) return null;
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ac = new C();
    master = ac.createGain();
    master.gain.value = 0.55;
    master.connect(ac.destination);
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}
// one oscillator note with a pitch glide and a fast-attack / exponential-release envelope
function tone({ f = 440, f2 = 0, type = "sine", t = 0.12, g = 0.3, at = 0 }) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator(),
    v = a.createGain(),
    s = a.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, s);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + t);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + 0.006);
  v.gain.exponentialRampToValueAtTime(0.0001, s + t);
  o.connect(v);
  v.connect(master);
  o.start(s);
  o.stop(s + t + 0.02);
}
let noiseBuf = null;
function noise({ t = 0.2, g = 0.3, at = 0, f = 2000, f2 = 0, q = 1, type = "bandpass" }) {
  const a = audio();
  if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = a.createBufferSource(),
    flt = a.createBiquadFilter(),
    v = a.createGain(),
    s = a.currentTime + at;
  n.buffer = noiseBuf;
  n.loop = true;
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f, s);
  if (f2) flt.frequency.exponentialRampToValueAtTime(f2, s + t);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + 0.012);
  v.gain.exponentialRampToValueAtTime(0.0001, s + t);
  n.connect(flt);
  flt.connect(v);
  v.connect(master);
  n.start(s);
  n.stop(s + t + 0.02);
}
const bell = (f, at, g = 0.2, t = 0.5) => {
  tone({ f, type: "sine", t, g, at });
  tone({ f: f * 2.01, type: "sine", t: t * 0.6, g: g * 0.35, at });
  tone({ f: f * 3.02, type: "triangle", t: t * 0.3, g: g * 0.15, at });
};
const C5 = 523.25,
  semi = (n) => C5 * Math.pow(2, n / 12);

export const sfx = {
  unlock: () => {
    audio();
  },
  mute: (m) => {
    muted = m;
  },
  press: () => {
    tone({ f: 420, f2: 240, type: "triangle", t: 0.07, g: 0.25 });
    noise({ t: 0.035, g: 0.12, f: 3200, q: 2 });
  },
  release: () => {
    tone({ f: 620, f2: 880, type: "triangle", t: 0.06, g: 0.14 });
  },
  // pointer hitting a divider; speed 0..1 raises the pitch
  tick: (speed) => {
    noise({ t: 0.03, g: 0.2, f: 1900 + speed * 2600, q: 7 });
    tone({ f: 700 + speed * 900, type: "square", t: 0.018, g: 0.05 });
  },
  launch: () => {
    noise({ t: 0.7, g: 0.28, f: 260, f2: 2600, q: 1.1 });
    tone({ f: 90, f2: 260, type: "sawtooth", t: 0.5, g: 0.1 });
  },
  tap: (n) => {
    bell(semi(Math.min(n, 14)), 0, 0.16, 0.22);
  },
  turbo: () => {
    noise({ t: 1.0, g: 0.32, f: 220, f2: 5200, q: 0.9 });
    tone({ f: 110, f2: 660, type: "sawtooth", t: 0.9, g: 0.14 });
    [0, 4, 7, 12].forEach((s, i) => bell(semi(s + 12), 0.05 + i * 0.07, 0.16, 0.4));
  },
  // tension: one low drum hit, called on every late tick
  drum: (k) => {
    tone({ f: 120 + k * 40, f2: 55, type: "sine", t: 0.22, g: 0.3 + k * 0.15 });
  },
  charge: () => {
    tone({ f: 110, f2: 880, type: "sawtooth", t: 0.6, g: 0.12 });
    noise({ t: 0.6, g: 0.2, f: 300, f2: 6000, q: 1.2 });
  },
  near: () => {
    tone({ f: 392, f2: 277, type: "triangle", t: 0.55, g: 0.16 });
  },
  stop: () => {
    tone({ f: 150, f2: 52, type: "sine", t: 0.32, g: 0.55 });
    noise({ t: 0.09, g: 0.25, f: 900, q: 1 });
  },
  whoosh: () => {
    noise({ t: 0.32, g: 0.18, f: 500, f2: 3400, q: 1 });
  },
  count: (k) => {
    tone({ f: 900 + k * 700, type: "square", t: 0.02, g: 0.045 });
  },
  slam: () => {
    tone({ f: 190, f2: 60, type: "sine", t: 0.26, g: 0.5 });
    noise({ t: 0.07, g: 0.22, f: 1400, q: 1 });
  },
  coin: () => {
    bell(1600 + Math.random() * 1100, 0, 0.05, 0.12);
  },
  // tier 0 small ding .. 3 long fanfare
  win: (tier) => {
    const up = [
      [0, 7],
      [0, 4, 7, 12],
      [0, 4, 7, 12, 16, 19],
      [0, 4, 7, 12, 7, 12, 16, 19, 24],
    ][Math.max(0, Math.min(3, tier))];
    up.forEach((s, i) => bell(semi(s), i * (tier >= 3 ? 0.11 : 0.085), 0.2, tier >= 2 ? 0.7 : 0.45));
    if (tier >= 2) {
      const at = up.length * 0.1;
      [0, 4, 7, 12].forEach((s) => {
        tone({ f: semi(s + (tier >= 3 ? 12 : 0)), type: "sawtooth", t: tier >= 3 ? 1.6 : 0.9, g: 0.05, at });
      });
      noise({ t: 1.2, g: 0.06, f: 6000, q: 0.6, at });
    }
  },
  lose: () => {
    tone({ f: 330, f2: 262, type: "triangle", t: 0.26, g: 0.2 });
    tone({ f: 262, f2: 196, type: "triangle", t: 0.4, g: 0.2, at: 0.24 });
  },
  chip: () => {
    bell(semi(7), 0, 0.12, 0.16);
  },
};

// Telegram haptics where present, plain vibration otherwise, silence on desktop
const VIB = { light: 8, medium: 14, heavy: 26, rigid: 12, soft: 8, select: 4, success: [12, 40, 18], warning: [22, 60, 22] };
export function hap(kind) {
  try {
    const h = tg()?.HapticFeedback; // also the top page's, for a page in a frame
    if (h) {
      if (kind === "success" || kind === "warning") h.notificationOccurred(kind);
      else if (kind === "select") h.selectionChanged();
      else h.impactOccurred(kind);
    } else if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(VIB[kind] || 8);
  } catch (e) {
    /* haptics are optional */
  }
}

// Every button answers the finger at once: sinks on touch, springs back on release.
export function pressable(el, { weight = "medium" } = {}) {
  let down = false;
  const up = () => {
    if (!down) return;
    down = false;
    el.classList.remove("dn");
    gsap.to(el, { scale: 1, y: 0, duration: D.medium3, ease: E.popMax, overwrite: "auto" });
  };
  el.addEventListener("pointerdown", () => {
    down = true;
    el.classList.add("dn");
    sfx.press();
    hap(weight);
    gsap.to(el, { scale: 0.94, y: 3, duration: D.short1, ease: E.out, overwrite: "auto" });
  });
  el.addEventListener("pointerup", () => {
    if (down) sfx.release();
    up();
  });
  el.addEventListener("pointerleave", up);
  el.addEventListener("pointercancel", up);
}

// Layered button: a gold frame, a glass cushion that presses on its own, a sheen and separate lamps along the frame.
// `violet` recolours the glass only. Call when the element is in the page (it measures its width).
// Geometry is in parts of the width, measured on bt_frame.png (700×261): lamps run along the middle of the gold band,
// 22 of them at 5.5% of the width, so every button, big or small, has the same proportions as the main one.
export function layerBtn(el, { bulbs = 22, violet = false } = {}) {
  el.classList.add("lb");
  el.classList.toggle("v", violet);
  if (el.querySelector(":scope > i.fr")) return;
  const bl = document.createElement("div");
  bl.className = "bl";
  const W = el.offsetWidth,
    R = W * 0.154,
    X0 = W * 0.1864,
    L = W - 2 * X0,
    YC = W * 0.1857,
    per = 2 * L + 2 * Math.PI * R;
  el.style.setProperty("--bs", `${(W * 0.055).toFixed(1)}px`);
  for (let n = 0; n < bulbs; n++) {
    let d = ((n + 0.5) / bulbs) * per,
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
    u.style.setProperty("--d", `${(-((n % (bulbs / 2)) / (bulbs / 2)) * 1.7).toFixed(2)}s`);
    u.appendChild(document.createElement("b"));
    bl.appendChild(u);
  }
  const mk = (c) => {
    const i = document.createElement("i");
    i.className = c;
    return i;
  };
  el.prepend(mk("fr"), mk("gl"), mk("sh"), bl);
}
