// THE FIRST KEY. The player has sold a video for the first time and knows nothing of the room yet. Beat by beat:
// the night comes down, the screen trembles, a ring of signs lights up over the pile of sold cards and light spirals into it
// -> the key bursts out of it whole, spinning, with its trail, and fills the screen (flash, rings, two fans of beams, three
// waves of stars), sparks circle it, mist rises, stars fall across the sky -> «Секретная комната» slams in -> the key grows
// small and steps aside, the name rides up, the door rises out of the dark and lands -> light is sucked into the keyhole,
// the key swings back, flies in and turns -> the leaves swing into the room, stars pour out of the doorway, the frame
// rushes past and the player flies down a passage of light (room/portal.js) that the room itself begins with. A tap
// plays the rest fast. The whole scene is laid out for a screen 390 wide and zoomed to the phone.
import { D, E } from "../ds/tokens.js";
import { gsap, LIVE } from "../ds/env.js";
import "../ds/motion.js";
import { burst } from "../ds/dom-burst.js";
import { sfx } from "../ds/fx.js";
import { pic } from "../ds/webp.js";
import { makeDoor, keyHTML, swing } from "./door.js";
import { makePortal } from "./portal.js";

const kept = [];
/** Fetch and decode the scene's pictures ahead (a = the path to the art folder), so the key and the door appear whole. */
export function preload(a) {
  for (const n of ["nt_key_xl", "nt_key_gem_xl", "dr_frame", "dr_leaf", "dr_hole", "nt_cloud"].map((n) => pic(a, n)).concat(`${a}nt_sky.jpg`)) {
    const i = new Image();
    i.src = n;
    i.decode().catch(() => {});
    kept.push(i);
  }
}

/**
 * reveal({ a, from, put, onDone })
 *   a      — the path to the art folder
 *   from   — { x, y } on the screen: where the key is born
 *   put    — the page's sprite-text writer: put(el, text, style, size, opts)
 *   onDone — called when the player is through the door
 */
export function reveal({ a, from, put, onDone }) {
  const k = Math.min(1.25, innerWidth / 390, innerHeight / 700),
    H = innerHeight / k,
    left = (innerWidth / k - 390) / 2,
    KW = Math.min(H * 0.6, 500), // the key's length while it fills the screen
    KH = KW * 0.523,
    SMALL = 124 / KW,
    KD = 1.08, // the door's size in the scene
    f = { x: from.x / k - left, y: from.y / k },
    mid = { x: 195, y: H * 0.43 },
    dy = Math.max(70, H * 0.5 - 195),
    hole = { x: 195, y: dy + 232 - 34 * KD },
    rest = { x: 292, y: dy + 300 },
    // the key is moved by its head (the star at 30% of its length), so the head can be laid on the keyhole and turned there
    at = (p) => ({ x: p.x - 0.3 * KW, y: p.y - 0.5 * KH }),
    tilt = (78 * Math.PI) / 180,
    hero = { x: mid.x - 0.2 * KW * Math.cos(tilt), y: mid.y - 0.2 * KW * Math.sin(tilt) };
  const rv = document.createElement("div"),
    ghosts = [0, 1, 2].map(() => `<img class="gh" src="${pic(a, "nt_key_xl")}" alt="">`).join(""),
    sparks = Array.from({ length: 9 }, (_, i) => `<i class="gt" style="--a:${i * 40}deg;animation-delay:${(-i * 0.37).toFixed(2)}s"></i>`).join("");
  rv.className = "rv";
  rv.innerHTML =
    `<i class="sky"></i><div class="st"><img class="mist m1" src="${pic(a, "nt_cloud")}" alt=""><img class="mist m2" src="${pic(a, "nt_cloud")}" alt="">` +
    '<i class="sh"></i><i class="sh s2"></i><i class="beams"></i><i class="beams b2"></i><i class="rune"></i><i class="halo"></i>' +
    `<i class="ring"></i><i class="ring r2"></i>${ghosts}<span class="dkey">${keyHTML(a, "_xl")}</span>` +
    `<div class="orbit"><div class="turn">${sparks}</div></div><div class="cap1"></div><div class="fx"></div></div><i class="rvl"></i>`;
  const q = (s) => rv.querySelector(s),
    all = (s) => [...rv.querySelectorAll(s)],
    st = q(".st"),
    key = q(".dkey"),
    door = makeDoor(a),
    gh = all(".gh"),
    [sky, beams, beams2, rune, halo, ring, ring2, orbit, cap, fx, wh] = [
      ".sky",
      ".beams",
      ".b2",
      ".rune",
      ".halo",
      ".ring",
      ".r2",
      ".orbit",
      ".cap1",
      ".fx",
      ".rvl",
    ].map(q);
  st.style.zoom = k.toFixed(3);
  st.style.left = `${left}px`;
  st.style.height = `${H}px`;
  st.insertBefore(door, gh[0]);
  for (const e of [key, ...gh]) {
    e.style.width = `${KW}px`;
    e.style.height = `${KH}px`;
  }
  orbit.style.setProperty("--r", `${(KW * 0.5).toFixed(0)}px`);
  put(cap, "СЕКРЕТНАЯ  КОМНАТА", "gold", 27, { fit: 356 });
  document.body.appendChild(rv);
  const capY = Math.min(H - 96, mid.y + KW * 0.5 + 18);
  gsap.set([beams, beams2, halo, ring, ring2, orbit], { x: mid.x, y: mid.y });
  gsap.set(all(".mist"), { y: H - 150 });
  gsap.set(cap, { y: capY });
  gsap.set(door, { x: 45, y: dy, scale: KD });
  gsap.set([key, ...gh], { ...at(hero), rotation: 78, transformOrigin: "30% 50%" });
  gsap.set([...gh, rune, ...all(".sh")], { opacity: 0 });
  // reduced motion: the same news without the travel — the key and the name of the room, then the room
  if (!LIVE) {
    gsap.set([sky, halo], { opacity: 1 });
    gsap.set([door, beams, beams2, orbit], { opacity: 0 });
    gsap.delayedCall(1.8, onDone);
    return;
  }
  const stars = (n, p, power, image = "fx_star") =>
    burst(fx, {
      image: pic(a, image),
      count: n,
      power,
      origin: p,
      spread: 6.283,
      size: [14, 20],
      speed: [120, 240],
      time: [0.9, 0.6],
      fall: 120,
    });
  const glint = () => {
    const g = document.createElement("img");
    g.src = pic(a, "fx_glint");
    g.style.width = `${14 + Math.random() * 16}px`;
    fx.appendChild(g);
    return g;
  };
  // light spirals in from all around and sinks into a point
  const gather = (n, p, span = 0.3) => {
    for (let i = 0; i < n; i++) {
      const g = glint(),
        an = Math.random() * 6.283,
        R = 150 + Math.random() * 170;
      gsap
        .timeline({ delay: Math.random() * span, onComplete: () => g.remove() })
        .fromTo(g, { x: p.x + Math.cos(an) * R, opacity: 0 }, { x: p.x - 10, opacity: 1, duration: D.long2, ease: E.in }, 0)
        .fromTo(g, { y: p.y + Math.sin(an) * R, scale: 1.3 }, { y: p.y - 10, scale: 0.2, rotation: 260, duration: D.long2, ease: E.inStrong }, 0);
    }
  };
  // stars pour out of a point towards the player: they grow as they fly past
  const pour = (n, p) => {
    for (let i = 0; i < n; i++) {
      const g = glint(),
        an = Math.random() * 6.283,
        R = 320 + Math.random() * 380;
      gsap.fromTo(
        g,
        { x: p.x - 10, y: p.y - 10, scale: 0.2, opacity: 1 },
        {
          x: p.x + Math.cos(an) * R,
          y: p.y + Math.sin(an) * R,
          scale: 3,
          opacity: 0,
          rotation: 180,
          duration: D.xlong2,
          delay: Math.random() * 0.55,
          ease: E.in,
          onComplete: () => g.remove(),
        },
      );
    }
  };
  const tl = gsap.timeline({ onComplete: onDone });
  // the whole picture is hit: it jumps aside and rings back
  const shake = (t, p = 9) => tl.fromTo(st, { x: -p, y: p * 0.7 }, { x: 0, y: 0, duration: D.long3, ease: E.springMax, immediateRender: false }, t);
  // a star falls across the sky
  const fall = (s, t) => {
    const x = 120 + Math.random() * 250,
      y = 30 + Math.random() * 120;
    tl.set(s, { x, y, rotation: 148, scaleX: 0.2, opacity: 0 }, t)
      .to(s, { opacity: 1, scaleX: 1, duration: D.short4, ease: E.out }, t)
      .to(s, { x: x - 190, y: y + 118, duration: D.xlong1, ease: E.in }, t)
      .to(s, { opacity: 0, scaleX: 0.3, duration: D.medium1, ease: E.in }, t + 0.42);
  };
  const birth = { ...at(hero), scale: 1, rotation: 78, duration: D.xlong2, ease: E.pop };
  gsap.set([key, ...gh], { ...at(f), scale: 0.04, rotation: -462, opacity: 0 });
  gsap.set(door, { y: dy + 150, scale: KD * 0.5, opacity: 0 });
  gsap.set([cap, beams, beams2, halo, orbit, ...all(".mist")], { opacity: 0 });
  gsap.set(rune, { x: f.x, y: f.y, scale: 0.1 });
  gsap.to(beams, { rotation: 90, duration: D.loop12, ease: E.linear, repeat: -1 });
  gsap.to(beams2, { rotation: -90, duration: D.loop12, ease: E.linear, repeat: -1 });
  gsap.to(rune, { rotation: 360, duration: D.loop12, ease: E.linear, repeat: -1 });
  gsap.to(q(".turn"), { rotation: 360, duration: D.loop10, ease: E.linear, repeat: -1 });
  gsap.to(q(".m1"), { x: 40, duration: D.loop12, ease: E.wave, yoyo: true, repeat: -1 });
  gsap.to(q(".m2"), { x: -50, duration: D.loop11, ease: E.wave, yoyo: true, repeat: -1 });
  rv.addEventListener("pointerdown", () => tl.timeScale(3));
  // 1. wind-up: the night comes down, the screen trembles, a ring of signs lights up over the pile and light spirals into it
  tl.to(sky, { opacity: 1, duration: D.long3, ease: E.out }, 0)
    .add(() => {
      sfx.charge();
      gather(22, f);
    }, 0)
    .to(rune, { scale: 0.55, opacity: 1, duration: D.long3, ease: E.pop }, 0.05)
    .to(st, { x: 3, duration: D.short1, ease: E.wave, yoyo: true, repeat: 9 }, 0.12)
    .to(all(".mist"), { opacity: 0.9, y: H - 190, duration: D.xlong4, ease: E.out, stagger: 0.2 }, 0.2)
    // 2. hit: the key bursts out whole, spinning, its trail behind it, and fills the screen
    .set(key, { opacity: 1 }, 0.62)
    .to(key, birth, 0.62);
  gh.forEach((g, i) =>
    tl
      .set(g, { opacity: 0.4 - i * 0.1 }, 0.66 + i * 0.045)
      .to(g, birth, 0.66 + i * 0.045)
      .to(g, { opacity: 0, duration: D.medium4, ease: E.out }, 1.1 + i * 0.045),
  );
  tl.add(() => {
    sfx.win(3);
    stars(28, mid, 1.4);
  }, 0.78)
    .add(() => stars(16, mid, 0.9, "fx_glint"), 0.92)
    .add(() => stars(18, mid, 1.9), 1.08)
    .flashOut(wh, { from: 0.9, duration: D.xlong2 }, 0.78)
    .ringOut(ring, { from: 0.3, to: 4.6, opacity: 1, duration: D.xlong3 }, 0.78)
    .ringOut(ring2, { from: 0.2, to: 3.4, opacity: 1, duration: D.xlong3 }, 0.92)
    .fromTo(halo, { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: D.xlong1, ease: E.pop }, 0.74)
    .fromTo(beams, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 0.9, duration: D.xlong2, ease: E.out }, 0.74)
    .fromTo(beams2, { scale: 0.3, opacity: 0 }, { scale: 1.25, opacity: 0.7, duration: D.xlong3, ease: E.out }, 0.8)
    .to(rune, { x: mid.x, y: mid.y, scale: KW / 300, duration: D.xlong2, ease: E.pop }, 0.74)
    .fromTo(
      orbit,
      { scaleX: 0.3, scaleY: 0.12, rotation: -18, opacity: 0 },
      { scaleX: 1, scaleY: 0.42, opacity: 1, duration: D.xlong2, ease: E.pop },
      1,
    );
  shake(0.78, 12);
  fall(q(".sh"), 1.1);
  fall(q(".s2"), 1.7);
  fall(q(".sh"), 2.3);
  // 3. settle: the key sways in its ring of sparks, the name of the room slams in
  tl.to(key, { rotation: 86, duration: D.xlong3, ease: E.wave, yoyo: true, repeat: 1 }, 1.32)
    .slamIn(cap, { from: 3.2, duration: D.medium3 }, 1.25)
    .add(() => {
      sfx.slam();
      stars(14, { x: 195, y: capY + 28 }, 0.8, "fx_glint");
    }, 1.55)
    .bump(cap, { from: 1.2, duration: D.long1, immediateRender: false }, 1.55);
  shake(1.55, 6);
  // 4. the key grows small and steps aside, the name rides up over the doorway; the door rises out of the dark and lands
  tl.addLabel("door", 3.05)
    .to(cap, { y: dy - 62, scale: 0.86, duration: D.xlong2, ease: E.inOut }, "door")
    .to([beams, beams2], { opacity: 0, scale: 0.6, duration: D.long1, ease: E.in }, "door")
    .to(orbit, { opacity: 0, scaleX: 0.4, scaleY: 0.16, duration: D.long1, ease: E.in }, "door")
    .to([halo, rune], { y: hole.y, duration: D.xlong2, ease: E.inOut }, "door")
    .to(halo, { opacity: 0.6, duration: D.xlong2 }, "door")
    .to(rune, { scale: 1.25, duration: D.xlong2, ease: E.inOut }, "door")
    .to(key, { ...at(rest), scale: SMALL, rotation: -20, duration: D.xlong2, ease: E.inOut, overwrite: "auto" }, "door")
    .to(door, { y: dy, scale: KD, opacity: 1, duration: D.xlong1, ease: E.pop }, "door+=0.12")
    .add(() => {
      sfx.slam();
      stars(18, { x: 195, y: dy + 360 }, 0.8, "fx_glint");
      stars(10, { x: 195, y: dy + 360 }, 0.7);
    }, "door+=0.5")
    .ringOut(ring, { from: 0.4, to: 3.4, opacity: 0.9, duration: D.xlong1, immediateRender: false }, "door+=0.5");
  shake("door+=0.5", 10);
  fall(q(".s2"), 3.9);
  // 5. light is sucked into the keyhole; the key swings back, flies in and turns
  tl.addLabel("in", "door+=1.3")
    .add(() => gather(16, hole, 0.25), "in-=0.25")
    .to(key, { x: "+=16", y: "+=10", rotation: -40, scale: SMALL * 1.14, duration: D.medium2, ease: E.out }, "in")
    .to(key, { ...at(hole), rotation: 24, scale: SMALL * 0.62, duration: D.long2, ease: E.windup }, ">")
    .addLabel("turn", ">")
    .add(() => sfx.chip(), "turn")
    .to(key, { rotation: 114, duration: D.medium3, ease: E.inOut }, "turn")
    .fromTo(door.querySelector(".dhole i"), { scale: 1 }, { scale: 2.6, opacity: 1, duration: D.medium3, ease: E.out }, "turn")
    .ringOut(ring2, { from: 0.2, to: 2.6, opacity: 1, duration: D.long3, immediateRender: false }, "turn+=0.2")
    .set([ring, ring2], { y: hole.y }, "turn")
    .to(door, { scale: KD * 0.97, duration: D.short4, ease: E.out }, "turn")
    .to(door, { scale: KD, duration: D.long1, ease: E.spring }, ">")
    .to(key, { scale: SMALL * 0.2, opacity: 0, duration: D.medium2, ease: E.in }, "<");
  shake("turn+=0.28", 7);
  // 6. the leaves swing into the room, beams and stars pour out of the doorway, the frame rushes past into the light
  swing(tl, door, "<")
    .add(() => {
      sfx.whoosh();
      pour(34, hole);
    }, "open")
    .set([beams, beams2], { y: hole.y }, "open")
    .to(beams, { opacity: 1, scale: 1.5, duration: D.xlong1, ease: E.out }, "open")
    .to(beams2, { opacity: 0.8, scale: 1.8, duration: D.xlong1, ease: E.out }, "open")
    .to(rune, { scale: 3, opacity: 0, duration: D.xlong1, ease: E.in }, "open")
    .to(cap, { y: "-=40", opacity: 0, duration: D.medium3, ease: E.in }, "open+=0.3")
    .to(door, { scale: KD * 4.4, opacity: 0, duration: D.xlong1, ease: E.in }, "open+=0.5")
    .to(halo, { opacity: 0, duration: D.medium3, ease: E.in }, "open+=0.5")
    .add(() => sfx.win(2), "open+=0.6");
  // 7. the light of the room grows out of the doorway into a passage of hoops and stars; the room's page begins with the same picture
  const portal = makePortal();
  document.body.appendChild(portal.el);
  portal.enter(tl, "open+=0.3");
  // once the passage covers the scene, the scene under it is put away so the phone draws the passage alone
  tl.add(() => {
    gsap.killTweensOf([beams, beams2, rune, q(".turn"), q(".m1"), q(".m2")]);
    st.style.display = "none";
  }, "open+=1.5");
}
