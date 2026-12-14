// THE FIRST KEY (old room/reveal.js). The player has sold a video for the first time and goes «В КОМНАТУ», knowing
// nothing of the room yet. Beat by beat:
// 1. the night comes down, the screen trembles, a ring of signs lights up over the sold cards, light spirals into it;
// 2. the key bursts out of it whole, spinning, with its trail of ghosts, and fills the screen: a flash, two rings, two
//    fans of beams turning against each other, three waves of stars, sparks circling it, mist rising, stars falling;
// 3. «СЕКРЕТНАЯ КОМНАТА» slams in;
// 4. the key grows small and steps aside, the name rides up, the door rises out of the dark and lands;
// 5. light is sucked into the keyhole, the key swings back, flies in and turns;
// 6. the door's own flight (HomeDoor.flight) opens the leaves and carries the player down the passage of light.
// A tap plays the rest fast. Resolves when the light covers the screen: the room is then swapped in under it.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { layers } from "../../core/app";
import { onFrame } from "../../core/loop";
import { haptic } from "../../core/telegram";
import { tex } from "../../core/assets";
import { ease, palette } from "../../design/tokens";
import { revealLook } from "../../design/parts/reveal";
import { roomLook } from "../../design/parts/room";
import { haloNight, ring as ringTex, rays as raysTex, white } from "../../fx/textures";
import { Emitter, sparks } from "../../fx/particles";
import { pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { t as tr } from "../../services/i18n";
import { HomeDoor, streak } from "../../scenes/room";
import { handOver, Passage } from "../../fx/passage";
import { passageLook } from "../../design/parts/passage";

const V = revealLook, T = V.tl, U = V.unit;
const D2R = Math.PI / 180;
type P = { x: number; y: number };

/** `from`: where on the screen the key is born (the sold cards) */
export function firstKey(W: number, H: number, from: P): Promise<void> {
  const k = Math.min(V.stage.maxK, W / V.stage.w, H / V.stage.h);
  const HH = H / k, left = (W / k - V.stage.w) / 2;
  const KW = Math.min(HH * V.key.share, V.key.max), SMALL = V.key.small / KW;
  const A = V.at, KD = A.doorK;
  const f = { x: from.x / k - left, y: from.y / k };
  const mid = { x: V.stage.w / 2, y: HH * A.midY };
  const dy = Math.max(A.doorMin, HH / 2 - A.doorUp);
  const tilt = V.key.tilt * D2R;
  // the key is held by its head (30 % of its length): its middle stands on `mid`
  const hero = { x: mid.x - (0.5 - V.key.head) * KW * Math.cos(tilt), y: mid.y - (0.5 - V.key.head) * KW * Math.sin(tilt) };
  const rest = { x: A.restX, y: dy + A.restY };

  const root = new Container({ label: "firstKey" });
  root.eventMode = "static";
  const sky = new Sprite(tex("nt_sky"));
  sky.anchor.set(0.5, V.sky.y);
  sky.scale.set(Math.max(W / sky.texture.width, H / sky.texture.height));
  sky.position.set(W / 2, H * V.sky.y);
  sky.alpha = 0;
  const st = new Container({ label: "stage" });
  st.scale.set(k);
  st.x = left * k;
  const flash = new Sprite(white());
  flash.width = W;
  flash.height = H;
  flash.alpha = 0;
  root.addChild(sky, st, flash);
  layers.flight.addChild(root);

  // the parts, back to front
  const mist = [V.mist.a, V.mist.b].map((m) => {
    const c = pic("nt_cloud", m.w, 0, 0);
    c.position.set(m.x, HH - V.mist.y);
    c.alpha = 0;
    return c;
  });
  const falls = [new Sprite(streak()), new Sprite(streak())];
  for (const s of falls) {
    s.anchor.set(0, 0.5);
    s.blendMode = "add";
    s.alpha = 0;
  }
  const beams = [V.beams.a, V.beams.b].map((b, i) => {
    const s = new Sprite(raysTex("reveal" + i, b.color, b.alpha, b.on, b.period));
    s.anchor.set(0.5);
    s.blendMode = "add";
    s.width = s.height = V.beams.size;
    s.position.set(mid.x, mid.y);
    s.alpha = 0;
    return s;
  });
  const R = V.rune;
  const rune = new Graphics();
  for (let i = 0; i < R.dash; i++) {
    const a0 = (i / R.dash) * Math.PI * 2, a1 = a0 + (R.dashOn / R.dash) * Math.PI * 2;
    rune.moveTo(R.r * Math.cos(a0), R.r * Math.sin(a0)).arc(0, 0, R.r, a0, a1);
  }
  rune.stroke({ color: palette[R.color], width: R.width, alpha: R.alpha });
  rune.circle(0, 0, R.r - R.inner).stroke({ color: palette[R.color], width: R.innerW, alpha: R.innerAlpha });
  for (let i = 0; i < R.dots; i++) {
    const a = (i / R.dots) * Math.PI * 2;
    rune.circle((R.r - R.dotsIn) * Math.cos(a), (R.r - R.dotsIn) * Math.sin(a), R.dotR).fill({ color: palette[R.dotColor] });
  }
  rune.blendMode = "add";
  rune.position.set(f.x, f.y);
  rune.scale.set(T.rune.from);
  rune.alpha = 0;
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  halo.width = halo.height = V.halo.size;
  halo.position.set(mid.x, mid.y);
  halo.alpha = 0;
  const rings = [V.ring.wide, V.ring.thin].map(() => {
    const r = new Sprite(ringTex());
    r.anchor.set(0.5);
    r.blendMode = "add";
    r.tint = palette[V.ring.color];
    r.width = r.height = V.ring.size;
    r.position.set(mid.x, mid.y);
    r.alpha = 0;
    return r;
  });
  const door = new HomeDoor(() => {});
  door.bare();
  const doorK = KD / roomLook.door.layout.restScale;
  const doorY = dy + roomLook.door.layout.pivot.y * KD;
  // the door bobs around its `baseY` (HomeDoor.update), so the rise moves that
  door.position.set(V.stage.w / 2, doorY + T.doorIn.from);
  door.baseY = doorY + T.doorIn.from;
  door.scale.set(doorK * T.doorIn.fromK);
  door.alpha = 0;
  const mkKey = (): Container => {
    const c = new Container({ label: "key" });
    c.addChild(pic("nt_key_xl", KW, V.key.head, 0.5), pic("nt_key_gem_xl", KW, V.key.head, 0.5));
    c.position.set(f.x, f.y);
    c.scale.set(V.key.bornScale);
    c.rotation = V.key.born * D2R;
    c.alpha = 0;
    return c;
  };
  const ghosts = [0, 1, 2].map(mkKey);
  const key = mkKey();
  const orbit = new Container({ label: "orbit" });
  const turn = new Container();
  for (let i = 0; i < V.orbit.n; i++) {
    const g = pic("fx_glint", V.orbit.size);
    const a = (i / V.orbit.n) * Math.PI * 2;
    g.position.set(Math.cos(a) * KW * V.orbit.k, Math.sin(a) * KW * V.orbit.k);
    g.blendMode = "add";
    turn.addChild(g);
  }
  orbit.addChild(turn);
  orbit.position.set(mid.x, mid.y);
  orbit.alpha = 0;
  const cap = new Sticker({ text: tr("room.title"), style: "gold", tone: { size: V.cap.size }, fit: V.cap.fit, letters: true, hot: true });
  const capY = Math.min(HH - A.capBottom, mid.y + KW / 2 + A.capGap);
  cap.position.set(V.stage.w / 2, capY);
  cap.alpha = 0;
  const fx = new Emitter(true);
  st.addChild(...mist, ...falls, ...beams, rune, halo, ...rings, door, ...ghosts, key, orbit, cap, fx);

  // the loops: the fans turn against each other, the rune and the sparks turn, the mist drifts
  const loops = [
    gsap.to(beams[0], { rotation: Math.PI / 2, duration: V.beams.turn, ease: ease.linear, repeat: -1 }),
    gsap.to(beams[1], { rotation: -Math.PI / 2, duration: V.beams.turn, ease: ease.linear, repeat: -1 }),
    gsap.to(rune, { rotation: Math.PI * 2, duration: R.turn, ease: ease.linear, repeat: -1 }),
    gsap.to(turn, { rotation: Math.PI * 2, duration: V.orbit.turn, ease: ease.linear, repeat: -1 }),
    gsap.to(mist[0], { x: V.mist.a.x + V.mist.a.drift, duration: V.mist.a.period, ease: ease.wave, yoyo: true, repeat: -1 }),
    gsap.to(mist[1], { x: V.mist.b.x + V.mist.b.drift, duration: V.mist.b.period, ease: ease.wave, yoyo: true, repeat: -1 }),
  ];
  let tNow = 0;
  const stopFrame = onFrame((dt, now) => {
    tNow = now / 1000;
    fx.step(dt);
    door.update(tNow);
  });

  const G = V.gather;
  // light spirals in from all around and sinks into a point
  const gather = (n: number, p: P, span: number): void => {
    for (let i = 0; i < n; i++) {
      const g = pic("fx_glint", G.size + Math.random() * G.sizeSpan);
      g.blendMode = "add";
      st.addChild(g);
      const an = Math.random() * Math.PI * 2, r = G.r + Math.random() * G.rSpan;
      gsap.timeline({ delay: Math.random() * span, onComplete: () => g.destroy() })
        .fromTo(g, { x: p.x + Math.cos(an) * r, alpha: 0 }, { x: p.x - G.off, alpha: 1, ...G.move }, 0)
        .fromTo(g, { y: p.y + Math.sin(an) * r, rotation: 0 }, { y: p.y - G.off, rotation: G.turn * D2R, ...G.sink }, 0)
        .fromTo(g.scale, { x: g.scale.x * G.scale, y: g.scale.y * G.scale }, { x: g.scale.x * G.end, y: g.scale.y * G.end, ...G.sink }, 0);
    }
  };
  const stars = (n: number, p: P, power: number): void => sparks(fx, p.x, p.y, n, power);

  return new Promise((resolve) => {
    const tl = gsap.timeline();
    root.on("pointerdown", () => tl.timeScale(V.fast));
    const S = T.shake;
    const shake = (at: number | string, p: number): void => {
      tl.fromTo(st, { x: left * k - p, y: p * S.kY }, { x: left * k, y: 0, duration: S.duration, ease: S.ease, immediateRender: false }, at);
    };
    const fall = (s: Sprite, at: number): void => {
      const F = T.fall;
      const x = F.x + Math.random() * F.xSpan, y = F.y + Math.random() * F.ySpan;
      tl.set(s, { x, y, rotation: F.angle * D2R, alpha: 0 }, at)
        .set(s.scale, { x: F.from }, at)
        .to(s, { alpha: 1, ...F.in }, at)
        .to(s.scale, { x: U.x, ...F.in }, at)
        .to(s, { x: x - F.dx, y: y + F.dy, ...F.fly }, at)
        .to(s, { alpha: 0, ...F.out }, at + F.outAt);
    };
    const birth = { x: hero.x, y: hero.y, rotation: tilt, duration: T.birth.duration, ease: T.birth.ease };
    // 1. wind-up
    tl.to(sky, { alpha: 1, ...T.sky }, 0)
      .add(() => {
        haptic("spinStart");
        gather(G.n, f, G.span);
      }, 0)
      .to(rune, { alpha: 1, duration: T.rune.duration, ease: T.rune.ease }, T.rune.at)
      .to(rune.scale, { x: T.rune.scale, y: T.rune.scale, duration: T.rune.duration, ease: T.rune.ease }, T.rune.at)
      .to(st, { x: left * k + T.tremble.x, duration: T.tremble.duration, ease: T.tremble.ease, yoyo: true, repeat: T.tremble.repeat }, T.tremble.at)
      .to(mist, { alpha: V.mist.alpha, y: HH - V.mist.y - V.mist.rise, duration: T.mist.duration, ease: T.mist.ease, stagger: T.mist.stagger }, T.mist.at)
      // 2. the key bursts out whole and fills the screen
      .set(key, { alpha: 1 }, T.birth.at)
      .to(key, birth, T.birth.at)
      .to(key.scale, { ...U, duration: T.birth.duration, ease: T.birth.ease }, T.birth.at);
    ghosts.forEach((g, i) => {
      const at = T.ghosts.at + i * T.ghosts.step;
      tl.set(g, { alpha: T.ghosts.alpha - i * T.ghosts.alphaStep }, at)
        .to(g, birth, at)
        .to(g.scale, { ...U, duration: T.birth.duration, ease: T.birth.ease }, at)
        .to(g, { alpha: 0, ...T.ghosts.fade }, T.ghosts.fadeAt + i * T.ghosts.step);
    });
    const ringOut = (r: Sprite, o: { from: number; to: number; duration: number }, at: number | string, alpha = 1): void => {
      tl.fromTo(r, { alpha, width: V.ring.size * o.from, height: V.ring.size * o.from }, { alpha: 0, width: V.ring.size * o.to, height: V.ring.size * o.to, duration: o.duration, ease: V.ring.ease, immediateRender: false }, at);
    };
    tl.add(() => {
      haptic("big");
      stars(T.stars.a.n, mid, T.stars.a.k);
    }, T.hit)
      .add(() => stars(T.stars.b.n, mid, T.stars.b.k), T.glints)
      .add(() => stars(T.stars.c.n, mid, T.stars.c.k), T.stars3)
      .fromTo(flash, { alpha: T.flash.from }, { alpha: 0, duration: T.flash.duration, ease: T.flash.ease, immediateRender: false }, T.hit)
      .fromTo(halo, { alpha: 0 }, { alpha: 1, duration: T.halo.duration, ease: T.halo.ease }, T.halo.at)
      .fromTo(halo.scale, { x: halo.scale.x * T.halo.from, y: halo.scale.y * T.halo.from }, { x: halo.scale.x, y: halo.scale.y, duration: T.halo.duration, ease: T.halo.ease }, T.halo.at)
      .fromTo(beams[0], { alpha: 0 }, { alpha: T.beamsA.alpha, duration: T.beamsA.duration, ease: T.beamsA.ease }, T.beamsA.at)
      .fromTo(beams[0].scale, { x: beams[0].scale.x * T.beamsA.from, y: beams[0].scale.y * T.beamsA.from }, { x: beams[0].scale.x, y: beams[0].scale.y, duration: T.beamsA.duration, ease: T.beamsA.ease }, T.beamsA.at)
      .fromTo(beams[1], { alpha: 0 }, { alpha: T.beamsB.alpha, duration: T.beamsB.duration, ease: T.beamsB.ease }, T.beamsB.at)
      .fromTo(beams[1].scale, { x: beams[1].scale.x * T.beamsB.from, y: beams[1].scale.y * T.beamsB.from }, { x: beams[1].scale.x * T.beamsB.to, y: beams[1].scale.y * T.beamsB.to, duration: T.beamsB.duration, ease: T.beamsB.ease }, T.beamsB.at)
      .to(rune, { x: mid.x, y: mid.y, duration: T.runeGrow.duration, ease: T.runeGrow.ease }, T.runeGrow.at)
      .to(rune.scale, { x: KW / T.runeGrow.k, y: KW / T.runeGrow.k, duration: T.runeGrow.duration, ease: T.runeGrow.ease }, T.runeGrow.at)
      .fromTo(orbit, { alpha: 0, rotation: T.orbit.rot * D2R }, { alpha: 1, duration: T.orbit.duration, ease: T.orbit.ease }, T.orbit.at)
      .fromTo(orbit.scale, { x: T.orbit.sx, y: T.orbit.sy }, { x: U.x, y: T.orbit.to, duration: T.orbit.duration, ease: T.orbit.ease }, T.orbit.at);
    ringOut(rings[0], T.ringA, T.ringA.at);
    ringOut(rings[1], T.ringB, T.ringB.at);
    shake(T.hit, S.a);
    T.falls.forEach((at, i) => fall(falls[i % 2], at));
    // 3. the key sways in its ring of sparks, the name of the room slams in
    tl.to(key, { rotation: T.sway.to * D2R, duration: T.sway.duration, ease: T.sway.ease, yoyo: true, repeat: 1 }, T.sway.at)
      .fromTo(cap, { alpha: 0 }, { alpha: 1, duration: T.cap.duration, ease: T.cap.ease }, T.cap.at)
      .fromTo(cap.scale, { x: T.cap.from, y: T.cap.from }, { ...U, duration: T.cap.duration, ease: T.cap.ease }, T.cap.at)
      .add(() => {
        haptic("land");
        stars(T.stars.cap.n, { x: V.stage.w / 2, y: capY + T.capStarsDy }, T.stars.cap.k);
      }, T.capHit)
      .fromTo(cap.scale, { x: T.bump.from, y: T.bump.from }, { ...U, duration: T.bump.duration, ease: T.bump.ease, immediateRender: false }, T.capHit);
    shake(T.capHit, S.b);
    // 4. the key grows small and steps aside, the name rides up, the door rises out of the dark and lands
    const D = T.door;
    let hole = { x: V.stage.w / 2, y: doorY };
    tl.addLabel("door", D)
      .to(cap, { y: dy - A.capLift, duration: T.capUp.duration, ease: T.capUp.ease }, "door")
      .to(cap.scale, { x: T.capUp.scale, y: T.capUp.scale, duration: T.capUp.duration, ease: T.capUp.ease }, "door")
      .to(beams, { alpha: 0, duration: T.beamsOut.duration, ease: T.beamsOut.ease }, "door")
      .to(orbit, { alpha: 0, duration: T.orbitOut.duration, ease: T.orbitOut.ease }, "door")
      .to(orbit.scale, { x: T.orbitOut.sx, y: T.orbitOut.sy, duration: T.orbitOut.duration, ease: T.orbitOut.ease }, "door")
      .to(key, { x: rest.x, y: rest.y, rotation: T.keyAside.rot * D2R, duration: T.keyAside.duration, ease: T.keyAside.ease, overwrite: "auto" }, "door")
      .to(key.scale, { x: SMALL, y: SMALL, duration: T.keyAside.duration, ease: T.keyAside.ease }, "door")
      .to(door, { baseY: doorY, alpha: 1, duration: T.doorIn.duration, ease: T.doorIn.ease }, `door+=${T.doorIn.gap}`)
      .to(door.scale, { x: doorK, y: doorK, duration: T.doorIn.duration, ease: T.doorIn.ease }, `door+=${T.doorIn.gap}`)
      .add(() => {
        const g = door.holeAt();
        hole = { x: g.x / k - left, y: g.y / k };
        gsap.to([halo, rune], { x: hole.x, y: hole.y, ...T.toHole });
        gsap.to(halo, { alpha: T.haloDim, duration: T.toHole.duration });
        gsap.to(rune.scale, { x: T.runeHole, y: T.runeHole, ...T.toHole });
      }, `door+=${T.land.gap}`)
      .add(() => {
        haptic("land");
        stars(T.stars.door.n, { x: V.stage.w / 2, y: dy + T.land.dy }, T.stars.door.k);
        rings.forEach((r) => r.position.set(V.stage.w / 2, dy + T.land.dy));
      }, `door+=${T.land.gap}`);
    ringOut(rings[0], T.land.ring, `door+=${T.land.gap}`, T.land.ring.alpha);
    shake(`door+=${T.land.gap}`, S.c);
    // 5. light is sucked into the keyhole; the key swings back, flies in and turns
    tl.addLabel("in", `door+=${T.in}`)
      .add(() => gather(G.nHole, hole, G.spanHole), "in")
      .to(key, { x: `+=${T.back.dx}`, y: `+=${T.back.dy}`, rotation: T.back.rot * D2R, duration: T.back.duration, ease: T.back.ease }, "in")
      .to(key.scale, { x: SMALL * T.back.k, y: SMALL * T.back.k, duration: T.back.duration, ease: T.back.ease }, "in")
      .add(() => {
        gsap.to(key, { x: hole.x, y: hole.y, rotation: T.fly.rot * D2R, duration: T.fly.duration, ease: T.fly.ease });
        gsap.to(key.scale, { x: SMALL * T.fly.k, y: SMALL * T.fly.k, duration: T.fly.duration, ease: T.fly.ease });
      }, `in+=${T.back.duration}`)
      .addLabel("turn", `in+=${T.back.duration + T.fly.duration}`)
      .add(() => {
        haptic("press");
        rings.forEach((r) => r.position.set(hole.x, hole.y));
        door.flare(T.turn.ring.to, T.turn.duration);
      }, "turn")
      .to(key, { rotation: T.turn.rot * D2R, duration: T.turn.duration, ease: T.turn.ease }, "turn")
      .to(door.scale, { x: doorK * T.give.k, y: doorK * T.give.k, duration: T.give.duration, ease: T.give.ease }, "turn")
      .to(door.scale, { x: doorK, y: doorK, ...T.give.back }, `turn+=${T.give.duration}`)
      .to(key, { alpha: 0, duration: T.keyOut.duration, ease: T.keyOut.ease }, `turn+=${T.turn.duration}`)
      .to(key.scale, { x: SMALL * T.keyOut.k, y: SMALL * T.keyOut.k, duration: T.keyOut.duration, ease: T.keyOut.ease }, `turn+=${T.turn.duration}`);
    ringOut(rings[1], T.turn.ring, `turn+=${T.turn.ring.gap}`);
    shake(`turn+=${T.turn.shake}`, S.d);
    // 6. the leaves swing, stars pour out of the doorway, the door's own flight carries the player into the light
    tl.add(() => {
      const P = T.pour;
      for (let i = 0; i < P.n; i++) {
        const g = pic("fx_glint", G.size + Math.random() * G.sizeSpan);
        g.blendMode = "add";
        g.position.set(hole.x, hole.y);
        g.scale.set(g.scale.x * G.end);
        st.addChild(g);
        const an = Math.random() * Math.PI * 2, r = P.r + Math.random() * P.rSpan, s0 = g.scale.x / G.end;
        gsap.to(g, { x: hole.x + Math.cos(an) * r, y: hole.y + Math.sin(an) * r, alpha: 0, rotation: P.turn * D2R, duration: P.duration, delay: Math.random() * P.span, ease: P.ease, onComplete: () => g.destroy() });
        gsap.to(g.scale, { x: s0 * P.k, y: s0 * P.k, duration: P.duration, delay: Math.random() * P.span, ease: P.ease });
      }
      beams.forEach((b) => b.position.set(hole.x, hole.y));
      gsap.to(beams[0], { alpha: 1, duration: T.beamsOpen.duration, ease: T.beamsOpen.ease });
      gsap.to(beams[1], { alpha: T.beamsOpen.bAlpha, duration: T.beamsOpen.duration, ease: T.beamsOpen.ease });
      gsap.to(cap, { alpha: 0, duration: T.beamsOpen.duration, ease: T.beamsOpen.ease });
      void door.flight(W, H);
      // 7. the light of the room grows out of the doorway into the passage of hoops and stars (old room/portal.js);
      // it stays over everything until the room has drawn its first frames, then the room lets it go
      const passage = new Passage(W, H, false);
      gsap.delayedCall(roomLook.door.flight.openAt + passageLook.enter.at, () => {
        layers.flight.addChild(passage);
        void passage.enter().then(() => {
        handOver(passage, W, H);
        // the light covers the screen: the night of this scene goes (the room is swapped in under the light)
        root.visible = false;
        root.eventMode = "none";
        resolve();
        gsap.delayedCall(V.cleanup, () => {
          stopFrame();
          loops.forEach((l) => l.kill());
          gsap.killTweensOf(st);
          root.destroy({ children: true, context: true });
        });
        });
      });
    }, `turn+=${T.turn.duration + T.keyOut.duration}`);
  });
}
