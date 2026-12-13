// Display text as sprites: every letter is baked once into its own small bitmap (extruded base, outline, gradient
// face, top light, soft shadow) from the real font, so any translated string works, and is then moved only with
// transform/opacity. No per-frame text drawing, no SVG filters.
import { color, D, E } from "./tokens.js";
const gsap = window.gsap;

// Letters are drawn once and then only moved, so their canvases are SOFTWARE canvases (willReadFrequently): the browser keeps them
// on the CPU and paints them into the layer they lie in like images, instead of giving each of the hundreds of letters a GPU layer.
const SOFT = { willReadFrequently: true };

const STYLES = {
  gold: {
    size: 46,
    fill: [color("gold-1"), color("gold-5"), color("gold-9"), color("orange-5")],
    stroke: color("orange-7"),
    sw: 5,
    depth: 5,
    under: color("violet-14"),
    track: 0,
  },
  btnGreen: {
    size: 22,
    fill: [color("yellow-3"), color("gold-5"), color("gold-9")],
    stroke: color("gold-11"),
    sw: 3.5,
    depth: 3,
    under: color("green-10"),
    track: 0.5,
  },
  btnViolet: {
    size: 20,
    fill: [color("white"), color("violet-1"), color("violet-2")],
    stroke: color("violet-14"),
    sw: 3.5,
    depth: 3,
    under: color("ink-5"),
    track: 0.5,
  },
  hint: {
    size: 21,
    fill: [color("white"), color("gold-3"), color("gold-6")],
    stroke: color("orange-8"),
    sw: 4,
    depth: 3,
    under: color("violet-16"),
    track: 0.5,
  },
  name: {
    size: 21,
    fill: [color("white"), color("violet-1"), color("violet-2")],
    stroke: color("violet-14"),
    sw: 4,
    depth: 2,
    under: color("ink-5"),
    track: 0.3,
  },
  price: {
    size: 23,
    fill: [color("gold-1"), color("gold-5"), color("gold-9"), color("orange-5")],
    stroke: color("orange-7"),
    sw: 3.5,
    depth: 3,
    under: color("violet-14"),
    track: 0,
  },
  title: {
    size: 26,
    fill: [color("white"), color("gold-1"), color("gold-3")],
    stroke: color("red-11"),
    sw: 5,
    depth: 3,
    under: color("ink-4"),
    track: 1.2,
  },
};

export function makeText(DPR) {
  const probe = document.createElement("canvas").getContext("2d");
  const font = (size) => `900 ${size}px Unbounded`;

  function bake(ch, st) {
    probe.font = font(st.size);
    const w = probe.measureText(ch).width,
      pad = Math.ceil(st.sw + st.depth + 7),
      h = Math.ceil(st.size * 1.32 + pad * 2),
      by = pad + st.size * 1.02;
    const c = document.createElement("canvas");
    c.width = Math.ceil((w + pad * 2) * DPR);
    c.height = Math.ceil(h * DPR);
    c.style.width = `${w + pad * 2}px`;
    c.style.height = `${h}px`;
    const x = c.getContext("2d", SOFT);
    x.scale(DPR, DPR);
    x.font = font(st.size);
    x.lineJoin = "round";
    x.textBaseline = "alphabetic";
    x.lineWidth = st.sw;
    x.strokeStyle = x.fillStyle = st.under;
    x.shadowColor = color("ink-6", 0.6);
    x.shadowBlur = 5 * DPR;
    x.shadowOffsetY = 3 * DPR;
    x.strokeText(ch, pad, by + st.depth);
    x.shadowColor = "transparent";
    for (let d = st.depth; d >= 1; d--) {
      x.strokeText(ch, pad, by + d);
      x.fillText(ch, pad, by + d);
    }
    x.strokeStyle = st.stroke;
    x.strokeText(ch, pad, by);
    const g = x.createLinearGradient(0, by - st.size * 0.78, 0, by + st.size * 0.04);
    st.fill.forEach((col, i) => g.addColorStop(i / (st.fill.length - 1), col));
    x.fillStyle = g;
    x.fillText(ch, pad, by);
    x.globalCompositeOperation = "source-atop";
    const hl = x.createLinearGradient(0, by - st.size * 0.8, 0, by - st.size * 0.36);
    hl.addColorStop(0, color("white", 0.6));
    hl.addColorStop(1, color("white", 0));
    x.fillStyle = hl;
    x.fillRect(0, 0, w + pad * 2, by - st.size * 0.36);
    const hot = document.createElement("canvas");
    hot.width = c.width;
    hot.height = c.height;
    hot.className = "hot";
    hot.style.width = c.style.width;
    hot.style.height = c.style.height;
    const y = hot.getContext("2d", SOFT);
    y.scale(DPR, DPR);
    y.font = font(st.size);
    y.lineJoin = "round";
    y.textBaseline = "alphabetic";
    y.shadowColor = color("gold-3", 0.95);
    y.shadowBlur = 9 * DPR;
    y.lineWidth = st.sw * 0.6;
    y.strokeStyle = color("gold-3");
    y.strokeText(ch, pad, by);
    y.shadowBlur = 0;
    y.fillStyle = color("white");
    y.fillText(ch, pad, by);
    return { c, hot, w, pad, h, mid: by - st.size * 0.36 };
  }

  // style: a key of STYLES or an object; opts.fit: shrink to this width; opts.tone: stroke/under overrides;
  // opts.arc: the ribbon's FACE (ds/ribbon.js) lays the word on the band's centre line; screens call ribbonTitle(), never this
  function row(text, style, opts = {}) {
    let st = { ...(typeof style === "string" ? STYLES[style] : style), ...(opts.tone || {}) };
    const RIBBON = opts.arc,
      limit = RIBBON ? RIBBON.max : opts.fit;
    const advances = () => {
      probe.font = font(st.size);
      return [...text].map((_, i) => probe.measureText(text.slice(0, i)).width + i * st.track);
    };
    let adv = advances(),
      total = probe.measureText(text).width + (text.length - 1) * st.track;
    if (limit && total > limit) {
      st = { ...st, size: Math.floor(((st.size * limit) / total) * 10) / 10 };
      adv = advances();
      total = probe.measureText(text).width + (text.length - 1) * st.track;
    }
    const el = document.createElement("span");
    el.className = "gl";
    el.setAttribute("aria-label", text);
    el.setAttribute("role", "img");
    const letters = [],
      hots = [];
    let H = 0;
    [...text].forEach((ch, i) => {
      if (ch === " ") return;
      const g = bake(ch, st),
        slot = document.createElement("i");
      H = g.h;
      if (RIBBON) {
        // walk the curve by arc length from the centre, so spacing stays even on the slope
        const s = adv[i] + g.w / 2 - total / 2,
          f1 = (xx) => 2 * RIBBON.a * xx + RIBBON.b;
        let xx = RIBBON.cx,
          left = Math.abs(s);
        const dir = Math.sign(s) || 1;
        while (left > 0) {
          const dx = Math.min(1, left) / Math.hypot(1, f1(xx));
          xx += dir * dx;
          left -= Math.min(1, left);
        }
        const yy = RIBBON.a * xx * xx + RIBBON.b * xx + RIBBON.c;
        slot.style.cssText = `left:${xx - g.w / 2 - g.pad}px;top:${yy - g.mid}px;transform:rotate(${Math.atan(f1(xx))}rad);transform-origin:${g.w / 2 + g.pad}px ${g.mid}px`;
      } else slot.style.cssText = `left:${adv[i] - g.pad}px;top:0`;
      const box = document.createElement("em");
      box.style.transformOrigin = `50% ${((g.mid / g.h) * 100).toFixed(0)}%`;
      box.append(g.c, g.hot);
      slot.appendChild(box);
      el.appendChild(slot);
      letters.push(box);
      hots.push(g.hot);
    });
    if (!RIBBON) {
      el.style.width = `${total}px`;
      el.style.height = `${H}px`;
    }
    return { el, letters, hots, width: total };
  }

  // STAMP: each letter flies in big, hits its place, squashes from the impact and flashes white-hot.
  function stamp(r, { each = 0.055, from = 2.8 } = {}) {
    const tl = gsap.timeline();
    r.letters.forEach((l, i) => {
      const at = i * each,
        hot = r.hots[i];
      tl.fromTo(l, { scale: from, opacity: 0, y: -10 }, { scale: 1, opacity: 1, y: 0, duration: D.medium1, ease: E.inStrong }, at)
        .to(l, { scaleX: 1.22, scaleY: 0.8, duration: D.short1, ease: E.out }, at + 0.2)
        .to(l, { scaleX: 1, scaleY: 1, duration: D.long3, ease: E.spring }, at + 0.255)
        .fromTo(hot, { opacity: 1 }, { opacity: 0, duration: D.long1, ease: E.out }, at + 0.19);
    });
    return tl;
  }
  // SLAM: the whole word lands at once (for the prize number), then every letter settles with its own spring.
  function slam(r) {
    const tl = gsap.timeline();
    tl.fromTo(r.el, { scale: 1.7 }, { scale: 1, duration: D.short4, ease: E.inStrong }, 0)
      .fromTo(r.hots, { opacity: 1 }, { opacity: 0, duration: D.long4, ease: E.out, stagger: { each: 0.03, from: "center" } }, 0.15)
      .fromTo(
        r.letters,
        { scaleX: 1.2, scaleY: 0.78 },
        { scaleX: 1, scaleY: 1, duration: D.xlong2, ease: E.springStrong, stagger: { each: 0.028, from: "center" } },
        0.16,
      )
      .fromTo(r.letters, { y: 7 }, { y: 0, duration: D.long3, ease: E.popMax, stagger: { each: 0.028, from: "center" } }, 0.16);
    return tl;
  }
  // GLINT: a band of light runs across the word, lifting each letter a touch as it passes. Runs once.
  function glint(r, { each = 0.05, lift = 2.5 } = {}) {
    const tl = gsap.timeline();
    r.hots.forEach((hot, i) => {
      tl.fromTo(hot, { opacity: 0 }, { opacity: 0.85, duration: D.short3, ease: E.out }, i * each)
        .to(hot, { opacity: 0, duration: D.medium3, ease: E.in }, i * each + 0.11)
        .to(r.letters[i], { y: -lift, scale: 1.07, duration: D.short3, ease: E.out }, i * each)
        .to(r.letters[i], { y: 0, scale: 1, duration: D.medium4, ease: E.popStrong }, i * each + 0.11);
    });
    return tl;
  }
  // idle: the glint returns every few seconds
  const shine = (r, { delay = 0, rest = 3, each = 0.05, lift = 2.5 } = {}) =>
    gsap.timeline({ repeat: -1, repeatDelay: rest, delay }).add(glint(r, { each, lift }));
  // energetic loop for the tap meter: letters surge in a travelling wave with a hot crest
  const surge = (r) =>
    gsap
      .timeline({ repeat: -1, repeatDelay: 0.05 })
      .to(r.letters, { y: -6, scale: 1.12, duration: D.short4, ease: E.out, stagger: 0.035, force3D: false }, 0)
      .to(r.letters, { y: 0, scale: 1, duration: D.medium2, ease: E.wave, stagger: 0.035 }, 0.14)
      .fromTo(r.hots, { opacity: 0 }, { opacity: 0.6, duration: D.short4, stagger: 0.035 }, 0)
      .to(r.hots, { opacity: 0, duration: D.medium2, stagger: 0.035 }, 0.14);
  // LIVE: the word never stands still: a slow wave travels through the letters, each one rising and leaning a little.
  // Uses yPercent/rotation only, so it runs together with glint (y/scale). force3D off: a loop that never ends would keep every letter
  // on a GPU layer of its own (GSAP promotes a tween only while it runs), and the letters are small bitmaps that repaint cheaply.
  function live(r, { amp = 7, rot = 2.2, dur = 0.9, phase = 0.13, delay = 0 } = {}) {
    const tl = gsap.timeline({ delay });
    r.letters.forEach((l, i) => {
      tl.fromTo(
        l,
        { yPercent: amp * 0.5, rotation: -rot * 0.5 },
        { yPercent: -amp * 0.5, rotation: rot * 0.5, duration: dur, ease: E.wave, yoyo: true, repeat: -1, force3D: false },
        i * phase,
      );
    });
    return tl;
  }
  return { row, stamp, slam, glint, shine, surge, live };
}
