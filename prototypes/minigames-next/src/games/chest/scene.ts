// The chest + video deck scene (old funnel/chest.html: opening.js, bow.js, deck.js, deck-end.js). The won videos come
// out of a chest, the player keeps or sells each card (a sold card is a key), a summary shows, a key is awarded.
// Opening timeline numbers are the old ones (seconds from the start); the camera is a scale + shake of `world`.
import gsap from "gsap";
import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { ease, palette, rgba, time } from "../../design/tokens";
import { onFrame } from "../../core/loop";
import { settings } from "../../core/quality";
import { haptic } from "../../core/telegram";
import { D2R } from "../../fx/curves";
import { Emitter, fountain, sparks } from "../../fx/particles";
import { beam, glow, rays, ring as ringTex } from "../../fx/textures";
import { last } from "../../services/game";
import { blit } from "../../ui/pixi/painter";
import { pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { slam } from "../../ui/pixi/letters";
import { killDeep, rnd, tk, type Env } from "./common";
import { Deck } from "./deck";
import { ChestRig } from "./rig";
import { summary, type SummaryResult } from "./summary";

/** the winrays picture with soft round edges (the light behind the chest and behind the cards) */
function roundRays(): Texture {
  const S = 512, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  blit(c, "winrays", 0, 0, S, S);
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba("black", 1));
  g.addColorStop(0.55, rgba("black", 1));
  g.addColorStop(0.97, rgba("black", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  return new Texture({ source: new CanvasSource({ resource: cv }) });
}

const add = (s: Sprite, w: number, h = w): Sprite => {
  s.anchor.set(0.5);
  s.width = w;
  s.height = h;
  s.blendMode = "add";
  s.alpha = 0;
  return s;
};

export async function openChest(host: Container, prize: Prize, size: { w: number; h: number }): Promise<SummaryResult> {
  const W = size.w, H = size.h, cx = W / 2, X = cx, Y = H / 2, chestSize = Math.min(230, H * 0.32);
  const ctx = gsap.context(() => undefined);
  const run = <T,>(fn: () => T): T => {
    let r!: T;
    ctx.add(() => void (r = fn()));
    return r;
  };
  const world = new Container({ label: "chestWorld" }), ui = new Container({ label: "chestUi" }), fx = new Emitter();
  const env: Env = { w: W, h: H, cx, world, ui, fx, run, ctx };

  // ---- the cards: the held play's, or demo ones ----
  const play = last();
  const items = play?.cards?.length ? play.cards : Array.from({ length: Math.max(1, prize.n) }, (_, i) => ({ id: i + 1, name: tk("deck.video", { n: i + 1 }) }));
  const N = items.length;
  const deck = new Deck(env, items);
  const FOC = deck.geo.foc;

  // ---- layers ----
  const dark = new Graphics().rect(-2000, -2000, 4000, 4000).fill({ color: palette.ink6, alpha: 0.93 });
  dark.eventMode = "static";
  dark.alpha = 0;
  const red = add(new Sprite(glow()), 900, 700);
  red.tint = palette.red10;
  red.position.set(X, Y - 20);
  const rayTex = roundRays();
  const ry = add(new Sprite(rayTex), 900);
  ry.position.set(X, Y);
  const beams = add(new Sprite(rays("chest-beams", "gold3", 0.95, 3, 21, 512)), 900);
  beams.position.set(X, Y);
  const lite = add(new Sprite(glow()), 380);
  lite.position.set(X, Y);
  const pillar = new Sprite(beam());
  pillar.anchor.set(0.5, 1);
  pillar.blendMode = "add";
  pillar.tint = palette.gold1;
  pillar.position.set(X, Y + 10);
  const pw = 190 / pillar.texture.width;
  pillar.scale.set(0, (Y + 10) / pillar.texture.height);
  const shadow = new Sprite(glow());
  shadow.anchor.set(0.5);
  shadow.tint = palette.ink6;
  shadow.width = 220;
  shadow.height = 40;
  shadow.position.set(X, Y + chestSize * 0.4);
  shadow.alpha = 0;
  const dust = new Graphics().ellipse(0, 0, 125, 27).stroke({ color: palette.orange1, width: 7, alpha: 0.85 });
  dust.position.set(X, Y + chestSize * 0.42);
  dust.alpha = 0;
  const ringA = add(new Sprite(ringTex()), 200);
  const ringB = add(new Sprite(ringTex()), 200);
  ringA.position.set(X, Y);
  ringB.position.set(X, Y);
  const rig = new ChestRig(chestSize);
  const cw = new Container({ label: "chestCw" });
  cw.addChild(rig);
  cw.pivot.set(0, rig.base);
  const cwY = (centre: number) => centre + rig.base;
  cw.position.set(X, cwY(-chestSize * 1.4));
  cw.rotation = -16 * D2R;
  cw.scale.set(0.9, 1.2);
  const veil = new Graphics().rect(-2000, -2000, 4000, 4000).fill({ color: palette.ink6, alpha: 0.9 });
  veil.alpha = 0;
  const kray = add(new Sprite(rayTex), 813 * deck.geo.face);
  kray.position.set(FOC.x, FOC.y);
  const counter = new Sticker({ text: tk("chest.count", { n: N }), style: "gold", tone: { size: 38 }, fit: 300, letters: true, hot: true });
  counter.position.set(X, Y + chestSize * 0.5 + 34);
  counter.alpha = 0;
  const glints: Sprite[] = [];
  const nGl = Math.max(6, Math.round(22 * settings().particles));
  for (let i = 0; i < nGl; i++) {
    const g = pic("fx_glint", 40);
    g.blendMode = "add";
    g.alpha = 0;
    glints.push(g);
  }
  const flash = add(new Sprite(glow()), 1500);
  flash.tint = palette.gold1;
  world.pivot.set(X, Y);
  world.addChild(red, ry, beams, lite, pillar, shadow, dust, ringA, ringB, cw, veil, kray, deck.fan, counter, ...glints);
  ui.addChild(deck.pui, deck.buttons);
  host.addChild(dark, world, ui, fx, flash);

  // ---- the frame loop ----
  const cam = { s: 1 }, shake = { x: 0, y: 0 };
  const tickers: ((t: number) => void)[] = [];
  const off = onFrame((dt, now) => {
    const t = now / 1000;
    rig.update(dt, now);
    deck.update(t);
    fx.step(dt);
    ry.rotation += (dt / 1000 / time.turn3) * Math.PI * 2;
    world.position.set(X + shake.x, Y + shake.y);
    world.scale.set(cam.s);
    for (const f of tickers) f(t);
  });

  // ---- the opening timeline ----
  const tl = run(() => gsap.timeline());
  const set = (o: object, v: gsap.TweenVars, at: number) => tl.set(o, v, at);
  const call = (at: number, fn: () => void) => tl.add(() => run(fn), at);
  const gy = Y;
  // fall
  tl.to(cw, { y: cwY(gy), rotation: 0, duration: time.long1, ease: ease.in }, 0);
  set(shadow, { alpha: 0 }, 0);
  set(shadow.scale, { x: shadow.scale.x * 0.4, y: shadow.scale.y * 0.4 }, 0.2);
  tl.to(shadow, { alpha: 1, duration: time.long1, ease: ease.in }, 0.2);
  tl.to(shadow.scale, { x: 220 / shadow.texture.width, y: 40 / shadow.texture.height, duration: time.long1, ease: ease.in }, 0.2);
  // landing
  call(0.42, () => {
    haptic("land");
    fountain(fx, X, Y, 16, 1);
  });
  set(cw.scale, { x: 1.28, y: 0.68 }, 0.42);
  tl.to(cw.scale, { x: 1, y: 1, duration: time.long3, ease: ease.spring }, 0.42);
  set(dust.scale, { x: 0.3, y: 0.3 }, 0.42);
  tl.fromTo(dust, { alpha: 0.9 }, { alpha: 0, duration: time.xlong1, ease: ease.out, immediateRender: false }, 0.42);
  tl.to(dust.scale, { x: 1.9, y: 1.9, duration: time.xlong1, ease: ease.out }, 0.42);
  set(shake, { x: -8, y: 6 }, 0.42);
  tl.to(shake, { x: 0, y: 0, duration: 0.45, ease: ease.spring }, 0.42);
  tl.to(dark, { alpha: 1, duration: time.medium3, ease: ease.out }, 0.42);
  const rs = 900 / rayTex.width;
  set(ry.scale, { x: rs * 0.2, y: rs * 0.2 }, 0.5);
  tl.to(ry.scale, { x: rs, y: rs, duration: time.xlong2, ease: ease.pop }, 0.5);
  tl.to(ry, { alpha: 0.8, duration: time.xlong2, ease: ease.pop }, 0.5);
  tl.to(red, { alpha: 0.35, duration: time.xlong4 }, 0.5);
  // charge: the chest goes frantic, glints fly in, the camera leans in
  call(0.95, () => (rig.s.tense = true));
  glints.forEach((g) => {
    const a = Math.random() * 6.283, r = rnd(200, 370), d = 0.95 + Math.random() * 1.1, dur = 0.45 + Math.random() * 0.3;
    set(g, { x: X + Math.cos(a) * r, y: Y + Math.sin(a) * r, alpha: 0, rotation: 0 }, d);
    set(g.scale, { x: g.scale.x * 1.2, y: g.scale.y * 1.2 }, d);
    tl.to(g, { x: X, y: Y, alpha: 1, rotation: 200 * D2R, duration: dur, ease: ease.in }, d);
    tl.to(g.scale, { x: g.scale.x * 0.2, y: g.scale.y * 0.2, duration: dur, ease: ease.in }, d);
    tl.set(g, { alpha: 0 }, d + dur);
  });
  set(lite.scale, { x: 0.3 * 380 / lite.texture.width, y: 0.3 * 380 / lite.texture.height }, 0.95);
  const ls = (k: number) => ({ x: (k * 380) / lite.texture.width, y: (k * 380) / lite.texture.height });
  tl.to(lite.scale, { ...ls(0.8), duration: time.long1 }, 0.95);
  tl.to(lite, { alpha: 0.45, duration: time.long1 }, 0.95);
  tl.to(cam, { s: 1.09, duration: 1.8, ease: ease.in }, 0.95);
  // three hops
  [[1.05, 12], [1.42, 20], [1.79, 30]].forEach(([t0, h]) => {
    set(cw.scale, { x: 0.94, y: 1.08 }, t0);
    tl.to(cw, { y: cwY(gy - h), duration: time.short3, ease: ease.out }, t0);
    tl.to(cw, { y: cwY(gy), duration: time.short4, ease: ease.in }, t0 + 0.13);
    tl.to(cw.scale, { x: 1, y: 1, duration: time.short3 }, t0 + 0.12);
    set(cw.scale, { x: 1.1, y: 0.9 }, t0 + 0.28);
    tl.to(cw.scale, { x: 1, y: 1, duration: time.short4, ease: ease.out }, t0 + 0.29);
    call(t0 + 0.28, () => haptic("press"));
    set(lite, { alpha: 0.95 }, t0 + 0.05);
    tl.to(lite, { alpha: 0.45, duration: time.medium2 }, t0 + 0.06);
  });
  // rise, chatter, the padlock goes
  tl.to(cw, { y: cwY(gy - 34), duration: time.long3, ease: ease.out }, 2.16);
  tl.to(cw, { rotation: 3.5 * D2R, duration: 0.05, ease: ease.wave, yoyo: true, repeat: 11 }, 2.16);
  tl.to(shadow, { alpha: 0.5, duration: time.long3 }, 2.16);
  tl.to(shadow.scale, { x: shadow.scale.x * 0.55, y: shadow.scale.y * 0.55, duration: time.long3 }, 2.16);
  set(beams.scale, { x: (900 * 0.2) / beams.texture.width, y: (900 * 0.2) / beams.texture.height }, 2.16);
  tl.to(beams.scale, { x: 900 / beams.texture.width, y: 900 / beams.texture.height, duration: time.xlong1, ease: ease.in }, 2.16);
  tl.to(beams, { alpha: 0.95, rotation: 50 * D2R, duration: time.xlong1, ease: ease.in }, 2.16);
  tl.to(lite.scale, { ...ls(1.25), duration: time.xlong1, ease: ease.in }, 2.16);
  tl.to(lite, { alpha: 1, duration: time.xlong1, ease: ease.in }, 2.16);
  set(rig.s, { lock: 0.001 }, 2.42);
  tl.to(rig.s, { lock: 1, duration: time.xlong3, ease: ease.out }, 2.42);
  call(2.42, () => {
    haptic("press");
    sparks(fx, X, Y - 20, 6, 0.5);
  });
  // burst: the chest opens
  call(2.78, () => {
    rig.s.tense = false;
    rig.s.open = true;
    rig.s.born = 0;
    haptic("win");
    sparks(fx, X, Y, 28, 1.35);
  });
  set(cw, { rotation: 0 }, 2.78);
  set(flash, { alpha: 1 }, 2.78);
  tl.to(flash, { alpha: 0, duration: time.xlong3, ease: ease.out }, 2.78);
  const rr = (k: number) => k * 200 / ringA.texture.width;
  for (const [r, at, to] of [[ringA, 2.78, 5], [ringB, 2.92, 3.6]] as const) {
    set(r.scale, { x: rr(0.3), y: rr(0.3) }, at);
    set(r, { alpha: 1 }, at);
    tl.to(r.scale, { x: rr(to), y: rr(to), duration: time.xlong3, ease: ease.out }, at);
    tl.to(r, { alpha: 0, duration: time.xlong3, ease: ease.out }, at);
  }
  tl.to(pillar.scale, { x: pw * 1.5, duration: time.medium1, ease: ease.outStrong }, 2.78);
  tl.to(pillar.scale, { x: pw * 0.55, duration: time.xlong2, ease: ease.out }, 2.96);
  tl.to(pillar, { alpha: 0.5, duration: time.xlong2, ease: ease.out }, 2.96);
  set(pillar, { alpha: 1 }, 2.78);
  tl.to(cam, { s: 1, duration: time.xlong1, ease: ease.spring }, 2.78);
  set(shake, { x: 10, y: 0 }, 2.78);
  tl.to(shake, { x: 0, duration: time.long3, ease: ease.spring }, 2.78);
  tl.to(cw, { y: cwY(gy), duration: time.long3, ease: ease.bounce }, 2.8);
  set(cw.scale, { x: 1.2, y: 1.2 }, 2.8);
  tl.to(cw.scale, { x: 1, y: 1, duration: time.long3, ease: ease.spring }, 2.8);
  tl.to(shadow, { alpha: 1, duration: time.long1 }, 2.78);
  tl.to(shadow.scale, { x: 220 / shadow.texture.width, y: 40 / shadow.texture.height, duration: time.long1 }, 2.78);
  tl.to(beams.scale, { x: 1350 / beams.texture.width, y: 1350 / beams.texture.height, duration: 1.6, ease: ease.out }, 2.78);
  tl.to(beams, { alpha: 0.35, rotation: 140 * D2R, duration: 1.6, ease: ease.out }, 2.78);
  tl.to(ry, { alpha: 1, duration: time.medium3 }, 2.78);
  tl.to(lite.scale, { ...ls(1.7), duration: time.long3 }, 2.78);
  tl.to(lite, { alpha: 0.6, duration: time.long3 }, 2.78);
  call(2.9, () => fountain(fx, X, Y, 18, 1.15));
  call(3.08, () => sparks(fx, X, Y, 14, 1.6));
  // the cards leave the chest as a fan, the counter slams in
  run(() => deck.fanOut(tl, 2.98, X, Y, chestSize));
  set(counter, { alpha: 1 }, 3.45);
  call(3.45, () => slam(counter));
  call(3.75, () => {
    haptic("land");
    gsap.fromTo(counter.scale, { x: 1.18, y: 1.18 }, { x: 1, y: 1, duration: time.long1, ease: ease.spring });
  });
  // deal: the chest bows out, the cards gather
  call(4.3, () => {
    deck.deal();
    gsap.to(counter, { y: counter.y + 26, alpha: 0, duration: time.medium3, ease: ease.in });
    gsap.to(counter.scale, { x: 0.6, y: 0.6, duration: time.medium3, ease: ease.in });
    gsap.to(cw.scale, { x: 1.08, y: 0.9, duration: time.medium1, ease: ease.out, delay: 0.1 });
    gsap.to(cw, { y: cwY(H + 30 - chestSize / 2), rotation: 7 * D2R, duration: time.xlong1, ease: ease.windup, delay: 0.28, onComplete: () => void (cw.visible = false) });
    gsap.to(cw.scale, { x: 0.7, y: 0.7, duration: time.xlong1, ease: ease.windup, delay: 0.28 });
    gsap.to([shadow, beams, pillar, dust], { alpha: 0, duration: time.long1 });
    gsap.to(ry, { alpha: 0.5, duration: time.xlong1 });
    gsap.to(lite, { alpha: 0.3, y: FOC.y, duration: time.xlong4, ease: ease.inOut });
    gsap.to(lite.scale, { ...ls(1.5), duration: time.xlong4, ease: ease.inOut });
    gsap.to(veil, { alpha: 0.62, duration: time.long3, delay: 0.1 });
    const ks = (813 * deck.geo.face) / kray.texture.width;
    kray.scale.set((ks * 0.2) / 0.42);
    gsap.to(kray.scale, { x: ks, y: ks, duration: time.long3 + 0.2, ease: ease.pop, delay: 0.5 });
    gsap.to(kray, { alpha: 0.85, duration: time.long3 + 0.2, ease: ease.pop, delay: 0.5 });
  });

  // ---- the player's choices, then the summary ----
  await deck.finished;
  const result = await summary(env, deck, { veil, kray }, (fn) => void tickers.push(fn));

  // ---- clean up ----
  off();
  tl.kill();
  ctx.kill();
  killDeep(host, gsap);
  gsap.killTweensOf([cam, shake, rig.s]);
  host.removeChildren().forEach((c) => c.destroy({ children: true }));
  rayTex.destroy(true);
  return result;
}
