// The funnel's wheel: the same drawn parts as the main prototype (sectors, rim, lamps, hub, pointer, pedestal), assembled in
// the page so that every part keeps its own motion. Sectors carry only a rig and a number, never a word.
import { color, D, E } from "../ds/tokens.js";
import { gsap, $, $$, TX, rig, sfx, STILL, RM, live } from "./kit.js";
const A = "../art/",
  img = (n, c = "", st = "") => `<img class="${c}" src="${A}${n}.png" alt="" style="${st}">`;
const RB = 420,
  mod = (a, n) => ((a % n) + n) % n;

// sectors: [{ k: rig kind, n: number text or "", col: sector colour, res: result id }]; star: the star wheel (gold star in the hub)
export function makeWheel(host, { sectors, star = false, ped = false }) {
  const el = document.createElement("div");
  el.className = `wh${ped ? " ped" : ""}`;
  const secs = sectors
    .map(
      (s, i) =>
        `<div class="sec" style="rotate:${i * 45}deg;--m:url(${A}sector_${s.col}.png)">${img(`sector_${s.col}`, "w")}${img(`sector_${s.col}`, "w lit")}` +
        `<span class="rgp"></span>${s.n ? `<span class="nm"><span style="--d:${(-i * 0.7).toFixed(1)}s"></span></span>` : ""}<i class="w shade"></i></div>`,
    )
    .join("");
  let bulbs = "",
    studs = "";
  for (let k = 0; k < 30; k++) {
    const a = ((k + 0.5) * Math.PI) / 15,
      b = (k * Math.PI) / 15;
    bulbs += `<u class="bulb" style="left:${(RB * Math.sin(a)).toFixed(1)}px;top:${(-RB * Math.cos(a)).toFixed(1)}px;--d:${(-(k % 10) * 0.15).toFixed(2)}s;--w:${k % 2 ? "-.22s" : "0s"}"><b></b></u>`;
    studs += img("hb_ruby", "stud", `left:${(RB * Math.sin(b)).toFixed(1)}px;top:${(-RB * Math.cos(b)).toFixed(1)}px;rotate:${k * 12}deg`);
    if (k % 5 === 0)
      studs += `<i class="studg" style="left:${(RB * Math.sin(b)).toFixed(1)}px;top:${(-RB * Math.cos(b)).toFixed(1)}px;--d:${(-k * 0.31).toFixed(2)}s"></i>`;
  }
  // the lamps along the pedestal's rim follow its curve
  const lamps = [0, 1, 2, 3, 4, 5, 6]
    .map((j) => {
      const left = ((80 + j * 89.7 - 350) * 0.8).toFixed(1),
        top = (618 - (263 - (221 - 0.9 * (j - 3) * (j - 3))) * 0.8).toFixed(1);
      return `<u class="pl" style="left:${left}px;top:${top}px;--d:${(-j * 0.3).toFixed(1)}s"></u>`;
    })
    .join("");
  const pedHTML = ped
    ? `<div class="c ped">${img("st_base", "base")}${lamps}${img("st_coin", "pc")}${img("st_coin", "pc b")}${img("st_heap", "h1")}${img("st_heap2", "h2")}` +
      '<i class="gt" style="left:-380px;top:520px"></i><i class="gt" style="left:330px;top:500px;animation-delay:-1.4s"></i></div>'
    : "";
  const hub =
    `${img("hb_sun", "sun")}<span class="rot2" style="width:0;height:0">${img("hb_ring", "ring")}</span>${star ? img("rb_star", "hstar") : img("hb_ruby", "ruby")}` +
    `<span class="rot2" style="width:0;height:0;rotate:45deg">${img("hb_prong", "prong")}</span><i class="gt"></i>`;
  el.innerHTML = `<div class="zm">${pedHTML}<div class="c"><div class="rot"><i class="disc"></i>${secs}</div><i class="beams"></i><i class="streak"></i><i class="rsh"></i>
<div class="rim">${[0, 1, 2, 3, 4, 5].map((m) => img("rim", "", `transform:rotate(${m * 60}deg)${m % 2 ? " scaleX(-1)" : ""}`)).join("")}</div>${bulbs}${studs}
<div class="hub">${hub}</div></div>
<div class="ptr">${img("pp_crown", "pcr")}<span class="psw">${img("pp_frame", "pfr")}${img("pp_ruby", "prb")}</span>${img("pp_mount", "pmt")}<i class="gt"></i></div></div>`;
  host.appendChild(el);
  $$(".sec", el).forEach((s, i) => {
    $(".rgp", s).appendChild(rig(sectors[i].k, 176));
    if (sectors[i].n) {
      const r = TX.row(sectors[i].n, "gold", {
        tone: { size: sectors[i].n.length > 2 ? 40 : 48, sw: 7, depth: 5, stroke: color("orange-7"), under: color("violet-16") },
      });
      $(".nm > span", s).appendChild(r.el);
    }
  });
  const rot = $(".rot", el),
    rot2 = $$(".rot2", el),
    psw = $(".psw", el),
    zm = $(".zm", el),
    streak = $(".streak", el),
    lits = $$(".lit", el),
    shades = $$(".shade", el);
  const fit = () => {
    const k = Math.min(host.clientWidth / 916, host.clientHeight / (ped ? 1190 : 1010));
    el.style.transform = `scale(${k})`;
  };
  fit();
  new ResizeObserver(fit).observe(host);
  const T = { v: 0, busy: false, last: 0 };
  const apply = () => {
    gsap.set(rot, { rotation: T.v });
    gsap.set(rot2, { rotation: T.v });
  };
  // idle: the wheel drifts slowly, so nothing on it ever stands still
  if (live)
    gsap.ticker.add((t, d) => {
      if (!T.busy) {
        T.v += d * 0.004;
        apply();
      }
    });
  const kick = (speed) => {
    gsap.killTweensOf(psw);
    gsap.fromTo(psw, { rotation: -(8 + 22 * speed) }, { rotation: 0, duration: D.long3 - 0.2 * speed, ease: E.springStrong });
  };

  // spin to sector i: fast start, then a long slow crawl through the last sectors with the camera coming in on the pointer
  function spin(i, { vig, onDone } = {}) {
    if (T.busy) return;
    T.busy = true;
    el.classList.remove("won");
    shades.forEach((s) => (s.style.opacity = 0));
    gsap.killTweensOf(lits);
    gsap.set(lits, { opacity: 0 });
    const off = (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8),
      from = T.v,
      base = from - mod(from, 360),
      to = base + 360 * 7 - i * 45 + off,
      span = to - from;
    let prevSlot = Math.floor((from + 22.5) / 45),
      prevV = from,
      prevT = 0;
    sfx.launch();
    gsap
      .timeline()
      .to(T, { v: from - 16, duration: D.medium3, ease: E.out, onUpdate: apply })
      .to(T, {
        v: to,
        duration: STILL || RM ? 0.01 : 9.5,
        ease: E.outStrong,
        onUpdate() {
          apply();
          const now = this.time(),
            sp = Math.min(1, Math.abs(T.v - prevV) / Math.max(0.001, now - prevT) / 900);
          prevV = T.v;
          prevT = now;
          const left = to - T.v,
            slot = Math.floor((T.v + 22.5) / 45),
            tense = Math.max(0, Math.min(1, 1 - left / 150));
          streak.style.opacity = Math.max(0, sp - 0.25) * 0.9;
          if (slot !== prevSlot) {
            prevSlot = slot;
            kick(sp);
            sfx.tick(sp);
            if (left < 150) sfx.drum(tense);
          }
          gsap.set(zm, { scale: 1 + 0.17 * tense });
          if (vig) vig.style.opacity = tense * 0.8;
          // the sector under the pointer is lit as the wheel crawls
          if (left < 240) {
            const cur = mod(-Math.round(T.v / 45), 8);
            lits.forEach((l, k) => (l.style.opacity = k === cur ? 0.3 * tense : 0));
          }
        },
      })
      .add(() => {
        sfx.stop();
        land(i);
        gsap.fromTo(zm, { scale: 1.24 }, { scale: 1.1, duration: D.xlong1, ease: E.springStrong });
      }, ">")
      .add(
        () => {
          gsap.to(zm, { scale: 1, duration: D.long3, ease: E.inOut });
          if (vig) gsap.to(vig, { opacity: 0, duration: D.long3 });
          T.busy = false;
          onDone && onDone(sectors[i]);
        },
        STILL || RM ? ">" : ">1.25",
      );
    return span;
  }
  // the landed look: winner glows and breathes, the others go dark, all lamps flash
  function land(i) {
    el.classList.add("won");
    shades.forEach((s, k) => (s.style.opacity = k === i ? 0 : 0.58));
    gsap.fromTo(lits[i], { opacity: 0.95 }, { opacity: 0.34, duration: D.xlong2, ease: E.wave, repeat: -1, yoyo: true });
    const rg = $$(".sec", el)[i].querySelector(".rgw");
    gsap.fromTo(rg, { scale: 1.35 }, { scale: 1.12, duration: D.xlong3, ease: E.springStrong });
  }
  function show(i) {
    T.busy = true;
    T.v = -i * 45 + 9;
    apply();
    land(i);
  }
  function reset() {
    el.classList.remove("won");
    shades.forEach((s) => (s.style.opacity = 0));
    gsap.killTweensOf(lits);
    gsap.set(lits, { opacity: 0 });
    gsap.set($$(".rgw", el), { scale: 1 });
    T.busy = false;
  }
  return { el, spin, show, reset, T };
}
