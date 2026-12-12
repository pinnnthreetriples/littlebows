// THE FIRST KEY. The player has sold a video for the first time and knows nothing of the room yet. Beat by beat:
// light is drawn into the pile of sold cards -> the key bursts out of it and fills the screen (flash, rings, beams, stars),
// its name slams in -> the key grows small and steps aside while the door rises out of the dark -> the key swings back,
// flies into the star keyhole and turns -> the leaves swing into the room, the player is carried through into its light.
// A tap plays the rest fast. The whole scene is laid out for a screen 390 wide and zoomed to the phone.
import { D, E } from "../ds/tokens.js";
import { gsap, LIVE } from "../ds/env.js";
import "../ds/motion.js";
import { burst } from "../ds/dom-burst.js";
import { sfx } from "../ds/fx.js";
import { makeDoor, keyHTML, swing } from "./door.js";

/**
 * reveal({ a, from, put, onDone })
 *   a      — the path to the art folder
 *   from   — { x, y } on the screen: where the key is born
 *   put    — the page's sprite-text writer: put(el, text, style, size)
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
    dy = Math.max(24, H * 0.5 - 215),
    hole = { x: 195, y: dy + 232 - 34 * KD },
    rest = { x: 292, y: dy + 300 },
    // the key is moved by its head (the star at 30% of its length), so the head can be laid on the keyhole and turned there
    at = (p) => ({ x: p.x - 0.3 * KW, y: p.y - 0.5 * KH }),
    tilt = (78 * Math.PI) / 180,
    hero = { x: mid.x - 0.2 * KW * Math.cos(tilt), y: mid.y - 0.2 * KW * Math.sin(tilt) };
  const rv = document.createElement("div");
  rv.className = "rv";
  rv.innerHTML =
    '<i class="sky"></i><div class="st"><i class="beams"></i><i class="halo"></i><i class="ring"></i><i class="ring r2"></i>' +
    `<span class="dkey">${keyHTML(a, "_xl")}</span><div class="cap1"></div><div class="cap2"></div><div class="fx"></div></div><i class="rvl"></i>`;
  const q = (s) => rv.querySelector(s),
    st = q(".st"),
    key = q(".dkey"),
    door = makeDoor(a),
    [sky, beams, halo, ring, ring2, cap1, cap2, fx, wh] = [".sky", ".beams", ".halo", ".ring", ".r2", ".cap1", ".cap2", ".fx", ".rvl"].map(q);
  st.style.zoom = k.toFixed(3);
  st.style.left = `${left}px`;
  st.style.height = `${H}px`;
  st.insertBefore(door, key);
  key.style.width = `${KW}px`;
  key.style.height = `${KH}px`;
  q(".dkey .fl").insertAdjacentHTML("beforeend", '<span class="shn"><i></i></span>');
  put(cap1, "КЛЮЧ!", "gold", 46);
  put(cap2, "ОТ  СЕКРЕТНОЙ  КОМНАТЫ", "name", 13);
  document.body.appendChild(rv);
  const capY = Math.min(H - 110, mid.y + KW * 0.5 + 14);
  gsap.set([beams, halo, ring, ring2], { x: mid.x, y: mid.y });
  gsap.set(cap1, { y: capY });
  gsap.set(cap2, { y: capY + 58 });
  gsap.set(door, { x: 45, y: dy, scale: KD });
  gsap.set(key, { ...at(hero), rotation: 78, transformOrigin: "30% 50%" });
  // reduced motion: the same news without the travel — the key and its name, then the room
  if (!LIVE) {
    gsap.set([sky, halo], { opacity: 1 });
    gsap.set(door, { opacity: 0 });
    gsap.delayedCall(1.8, onDone);
    return;
  }
  const stars = (n, p, power, image = "fx_star") =>
    burst(fx, {
      image: `${a}${image}.png`,
      count: n,
      power,
      origin: p,
      spread: 6.283,
      size: [14, 20],
      speed: [120, 240],
      time: [0.9, 0.6],
      fall: 120,
    });
  // light flies in from all around and sinks into the point the key will be born at
  const gather = (n) => {
    for (let i = 0; i < n; i++) {
      const g = document.createElement("img"),
        an = Math.random() * 6.283,
        R = 150 + Math.random() * 150;
      g.src = `${a}fx_glint.png`;
      g.style.width = `${14 + Math.random() * 14}px`;
      fx.appendChild(g);
      gsap
        .fromTo(
          g,
          { x: f.x + Math.cos(an) * R, y: f.y + Math.sin(an) * R, scale: 1.2, opacity: 0 },
          { x: f.x - 10, y: f.y - 10, scale: 0.2, opacity: 1, rotation: 200, duration: D.long1, delay: Math.random() * 0.25, ease: E.in },
        )
        .eventCallback("onComplete", () => g.remove());
    }
  };
  gsap.set(key, { ...at(f), scale: 0.04, rotation: -220, opacity: 0 });
  gsap.set(door, { y: dy + 150, scale: KD * 0.5, opacity: 0 });
  gsap.set([cap1, cap2, beams, halo], { opacity: 0 });
  gsap.to(beams, { rotation: 70, duration: D.loop12, ease: E.linear });
  const tl = gsap.timeline({ onComplete: onDone });
  rv.addEventListener("pointerdown", () => tl.timeScale(3));
  // 1. wind-up: the night comes down, light is drawn into the pile
  tl.to(sky, { opacity: 1, duration: D.long3, ease: E.out }, 0)
    .add(() => {
      sfx.charge();
      gather(16);
    }, 0)
    // 2. hit: the key bursts out and fills the screen
    .set(key, { opacity: 1 }, 0.55)
    .to(key, { ...at(hero), scale: 1, rotation: 78, duration: D.xlong2, ease: E.pop }, 0.55)
    .add(() => {
      sfx.win(3);
      stars(26, mid, 1.3);
    }, 0.7)
    .add(() => stars(14, mid, 0.8, "fx_glint"), 0.86)
    .flashOut(wh, { from: 0.85, duration: D.xlong2 }, 0.7)
    .ringOut(ring, { from: 0.3, to: 4.4, opacity: 1, duration: D.xlong3 }, 0.7)
    .ringOut(ring2, { from: 0.2, to: 3.2, opacity: 1, duration: D.xlong3 }, 0.84)
    .fromTo(halo, { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: D.xlong1, ease: E.pop }, 0.66)
    .fromTo(beams, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 0.9, duration: D.xlong2, ease: E.out }, 0.66)
    // 3. settle: it sways, a band of light runs down it, its name slams in
    .to(key, { rotation: 85, duration: D.xlong3, ease: E.wave, yoyo: true, repeat: 1 }, 1.25)
    .fromTo(q(".shn i"), { xPercent: -160 }, { xPercent: 480, duration: D.xlong3, ease: E.inOut }, 1.3)
    .slamIn(cap1, { from: 3, duration: D.medium3 }, 1.15)
    .add(() => sfx.slam(), 1.45)
    .bump(cap1, { from: 1.18, duration: D.long1, immediateRender: false }, 1.45)
    .riseIn(cap2, { y: 14, duration: D.long1, stagger: 0 }, 1.55)
    // 4. the key grows small and steps aside; the door rises out of the dark and lands
    .addLabel("door", 2.95)
    .dropOut([cap2, cap1], { y: 22, duration: D.medium2, stagger: 0.04 }, "door-=0.12")
    .to(beams, { opacity: 0, scale: 0.6, duration: D.long1, ease: E.in }, "door")
    .to(halo, { y: hole.y, opacity: 0.6, duration: D.xlong2, ease: E.inOut }, "door")
    .to(key, { ...at(rest), scale: SMALL, rotation: -20, duration: D.xlong2, ease: E.inOut, overwrite: "auto" }, "door")
    .to(door, { y: dy, scale: KD, opacity: 1, duration: D.xlong1, ease: E.pop }, "door+=0.12")
    .add(() => {
      sfx.slam();
      stars(14, { x: 195, y: dy + 360 }, 0.7, "fx_glint");
    }, "door+=0.5")
    .ringOut(ring, { from: 0.4, to: 3, opacity: 0.9, duration: D.xlong1, immediateRender: false }, "door+=0.5")
    // 5. the key swings back, flies into the keyhole and turns
    .addLabel("in", "door+=1.3")
    .to(key, { x: "+=16", y: "+=10", rotation: -40, scale: SMALL * 1.14, duration: D.medium2, ease: E.out }, "in")
    .to(key, { ...at(hole), rotation: 24, scale: SMALL * 0.62, duration: D.long2, ease: E.windup }, ">")
    .add(() => sfx.chip(), ">")
    .to(key, { rotation: 114, duration: D.medium3, ease: E.inOut }, ">")
    .fromTo(door.querySelector(".dhole i"), { scale: 1 }, { scale: 2.6, opacity: 1, duration: D.medium3, ease: E.out }, "<")
    .to(door, { scale: KD * 0.97, duration: D.short4, ease: E.out }, "<")
    .to(door, { scale: KD, duration: D.long1, ease: E.spring }, ">")
    .to(key, { scale: SMALL * 0.2, opacity: 0, duration: D.medium2, ease: E.in }, "<");
  // 6. the leaves swing into the room; the frame rushes past and the light of the room takes the whole screen
  swing(tl, door, "<")
    .add(() => sfx.whoosh(), "open")
    .to(door, { scale: KD * 4.4, opacity: 0, duration: D.xlong1, ease: E.in }, "open+=0.5")
    .to(halo, { opacity: 0, duration: D.medium3, ease: E.in }, "open+=0.5")
    .add(() => sfx.win(2), "open+=0.6")
    .to(wh, { opacity: 1, duration: D.long3, ease: E.in }, "open+=0.62");
}
