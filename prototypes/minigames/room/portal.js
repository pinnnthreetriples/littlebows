// THE PASSAGE INTO THE SECRET ROOM. One picture for both ends of the way: at the door the light of the room grows out of
// the doorway until it is everything, hoops of light rush past and stars streak by; in the room the same light, hoops and
// stars are there from the first frame, and the light sinks into the heart of the wheel while the room shows around it.
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";

const CS = 8, // how many times the light is grown from its drawn size
  SW = 4, // and the rays
  N = 12; // stars in flight at once: few, so a phone keeps its pace

/** a = the path to the art folder. Returns the passage: its element, enter() for the door's side, leave() for the room's. */
export function makePortal(a) {
  const el = document.createElement("div"),
    W = innerWidth,
    H = innerHeight,
    diag = Math.hypot(W, H),
    mid = { x: W / 2, y: H * 0.46 };
  let stars = "";
  for (let i = 0; i < N; i++) stars += `<img src="${a}fx_star.png" alt="">`;
  el.className = "ptl";
  // the light and the rays are drawn small and grown by scale: drawn at full size they would be layers larger than a phone can hold
  el.style.setProperty("--s", `${Math.ceil((diag * 3.6) / CS)}px`);
  el.style.setProperty("--w", `${Math.ceil((diag * 2.2) / SW)}px`);
  el.innerHTML = `<i class="core"></i><i class="swirl"></i><div class="hoops"><i></i><i></i><i></i><i></i></div><div class="streaks">${stars}</div>`;
  const core = el.firstChild,
    swirl = el.children[1],
    hoops = el.children[2],
    streaks = el.children[3],
    loops = [];
  // the hoops come one after another out of the far point and rush past; the stars streak outwards and grow
  function run() {
    if (loops.length) return;
    loops.push(gsap.to(swirl, { rotation: 360, duration: D.loop12, ease: E.linear, repeat: -1 }));
    [...hoops.children].forEach((h, i) =>
      loops.push(
        gsap
          .timeline({ repeat: -1, delay: i * 0.3 })
          .fromTo(h, { scale: 0.05 }, { scale: (diag / 200) * 1.25, duration: D.loop1, ease: E.linear }, 0)
          .fromTo(h, { opacity: 0 }, { opacity: 1, duration: D.medium3, ease: E.out }, 0)
          .to(h, { opacity: 0, duration: D.medium2, ease: E.in }, D.loop1 - D.medium2),
      ),
    );
    [...streaks.children].forEach((s, i) => {
      const an = (i / N) * 6.283 + Math.random() * 0.2,
        R = diag * (0.45 + Math.random() * 0.2);
      loops.push(
        gsap
          .timeline({ repeat: -1, delay: Math.random() * 0.8 })
          .fromTo(
            s,
            { x: 0, y: 0, scale: 0.15, rotation: 0 },
            { x: Math.cos(an) * R, y: Math.sin(an) * R, scale: 2.2, rotation: 160, duration: D.xlong3, ease: E.in },
            0,
          )
          .fromTo(s, { opacity: 0 }, { opacity: 1, duration: D.medium1 }, 0)
          .to(s, { opacity: 0, duration: D.medium1 }, D.xlong3 - D.medium1),
      );
    });
  }
  const stop = () => {
    loops.forEach((l) => l.kill());
    el.remove();
  };
  return {
    el,
    /** The door's side: on timeline tl at `at`, the light grows out of the point (x, y) of the screen until it is everything. */
    enter(tl, at, x, y) {
      gsap.set([core, swirl, hoops, streaks], { x, y });
      gsap.set(core, { scale: CS * 0.01 });
      gsap.set(swirl, { scale: SW * 0.05, opacity: 0 });
      return tl
        .add(run, at)
        .to(el, { opacity: 1, duration: D.medium1, ease: E.out }, at)
        .to([core, swirl, hoops, streaks], { x: mid.x, y: mid.y, duration: D.xlong3, ease: E.inOut }, at)
        .to(swirl, { scale: SW, opacity: 1, duration: D.xlong3, ease: E.in }, at)
        .to(core, { scale: CS, duration: D.xlong3, ease: E.in }, at)
        .to({}, { duration: D.long2 }); // a breath inside the passage before the room's page is asked for
    },
    /** The room's side: the light is everything from the first frame. Returns go(x, y): the light sinks into that point of the screen. */
    leave() {
      gsap.set([core, swirl, hoops, streaks], { x: mid.x, y: mid.y });
      gsap.set(core, { scale: CS });
      gsap.set(swirl, { scale: SW });
      gsap.set(el, { opacity: 1 });
      run();
      return (x, y) =>
        gsap
          .timeline({ onComplete: stop })
          .to([core, swirl, hoops, streaks], { x, y, duration: D.xlong4, ease: E.inOut }, 0)
          .to(swirl, { scale: SW * 0.05, opacity: 0, duration: D.xlong3, ease: E.inOut }, 0)
          .to(core, { scale: CS * 0.012, duration: D.xlong4, ease: E.inOut }, 0)
          .to([hoops, streaks], { opacity: 0, duration: D.long3, ease: E.in }, 0.45)
          .to(core, { opacity: 0, duration: D.medium3, ease: E.in }, 0.85);
    },
  };
}
