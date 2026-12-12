// ?st=drop: the closed chest falls in, lands and keeps shaking; "Открыть" throws the lid back, lets the videos out and
// uncovers the stage screen under it.
import { D, E } from "../../ds/tokens.js";
import { LIVE, STILL } from "../../ds/env.js";
import { intro } from "../../ds/motion.js";
import { burst } from "../../ds/dom-burst.js";
import { gsap, $, put, ribbon, rig, lamp, sfx } from "../kit.js";
import { A, N } from "./page.js";

export function drop(hero) {
  const d = document.createElement("div");
  d.className = "drop";
  d.innerHTML = `<div class="dark"></div><div class="ry"></div><div class="fx"></div><div class="col"><div class="stage"><i class="shd"></i><span class="cw"></span></div>\
<div class="cnt2"></div><p class="sub">Весь выигрыш — в одном сундуке.<br>Открой и выбери, что забрать</p><button class="cta"></button></div>`;
  $(".col", d).prepend(ribbon("СУНДУК!", "", 0.9));
  document.body.appendChild(d);
  const cw = $(".cw", d),
    size = Math.min(250, innerHeight * 0.36);
  cw.appendChild(rig("chest", size));
  put($(".cnt2", d), `ВНУТРИ ${N} ВИДЕО`, "gold", 26, { fit: 320 });
  const btn = $(".cta", d);
  lamp(btn, "ОТКРЫТЬ", { idle: true });
  const fx = $(".fx", d);
  // pieces thrown up out of the middle of the chest
  const pieces = (n, what, power = 1) => {
    if (!LIVE) return;
    const b = cw.getBoundingClientRect();
    burst(fx, { image: `${A}${what}.png`, count: n, power, origin: { x: b.left + b.width / 2, y: b.top + b.height / 2 } });
  };
  intro(
    gsap
      .timeline()
      .popIn($(".ry", d), { from: 0.2, duration: D.xlong2, ease: E.pop }, 0)
      .fromTo(cw, { y: -innerHeight, rotation: -18 }, { y: 0, rotation: 0, duration: D.long4, ease: E.in }, 0.1)
      .add(() => {
        sfx.slam();
        pieces(14, "fx_coin");
        cw.classList.add("shake");
      }, 0.65)
      .squash(cw, { transformOrigin: "50% 100%" }, 0.65)
      .popIn($(".shd", d), { from: 0.2, duration: D.long3, ease: E.in }, 0.15)
      .fromTo(d, { x: -6 }, { x: 0, duration: D.long1, ease: E.springMax }, 0.65)
      .fromTo($(".rib", d), { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: D.long3, ease: E.pop }, 0.8)
      .riseIn([$(".cnt2", d), $(".drop .sub"), btn], { y: 24, duration: D.long1, stagger: 0.1 }, 1),
  );
  if (STILL) cw.classList.add("shake");
  btn.addEventListener("click", () => {
    btn.classList.add("off");
    cw.classList.remove("shake");
    sfx.charge();
    gsap
      .timeline()
      .to(cw, { rotation: 4, duration: D.short1, repeat: 9, yoyo: true, ease: E.wave })
      .to(cw, { scale: 1.12, duration: D.long3, ease: E.in }, 0)
      .add(() => {
        $(".rg", cw).classList.add("open");
        sfx.win(3);
        pieces(26, "fx_star", 1.3);
        pieces(12, "ic_video", 1.1);
      })
      .fromTo("#flash", { opacity: 0.9 }, { opacity: 0, duration: D.xlong1 })
      .bump(cw, {}, "<")
      .to(d, { opacity: 0, duration: D.long2, delay: 0.9, onComplete: () => d.remove() })
      .from(hero, { y: -160, scale: 0.3, opacity: 0, duration: D.long4, ease: E.pop }, "<.1");
  });
}
