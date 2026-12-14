// The chest + video deck scene (old funnel/chest.html: opening.js, bow.js, deck.js, deck-end.js). The won videos come
// out of a chest, the player keeps or sells each card (a sold card is a key), a summary shows, a key is awarded.
// Opening timeline numbers are the old ones (seconds from the start); the camera is a scale + shake of `world`.
import gsap from "gsap";
import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { ease, palette, rgba, time } from "../../design/tokens";
import { chestLook } from "../../design/parts/chest";
import { onFrame } from "../../core/loop";
import { settings } from "../../core/quality";
import { haptic } from "../../core/telegram";
import { D2R } from "../../fx/curves";
import { Emitter, fountain, sparks } from "../../fx/particles";
import { beam, glow, rays, ring as ringTex } from "../../fx/textures";
import { deckChoices, last, saveDeckChoice } from "../../services/game";
import { dev } from "../../services/api";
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
  const S = L.roundRays.size, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  blit(c, "winrays", 0, 0, S, S);
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba("black", 1));
  g.addColorStop(L.roundRays.stop1, rgba("black", 1));
  g.addColorStop(L.roundRays.stop2, rgba("black", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  return new Texture({ source: new CanvasSource({ resource: cv }) });
}

const L = chestLook.layout, M = chestLook.motion, A = M.at;

const add = (s: Sprite, w: number, h = w): Sprite => {
  s.anchor.set(0.5);
  s.width = w;
  s.height = h;
  s.blendMode = "add";
  s.alpha = 0;
  return s;
};

/** `leave`: resolves when the player goes Back: the chest closes at once (choices made so far stay stored, the server
 *  still holds the deck, it opens again later); the result is then null. */
export async function openChest(host: Container, prize: Prize, size: { w: number; h: number }, leave: Promise<void> = new Promise(() => {}), found = true): Promise<SummaryResult | null> {
  const W = size.w, H = size.h, cx = W / 2, X = cx, Y = H / 2, chestSize = Math.min(L.chestMax, H * L.chestFrac);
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
  // demo ?cards=N: that many cards (old chest.html ?v=lll = three)
  const demoN = Number(dev("cards")) || prize.n;
  const items = play?.cards?.length ? play.cards : Array.from({ length: Math.max(1, demoN) }, (_, i) => ({ id: i + 1, name: tk("deck.video", { n: i + 1 }) }));
  const N = items.length;
  const playId = play?.cards?.length ? play.play_id : undefined;
  const deck = new Deck(env, items, (id, kind) => saveDeckChoice(playId, id, kind), deckChoices(playId), found);
  const FOC = deck.geo.foc;

  // ---- layers ----
  const dark = new Graphics().rect(-L.cover, -L.cover, L.cover * 2, L.cover * 2).fill({ color: palette.ink6, alpha: L.darkAlpha });
  dark.eventMode = "static";
  dark.alpha = 0;
  const red = add(new Sprite(glow()), L.red.w, L.red.h);
  red.tint = palette.red10;
  red.position.set(X, Y + L.red.dy);
  const rayTex = roundRays();
  const ry = add(new Sprite(rayTex), L.rays);
  ry.position.set(X, Y);
  const beams = add(new Sprite(rays("chest-beams", "gold3", L.beamsTex.alpha, L.beamsTex.n, L.beamsTex.rot, L.beamsTex.size)), L.rays);
  beams.position.set(X, Y);
  const lite = add(new Sprite(glow()), L.lite);
  lite.position.set(X, Y);
  const pillar = new Sprite(beam());
  pillar.anchor.set(0.5, 1);
  pillar.blendMode = "add";
  pillar.tint = palette.gold1;
  pillar.position.set(X, Y + L.pillar.dy);
  const pw = L.pillar.w / pillar.texture.width;
  pillar.scale.set(0, (Y + L.pillar.dy) / pillar.texture.height);
  const shadow = new Sprite(glow());
  shadow.anchor.set(0.5);
  shadow.tint = palette.ink6;
  shadow.width = L.shadow.w;
  shadow.height = L.shadow.h;
  shadow.position.set(X, Y + chestSize * L.shadow.dyK);
  shadow.alpha = 0;
  const dust = new Graphics().ellipse(0, 0, L.dust.rx, L.dust.ry).stroke({ color: palette.orange1, width: L.dust.stroke, alpha: L.dust.alpha });
  dust.position.set(X, Y + chestSize * L.dust.dyK);
  dust.alpha = 0;
  const ringA = add(new Sprite(ringTex()), L.ring);
  const ringB = add(new Sprite(ringTex()), L.ring);
  ringA.position.set(X, Y);
  ringB.position.set(X, Y);
  const rig = new ChestRig(chestSize);
  const cw = new Container({ label: "chestCw" });
  cw.addChild(rig);
  cw.pivot.set(0, rig.base);
  const cwY = (centre: number) => centre + rig.base;
  cw.position.set(X, cwY(chestSize * L.fallStartK));
  cw.rotation = L.fallRot * D2R;
  cw.scale.set(L.fallScale.x, L.fallScale.y);
  const veil = new Graphics().rect(-L.cover, -L.cover, L.cover * 2, L.cover * 2).fill({ color: palette.ink6, alpha: L.veilAlpha });
  veil.alpha = 0;
  const kray = add(new Sprite(rayTex), L.kray * deck.geo.face);
  kray.position.set(FOC.x, FOC.y);
  const counter = new Sticker({ text: tk("chest.count", { n: N }), style: "gold", tone: { size: L.counter.size }, fit: L.counter.fit, letters: true, hot: true });
  counter.position.set(X, Y + chestSize * L.counter.dyK + L.counter.dy);
  counter.alpha = 0;
  const glints: Sprite[] = [];
  const nGl = Math.max(L.glint.min, Math.round(L.glint.count * settings().particles));
  for (let i = 0; i < nGl; i++) {
    const g = pic("fx_glint", L.glint.size);
    g.blendMode = "add";
    g.alpha = 0;
    glints.push(g);
  }
  const flash = add(new Sprite(glow()), L.flash);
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
  tl.to(cw, { y: cwY(gy), rotation: M.fall.rot, duration: time.long1, ease: ease.in }, A.fall);
  set(shadow, { alpha: 0 }, A.fall);
  set(shadow.scale, { x: shadow.scale.x * M.shadowStartK, y: shadow.scale.y * M.shadowStartK }, A.shadowIn);
  tl.to(shadow, { alpha: 1, duration: time.long1, ease: ease.in }, A.shadowIn);
  tl.to(shadow.scale, { x: L.shadow.w / shadow.texture.width, y: L.shadow.h / shadow.texture.height, duration: time.long1, ease: ease.in }, A.shadowIn);
  // landing
  call(A.land, () => {
    haptic("land");
    fountain(fx, X, Y, M.landFountain.n, M.landFountain.k);
  });
  set(cw.scale, { x: M.landSquash.x, y: M.landSquash.y }, A.land);
  tl.to(cw.scale, { ...M.unit, duration: time.long3, ease: ease.spring }, A.land);
  set(dust.scale, { x: M.dustStart.x, y: M.dustStart.y }, A.land);
  tl.fromTo(dust, { alpha: M.dustFrom }, { alpha: 0, duration: time.xlong1, ease: ease.out, immediateRender: false }, A.land);
  tl.to(dust.scale, { x: M.dustEnd.x, y: M.dustEnd.y, duration: time.xlong1, ease: ease.out }, A.land);
  set(shake, { x: M.landShake.x, y: M.landShake.y }, A.land);
  tl.to(shake, { x: 0, y: 0, duration: M.landShakeTime, ease: ease.spring }, A.land);
  tl.to(dark, { alpha: 1, duration: time.medium3, ease: ease.out }, A.land);
  const rs = L.rays / rayTex.width;
  set(ry.scale, { x: rs * M.raysStartK, y: rs * M.raysStartK }, A.raysIn);
  tl.to(ry.scale, { x: rs, y: rs, duration: time.xlong2, ease: ease.pop }, A.raysIn);
  tl.to(ry, { alpha: M.raysAlpha, duration: time.xlong2, ease: ease.pop }, A.raysIn);
  tl.to(red, { alpha: M.redAlpha, duration: time.xlong4 }, A.raysIn);
  // charge: the chest goes frantic, glints fly in, the camera leans in
  call(A.charge, () => (rig.s.tense = true));
  glints.forEach((g) => {
    const a = Math.random() * M.glintTurn, r = rnd(M.glintMin, M.glintMax), d = A.glintBase + Math.random() * M.glintDelaySpan, dur = M.glintDurBase + Math.random() * M.glintDurSpan;
    set(g, { x: X + Math.cos(a) * r, y: Y + Math.sin(a) * r, alpha: 0, rotation: 0 }, d);
    set(g.scale, { x: g.scale.x * M.glintFrom, y: g.scale.y * M.glintFrom }, d);
    tl.to(g, { x: X, y: Y, alpha: 1, rotation: M.glintSpin * D2R, duration: dur, ease: ease.in }, d);
    tl.to(g.scale, { x: g.scale.x * M.glintTo, y: g.scale.y * M.glintTo, duration: dur, ease: ease.in }, d);
    tl.set(g, { alpha: 0 }, d + dur);
  });
  set(lite.scale, { x: M.liteStartK * L.lite / lite.texture.width, y: M.liteStartK * L.lite / lite.texture.height }, A.charge);
  const ls = (k: number) => ({ x: (k * L.lite) / lite.texture.width, y: (k * L.lite) / lite.texture.height });
  tl.to(lite.scale, { ...ls(M.liteChargeK), duration: time.long1 }, A.charge);
  tl.to(lite, { alpha: M.liteAlpha, duration: time.long1 }, A.charge);
  tl.to(cam, { s: M.camCharge.s, duration: M.camCharge.duration, ease: ease.in }, A.charge);
  // three hops
  M.hops.forEach(([t0, h]) => {
    set(cw.scale, { x: M.hopSquash.x, y: M.hopSquash.y }, t0);
    tl.to(cw, { y: cwY(gy - h), duration: time.short3, ease: ease.out }, t0);
    tl.to(cw, { y: cwY(gy), duration: time.short4, ease: ease.in }, t0 + A.hopGap);
    tl.to(cw.scale, { ...M.unit, duration: time.short3 }, t0 + A.hopScale);
    set(cw.scale, { x: M.hopLandSquash.x, y: M.hopLandSquash.y }, t0 + A.hopLand);
    tl.to(cw.scale, { ...M.unit, duration: time.short4, ease: ease.out }, t0 + A.hopSettle);
    call(t0 + A.hopLand, () => haptic("press"));
    set(lite, { alpha: M.hopLite }, t0 + A.hopFlash);
    tl.to(lite, { alpha: M.hopLiteFade, duration: time.medium2 }, t0 + A.hopFlashFade);
  });
  // rise, chatter, the padlock goes
  tl.to(cw, { y: cwY(gy - M.riseHeight), duration: time.long3, ease: ease.out }, A.rise);
  tl.to(cw, { rotation: M.chatter.rot * D2R, duration: M.chatter.duration, ease: ease.wave, yoyo: true, repeat: M.chatter.repeat }, A.rise);
  tl.to(shadow, { alpha: M.shadowRise, duration: time.long3 }, A.rise);
  tl.to(shadow.scale, { x: shadow.scale.x * M.shadowRiseK, y: shadow.scale.y * M.shadowRiseK, duration: time.long3 }, A.rise);
  set(beams.scale, { x: (L.rays * M.beamsStartK) / beams.texture.width, y: (L.rays * M.beamsStartK) / beams.texture.height }, A.rise);
  tl.to(beams.scale, { x: L.rays / beams.texture.width, y: L.rays / beams.texture.height, duration: time.xlong1, ease: ease.in }, A.rise);
  tl.to(beams, { alpha: M.beamsAlpha, rotation: M.beamsTurn * D2R, duration: time.xlong1, ease: ease.in }, A.rise);
  tl.to(lite.scale, { ...ls(M.liteRiseK), duration: time.xlong1, ease: ease.in }, A.rise);
  tl.to(lite, { alpha: 1, duration: time.xlong1, ease: ease.in }, A.rise);
  set(rig.s, { lock: M.lockStart }, A.lock);
  tl.to(rig.s, { lock: 1, duration: time.xlong3, ease: ease.out }, A.lock);
  call(A.lock, () => {
    haptic("press");
    sparks(fx, X, Y + M.burstSparksSmall.dy, M.burstSparksSmall.n, M.burstSparksSmall.k);
  });
  // burst: the chest opens
  call(A.burst, () => {
    rig.s.tense = false;
    rig.s.open = true;
    rig.s.born = 0;
    haptic("win");
    sparks(fx, X, Y, M.burstSparksBig.n, M.burstSparksBig.k);
  });
  set(cw, { rotation: 0 }, A.burst);
  set(flash, { alpha: 1 }, A.burst);
  tl.to(flash, { alpha: 0, duration: time.xlong3, ease: ease.out }, A.burst);
  const rr = (k: number) => k * L.ring / ringA.texture.width;
  for (const [r, at, to] of [[ringA, A.burst, M.ringA.to], [ringB, A.ringB, M.ringB.to]] as const) {
    set(r.scale, { x: rr(M.ringStartK), y: rr(M.ringStartK) }, at);
    set(r, { alpha: 1 }, at);
    tl.to(r.scale, { x: rr(to), y: rr(to), duration: time.xlong3, ease: ease.out }, at);
    tl.to(r, { alpha: 0, duration: time.xlong3, ease: ease.out }, at);
  }
  tl.to(pillar.scale, { x: pw * M.pillarGrow, duration: time.medium1, ease: ease.outStrong }, A.burst);
  tl.to(pillar.scale, { x: pw * M.pillarShrink, duration: time.xlong2, ease: ease.out }, A.pillarFade);
  tl.to(pillar, { alpha: M.pillarAlpha, duration: time.xlong2, ease: ease.out }, A.pillarFade);
  set(pillar, { alpha: 1 }, A.burst);
  tl.to(cam, { s: 1, duration: time.xlong1, ease: ease.spring }, A.burst);
  set(shake, { x: M.burstShake.x, y: M.burstShake.y }, A.burst);
  tl.to(shake, { x: 0, duration: time.long3, ease: ease.spring }, A.burst);
  tl.to(cw, { y: cwY(gy), duration: time.long3, ease: ease.bounce }, A.chestBounce);
  set(cw.scale, { x: M.bounceSquash.x, y: M.bounceSquash.y }, A.chestBounce);
  tl.to(cw.scale, { ...M.unit, duration: time.long3, ease: ease.spring }, A.chestBounce);
  tl.to(shadow, { alpha: 1, duration: time.long1 }, A.burst);
  tl.to(shadow.scale, { x: L.shadow.w / shadow.texture.width, y: L.shadow.h / shadow.texture.height, duration: time.long1 }, A.burst);
  tl.to(beams.scale, { x: M.beamsBurst.size / beams.texture.width, y: M.beamsBurst.size / beams.texture.height, duration: M.beamsBurst.duration, ease: ease.out }, A.burst);
  tl.to(beams, { alpha: M.beamsBurst.alpha, rotation: M.beamsBurst.turn * D2R, duration: M.beamsBurst.duration, ease: ease.out }, A.burst);
  tl.to(ry, { alpha: 1, duration: time.medium3 }, A.burst);
  tl.to(lite.scale, { ...ls(M.liteBurstK), duration: time.long3 }, A.burst);
  tl.to(lite, { alpha: M.liteBurstAlpha, duration: time.long3 }, A.burst);
  call(A.fountain, () => fountain(fx, X, Y, M.fountainBurst.n, M.fountainBurst.k));
  call(A.burstSparks, () => sparks(fx, X, Y, M.sparksBurst.n, M.sparksBurst.k));
  // the cards leave the chest as a fan, the counter slams in
  run(() => deck.fanOut(tl, A.fan, X, Y, chestSize));
  set(counter, { alpha: 1 }, A.counterIn);
  call(A.counterIn, () => slam(counter));
  call(A.counterSettle, () => {
    haptic("land");
    gsap.fromTo(counter.scale, { x: M.counterSettleFrom.x, y: M.counterSettleFrom.y }, { ...M.unit, duration: time.long1, ease: ease.spring });
  });
  // deal: the chest bows out, the cards gather
  call(A.deal, () => {
    const D = M.dealChest;
    deck.deal();
    gsap.to(counter, { y: counter.y + M.dealCounter.dy, alpha: 0, duration: time.medium3, ease: ease.in });
    gsap.to(counter.scale, { x: M.dealCounter.scale, y: M.dealCounter.scale, duration: time.medium3, ease: ease.in });
    gsap.to(cw.scale, { x: D.squash.x, y: D.squash.y, duration: time.medium1, ease: ease.out, delay: D.squashDelay });
    gsap.to(cw, { y: cwY(H + D.outY - chestSize / 2), rotation: D.rot * D2R, duration: time.xlong1, ease: ease.windup, delay: D.outDelay, onComplete: () => void (cw.visible = false) });
    gsap.to(cw.scale, { x: D.outScale, y: D.outScale, duration: time.xlong1, ease: ease.windup, delay: D.outDelay });
    gsap.to([shadow, beams, pillar, dust], { alpha: 0, duration: time.long1 });
    gsap.to(ry, { alpha: M.dealRays, duration: time.xlong1 });
    gsap.to(lite, { alpha: M.dealLite.alpha, y: FOC.y, duration: time.xlong4, ease: ease.inOut });
    gsap.to(lite.scale, { ...ls(M.dealLite.k), duration: time.xlong4, ease: ease.inOut });
    gsap.to(veil, { alpha: M.dealVeil.alpha, duration: time.long3, delay: M.dealVeil.delay });
    const K = M.dealKray, ks = (L.kray * deck.geo.face) / kray.texture.width;
    kray.scale.set((ks * K.startK) / K.startDiv);
    gsap.to(kray.scale, { x: ks, y: ks, duration: time.long3 + K.slack, ease: ease.pop, delay: K.delay });
    gsap.to(kray, { alpha: K.alpha, duration: time.long3 + K.slack, ease: ease.pop, delay: K.delay });
  });

  // ---- the player's choices, then the summary ----
  const left = leave.then(() => null);
  const dealt = await Promise.race([deck.finished.then(() => true), left]);
  const result = dealt ? await Promise.race([summary(env, deck, { veil, kray }, (fn) => void tickers.push(fn)), left]) : null;

  // ---- clean up ----
  off();
  tl.kill();
  ctx.kill();
  killDeep(host, gsap);
  gsap.killTweensOf([cam, shake, rig.s]);
  host.removeChildren().forEach((c) => c.destroy({ children: true, context: true }));
  rayTex.destroy(true);
  return result;
}
