// The chest + video deck scene (old funnel/chest.html: opening.js, bow.js, deck.js, deck-end.js). The won videos come
// out, the player keeps or sells each card (a sold card is a key), a summary shows.
// How the videos come out depends on how many (owner 2026-12-14):
//   one video     — a golden clapper drops in, claps and shrinks into the card (~1.3 s), no chest;
//   two to four   — a flash of light, the cards fan out of it and gather, no chest;
//   five and more — the chest falls and waits for a tap (only a tap opens it: owner 2026-12-19), then opens in one
//                   smooth motion; ten and more come out in two waves.
// The camera is a scale + shake of `world`.
import gsap from "gsap";
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { ease, palette, rgba, time } from "../../design/tokens";
import { chestLook } from "../../design/parts/chest";
import { deckLook } from "../../design/parts/deck";
import type { Step } from "../../core/ahead";
import { warm } from "../../core/assets";
import { onFrame, setWaiting } from "../../core/loop";
import { settings } from "../../core/quality";
import { studio } from "../../design/parts/studio";
import { accent, award, cue, musicUnder } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { stopTweens } from "../../core/tweens";
import { D2R } from "../../fx/curves";
import { Emitter, fountain, sparks } from "../../fx/particles";
import { beam, glow, rays, ring as ringTex } from "../../fx/textures";
import { deckChoices, inPractice, last, practiceCards, saveDeckChoice } from "../../services/game";
import { dev } from "../../services/api";
import { blit, Painter } from "../../ui/pixi/painter";
import { skipWhenClear } from "../../ui/pixi/clear";
import { pic } from "../../ui/pixi/kit";
import { hintPlate } from "../../ui/pixi/hintPlate";
import { Sticker } from "../../ui/pixi/sticker";
import { slam } from "../../ui/pixi/letters";
import { drawRig, rigBox } from "../wheel/rigs";
import { killDeep, rnd, tk, type Env } from "./common";
import { Deck, deckAhead } from "./deck";
import { ChestRig } from "./rig";
import { summary, type SummaryResult } from "./summary";
import { dropPieces, piecesOf } from "./peek";
import { canvasSource } from "../../ui/pixi/canvasSource";

/** the winrays picture with soft round edges (the light behind the chest) */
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
  return new Texture({ source: canvasSource(cv) });
}

const L = chestLook.layout, M = chestLook.motion, A = M.at, O = M.open, DM = deckLook.motion;

const add = (s: Sprite, w: number, h = w): Sprite => {
  s.anchor.set(0.5);
  s.width = w;
  s.height = h;
  s.blendMode = "add";
  s.alpha = 0;
  return s;
};

/** What the chest ends with: the summary's result (null when the player went Back) and `dispose`, which takes the chest down
 *  (its tweens, its pictures). It has run already unless the player chose «В КОМНАТУ»: the summary then stays on the screen
 *  under the blue that carries him on, and the caller disposes once that blue covers the screen (owner 2026-12-15: the
 *  summary vanished at once and the blue grew over an empty background). */
export interface ChestEnd { result: SummaryResult | null; dispose(): void }

/** `leave`: resolves when the player goes Back: the chest closes at once (choices made so far stay stored, the server
 *  still holds the deck, it opens again later); the result is then null. */
const chestSide = (h: number): number => Math.min(L.chestMax, h * L.chestFrac);
const beamsTex = (): Texture => rays("chest-beams", "gold3", L.beamsTex.alpha, L.beamsTex.n, L.beamsTex.rot, L.beamsTex.size);
/** What the chest for `n` videos on a w × h stage is made of, one piece a step (deck.ts deckAhead) */
export function chestAhead(n: number, w: number, h: number): Step[] {
  const rig = n < deckLook.motion.fan.max ? [] : [() => new ChestRig(chestSide(h)).destroy({ children: true })];
  return [() => void beamsTex(), ...rig, ...deckAhead(w, h)];
}

export async function openChest(host: Container, prize: Prize, size: { w: number; h: number }, leave: Promise<void> = new Promise(() => {})): Promise<ChestEnd> {
  const W = size.w, H = size.h, cx = W / 2, X = cx, Y = H / 2, chestSize = chestSide(H);
  const ctx = gsap.context(() => undefined);
  const run = <T,>(fn: () => T): T => {
    let r!: T;
    ctx.add(() => void (r = fn()));
    return r;
  };
  const world = new Container({ label: "chestWorld" }), ui = new Container({ label: "chestUi" }), fx = new Emitter();
  const env: Env = { w: W, h: H, cx, world, ui, fx, run, ctx };

  // ---- the cards: the held play's, or demo ones ----
  const play = inPractice() ? null : last();
  // demo ?cards=N: that many cards (old chest.html ?v=lll = three)
  const demoN = Number(dev("cards")) || prize.n;
  const items = play?.cards?.length ? play.cards : practiceCards(Math.max(1, prize.n)) ?? Array.from({ length: Math.max(1, demoN) }, (_, i) => ({ id: i + 1, name: tk("deck.video", { n: i + 1 }), peek: null }));
  const N = items.length;
  const playId = play?.cards?.length ? play.play_id : undefined;
  const deck = new Deck(env, items, (id, kind) => saveDeckChoice(playId, id, kind), deckChoices(playId));
  const tier = N === 1 ? "clapper" : N < deckLook.motion.fan.max ? "fan" : "chest";
  // the blurred preview: the video's piece, as it comes (none: the card as it always was). Only for one video: two and
  // more are shown without it (owner 2026-12-19)
  void piecesOf(N === 1 ? items.map((i) => i.peek) : []).then((ps) => {
    deck.peek = ps.some(Boolean);
    ps.forEach((p, i) => deck.cards[i]?.setPiece(p));
  });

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
  const beams = add(new Sprite(beamsTex()), L.rays);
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
  const veil = new Graphics().rect(-L.cover, -L.cover, L.cover * 2, L.cover * 2).fill({ color: palette.ink6, alpha: L.veilAlpha });
  veil.alpha = 0;
  const flash = add(new Sprite(glow()), L.flash);
  flash.tint = palette.gold1;
  world.pivot.set(X, Y);
  world.addChild(red, ry, beams, lite, pillar, shadow, dust, ringA, ringB);
  ui.addChild(deck.pui, deck.buttons);
  host.addChild(dark, world, ui, fx, flash);
  // the big layers of light and shade stand clear most of the scene: not drawn then (ui/pixi/clear.ts). Their pictures go
  // to the GPU now, as their first draw sent them, not in the frame they light up. Not `dark`: it takes the tap
  warm([red, ry, beams, lite, pillar, shadow, ringA, ringB, flash].map((s) => s.texture.source));
  for (const c of [red, ry, beams, lite, pillar, shadow, dust, ringA, ringB, veil, flash]) skipWhenClear(c);

  // ---- the frame loop ----
  const cam = { s: 1 }, shake = { x: 0, y: 0 };
  const tickers: ((t: number, dt: number, now: number) => void)[] = [];
  const off = onFrame((dt, now) => {
    const t = now / 1000;
    deck.update(t);
    fx.step(dt);
    ry.rotation += (dt / 1000 / time.turn3) * Math.PI * 2;
    world.position.set(X + shake.x, Y + shake.y);
    world.scale.set(cam.s);
    for (const f of tickers) f(t, dt, now);
  });
  const tl = run(() => gsap.timeline());
  const call = (at: number, fn: () => void, on = tl) => on.add(() => run(fn), at);
  const rs = L.rays / rayTex.width;

  /** the deal: the light goes down, the veil comes, the stage and the cards come in */
  let dealtOut = false;
  const dealOut = () => {
    // once: the timeline may call it on two frames running, and the deck then stood on two pairs of buttons
    if (dealtOut) return;
    dealtOut = true;
    deck.deal();
    gsap.to([shadow, beams, pillar, dust], { alpha: 0, duration: time.long1 });
    gsap.to(ry, { alpha: M.dealRays, duration: time.xlong1 });
    gsap.to(lite, { alpha: M.dealLite.alpha, y: deck.geo.foc.y, duration: time.xlong4, ease: ease.inOut });
    gsap.to(veil, { alpha: M.dealVeil.alpha, duration: time.long3, delay: M.dealVeil.delay });
  };
  // the veil, the stage and the cards above the opening's light
  world.addChild(veil, deck.scenery.back, deck.scenery.floor, deck.fan);

  if (tier === "chest") await chestOpening();
  else if (tier === "fan") miniFan();
  else clapperReveal();

  /** five and more: the chest falls, waits for a tap, opens in one smooth motion */
  async function chestOpening(): Promise<void> {
    const rig = new ChestRig(chestSize);
    const cw = new Container({ label: "chestCw" });
    cw.addChild(rig);
    cw.pivot.set(0, rig.base);
    const cwY = (centre: number) => centre + rig.base;
    cw.position.set(X, cwY(chestSize * L.fallStartK));
    cw.rotation = L.fallRot * D2R;
    cw.scale.set(L.fallScale.x, L.fallScale.y);
    const counter = new Sticker({ text: tk("chest.count", { n: N }), role: "win", fit: L.counter.fit, letters: true, hot: true });
    counter.position.set(X, Y + chestSize * L.counter.dyK + L.counter.dy);
    counter.alpha = 0;
    const tap = new Container({ label: "tapHint" });
    hintPlate(tap, tk("chest.tapToOpen"));
    tap.position.set(X, Y + chestSize * L.tap.dyK + L.tap.dy);
    tap.alpha = 0;
    const glints: Sprite[] = [];
    const nGl = Math.max(L.glint.min, Math.round(L.glint.count * settings().particles));
    for (let i = 0; i < nGl; i++) {
      const g = pic("fx_glint", L.glint.size);
      g.blendMode = "add";
      g.alpha = 0;
      glints.push(g);
    }
    world.addChildAt(cw, world.getChildIndex(veil));
    world.addChild(counter, tap, ...glints);
    tickers.push((_t, dt, now) => rig.update(dt, now));
    const set = (o: object, v: gsap.TweenVars, at: number, on = tl) => on.set(o, v, at);
    const gy = Y;
    // fall
    tl.to(cw, { y: cwY(gy), rotation: M.fall.rot, duration: time.long1, ease: ease.in }, A.fall);
    set(shadow, { alpha: 0 }, A.fall);
    set(shadow.scale, { x: shadow.scale.x * M.shadowStartK, y: shadow.scale.y * M.shadowStartK }, A.shadowIn);
    tl.to(shadow, { alpha: 1, duration: time.long1, ease: ease.in }, A.shadowIn);
    tl.to(shadow.scale, { x: L.shadow.w / shadow.texture.width, y: L.shadow.h / shadow.texture.height, duration: time.long1, ease: ease.in }, A.shadowIn);
    // landing
    cue(tl, "chestLand", A.land);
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
    set(ry.scale, { x: rs * M.raysStartK, y: rs * M.raysStartK }, A.raysIn);
    tl.to(ry.scale, { x: rs, y: rs, duration: time.xlong2, ease: ease.pop }, A.raysIn);
    tl.to(ry, { alpha: M.raysAlpha, duration: time.xlong2, ease: ease.pop }, A.raysIn);
    tl.to(red, { alpha: M.redAlpha, duration: time.xlong4 }, A.raysIn);
    // it waits: «Нажми, чтобы открыть» pulses under it
    const WT = M.wait;
    tl.fromTo(tap, { alpha: 0, y: tap.y + WT.tapRise }, { alpha: 1, y: tap.y, duration: time.long1, ease: ease.pop, immediateRender: false }, A.tapIn);
    const pulse = run(() => gsap.to(tap.scale, { x: WT.pulse, y: WT.pulse, duration: WT.pulseT, ease: ease.wave, yoyo: true, repeat: -1, delay: A.tapIn }));

    // once it has landed only a tap opens it (or Back closes the chest); it never opens by itself (owner 2026-12-19)
    let tapped!: () => void;
    const tapP = new Promise<void>((r) => (tapped = r));
    call(A.tapIn, () => void dark.on("pointerdown", () => tapped()));
    // while it waits, only its own loops move (the rest are tweens, or the landing's coins): the pace may rest
    const stopWaiting = setWaiting(() => fx.count === 0);
    await Promise.race([tapP, leave]);
    stopWaiting();
    dark.removeAllListeners();
    run(() => gsap.to(tap, { alpha: 0, duration: time.medium1, onComplete: () => void pulse.kill() }));

    const op = run(() => gsap.timeline());
    // charge: the chest tenses, rises, glints fly in, the camera leans in
    call(O.charge, () => {
      musicUnder("still");
      rig.s.tense = true;
      accent("wood");
      haptic("press");
    }, op);
    op.to(cw, { y: cwY(gy - M.riseHeight), rotation: 0, duration: time.long3, ease: ease.out }, O.charge);
    op.to(cw.scale, { ...M.unit, duration: time.medium1 }, O.charge);
    op.to(shadow, { alpha: M.shadowRise, duration: time.long3 }, O.charge);
    op.to(shadow.scale, { x: (L.shadow.w / shadow.texture.width) * M.shadowRiseK, y: (L.shadow.h / shadow.texture.height) * M.shadowRiseK, duration: time.long3 }, O.charge);
    glints.forEach((g) => {
      const a = Math.random() * M.glintTurn, r = rnd(M.glintMin, M.glintMax), d = O.glintBase + Math.random() * M.glintDelaySpan, dur = M.glintDurBase + Math.random() * M.glintDurSpan;
      set(g, { x: X + Math.cos(a) * r, y: Y + Math.sin(a) * r, alpha: 0, rotation: 0 }, d, op);
      set(g.scale, { x: g.scale.x * M.glintFrom, y: g.scale.y * M.glintFrom }, d, op);
      op.to(g, { x: X, y: Y, alpha: 1, rotation: M.glintSpin * D2R, duration: dur, ease: ease.in }, d);
      op.to(g.scale, { x: g.scale.x * M.glintTo, y: g.scale.y * M.glintTo, duration: dur, ease: ease.in }, d);
      op.set(g, { alpha: 0 }, d + dur);
    });
    const ls = (k: number) => ({ x: (k * L.lite) / lite.texture.width, y: (k * L.lite) / lite.texture.height });
    set(lite.scale, ls(M.liteStartK), O.charge, op);
    op.to(lite.scale, { ...ls(M.liteRiseK), duration: time.long3, ease: ease.in }, O.charge);
    op.to(lite, { alpha: 1, duration: time.long3, ease: ease.in }, O.charge);
    op.to(cam, { s: M.camCharge.s, duration: M.camCharge.duration, ease: ease.inOut }, O.charge);
    set(beams.scale, { x: (L.rays * M.beamsStartK) / beams.texture.width, y: (L.rays * M.beamsStartK) / beams.texture.height }, O.charge, op);
    op.to(beams.scale, { x: L.rays / beams.texture.width, y: L.rays / beams.texture.height, duration: time.long3, ease: ease.in }, O.charge);
    op.to(beams, { alpha: M.beamsAlpha, rotation: M.beamsTurn * D2R, duration: time.long3, ease: ease.in }, O.charge);
    // the padlock goes
    set(rig.s, { lock: M.lockStart }, O.lock, op);
    op.to(rig.s, { lock: 1, duration: time.xlong3, ease: ease.out }, O.lock);
    cue(op, "stamp", O.lock, M.lockSound);
    cue(op, "hinge", O.lock, studio.chest.hinge, studio.chest.speed);
    call(O.lock, () => sparks(fx, X, Y + M.burstSparksSmall.dy, M.burstSparksSmall.n, M.burstSparksSmall.k), op);
    // burst: the chest opens
    cue(op, "chest", O.burst);
    call(O.burst, () => {
      musicUnder("show");
      rig.s.tense = false;
      rig.s.open = true;
      rig.s.born = 0;
      award(0, prize.rarity, items.length);
      haptic("win");
      sparks(fx, X, Y, M.burstSparksBig.n, M.burstSparksBig.k);
    }, op);
    set(flash, { alpha: 1 }, O.burst, op);
    op.to(flash, { alpha: 0, duration: time.xlong3, ease: ease.out }, O.burst);
    const rr = (k: number) => k * L.ring / ringA.texture.width;
    for (const [r, at, to] of [[ringA, O.burst, M.ringA.to], [ringB, O.ringB, M.ringB.to]] as const) {
      set(r.scale, { x: rr(M.ringStartK), y: rr(M.ringStartK) }, at, op);
      set(r, { alpha: 1 }, at, op);
      op.to(r.scale, { x: rr(to), y: rr(to), duration: time.xlong3, ease: ease.out }, at);
      op.to(r, { alpha: 0, duration: time.xlong3, ease: ease.out }, at);
    }
    op.to(pillar.scale, { x: pw * M.pillarGrow, duration: time.medium1, ease: ease.outStrong }, O.burst);
    op.to(pillar.scale, { x: pw * M.pillarShrink, duration: time.xlong2, ease: ease.out }, O.pillarFade);
    op.to(pillar, { alpha: M.pillarAlpha, duration: time.xlong2, ease: ease.out }, O.pillarFade);
    set(pillar, { alpha: 1 }, O.burst, op);
    op.to(cam, { s: 1, duration: time.xlong1, ease: ease.spring }, O.burst);
    set(shake, { x: M.burstShake.x, y: M.burstShake.y }, O.burst, op);
    op.to(shake, { x: 0, duration: time.long3, ease: ease.spring }, O.burst);
    op.to(cw, { y: cwY(gy), duration: time.long3, ease: ease.bounce }, O.chestBounce);
    set(cw.scale, { x: M.bounceSquash.x, y: M.bounceSquash.y }, O.chestBounce, op);
    op.to(cw.scale, { ...M.unit, duration: time.long3, ease: ease.spring }, O.chestBounce);
    op.to(shadow, { alpha: 1, duration: time.long1 }, O.burst);
    op.to(shadow.scale, { x: L.shadow.w / shadow.texture.width, y: L.shadow.h / shadow.texture.height, duration: time.long1 }, O.burst);
    op.to(beams.scale, { x: M.beamsBurst.size / beams.texture.width, y: M.beamsBurst.size / beams.texture.height, duration: M.beamsBurst.duration, ease: ease.out }, O.burst);
    op.to(beams, { alpha: M.beamsBurst.alpha, rotation: M.beamsBurst.turn * D2R, duration: M.beamsBurst.duration, ease: ease.out }, O.burst);
    op.to(ry, { alpha: 1, duration: time.medium3 }, O.burst);
    op.to(lite.scale, { ...ls(M.liteBurstK), duration: time.long3 }, O.burst);
    op.to(lite, { alpha: M.liteBurstAlpha, duration: time.long3 }, O.burst);
    call(O.fountain, () => fountain(fx, X, Y, M.fountainBurst.n, M.fountainBurst.k), op);
    call(O.burstSparks, () => sparks(fx, X, Y, M.sparksBurst.n, M.sparksBurst.k), op);
    // the cards leave the chest as a fan (ten and more: a second wave), the counter slams in
    const waves = N > DM.fan.max ? 2 : 1, late = (waves - 1) * O.wave2;
    run(() => deck.fanOut(op, O.fan, X, Y, chestSize));
    if (waves > 1) {
      run(() => deck.fanOut(op, O.fan + O.wave2, X, Y, chestSize, DM.fan.max));
      cue(op, "salvo", O.fan + O.wave2);
      call(O.fan + O.wave2, () => {
        haptic("win");
        fountain(fx, X, Y, M.fountainBurst.n, M.fountainBurst.k);
      }, op);
    }
    set(counter, { alpha: 1 }, O.counterIn + late, op);
    call(O.counterIn + late, () => slam(counter), op);
    cue(op, "slam", O.counterSettle + late, M.counterSound);
    call(O.counterSettle + late, () => {
      haptic("land");
      gsap.fromTo(counter.scale, { x: M.counterSettleFrom.x, y: M.counterSettleFrom.y }, { ...M.unit, duration: time.long1, ease: ease.spring });
    }, op);
    // deal: the chest bows out, the cards gather
    call(O.deal + late, () => {
      const D = M.dealChest;
      musicUnder("room");
      dealOut();
      gsap.to(counter, { y: counter.y + M.dealCounter.dy, alpha: 0, duration: time.medium3, ease: ease.in });
      gsap.to(counter.scale, { x: M.dealCounter.scale, y: M.dealCounter.scale, duration: time.medium3, ease: ease.in });
      gsap.to(cw.scale, { x: D.squash.x, y: D.squash.y, duration: time.medium1, ease: ease.out, delay: D.squashDelay });
      gsap.to(cw, { y: cwY(H + D.outY - chestSize / 2), rotation: D.rot * D2R, duration: time.xlong1, ease: ease.windup, delay: D.outDelay, onComplete: () => void (cw.visible = false) });
      gsap.to(cw.scale, { x: D.outScale, y: D.outScale, duration: time.xlong1, ease: ease.windup, delay: D.outDelay });
    }, op);
  }

  /** two to four: a flash of light, the cards fan out of it, then gather */
  function miniFan(): void {
    const F = DM.miniFan, rr = (k: number) => (k * L.ring) / ringA.texture.width;
    tl.to(dark, { alpha: 1, duration: time.medium3, ease: ease.out }, 0);
    tl.set(ry.scale, { x: rs * M.raysStartK, y: rs * M.raysStartK }, 0);
    tl.to(ry.scale, { x: rs, y: rs, duration: time.xlong2, ease: ease.pop }, 0);
    tl.to(ry, { alpha: M.raysAlpha, duration: time.xlong2, ease: ease.pop }, 0);
    tl.set(ringA.scale, { x: rr(M.ringStartK), y: rr(M.ringStartK) }, 0);
    tl.set(ringA, { alpha: 1 }, 0);
    tl.to(ringA.scale, { x: rr(F.ring), y: rr(F.ring), duration: F.ringT, ease: ease.out }, 0);
    tl.to(ringA, { alpha: 0, duration: F.ringT, ease: ease.out }, 0);
    tl.set(flash, { alpha: 1 }, 0);
    tl.to(flash, { alpha: 0, duration: time.xlong3, ease: ease.out }, 0);
    cue(tl, "reveal", 0);
    call(0, () => {
      haptic("win");
      sparks(fx, X, Y, F.sparks.n, F.sparks.k);
    });
    run(() => deck.fanOut(tl, F.fanAt, X, Y, F.size));
    call(F.dealAt, dealOut);
  }

  /** one video: a golden clapper drops in, claps, and shrinks into the card */
  function clapperReveal(): void {
    const C = DM.clapper, box = rigBox("clapper"), k = C.size / Math.max(box.w, box.h);
    const holder = new Container({ label: "clapper" }), n = new Container(), g = new Container(), paint = new Painter(n, g);
    holder.addChild(n, g);
    holder.position.set(X, Y + C.dy);
    holder.scale.set(k * C.from);
    world.addChild(holder);
    let t0 = -1;
    tickers.push((t) => {
      if (!holder.visible) return;
      if (t0 < 0) t0 = t;
      paint.begin();
      paint.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
      drawRig(paint, "clapper", t - t0, 1, t);
      paint.end();
    });
    tl.to(dark, { alpha: 1, duration: time.medium3, ease: ease.out }, 0);
    tl.set(ry.scale, { x: rs * M.raysStartK, y: rs * M.raysStartK }, 0);
    tl.to(ry.scale, { x: rs, y: rs, duration: time.xlong2, ease: ease.pop }, 0);
    tl.to(ry, { alpha: M.raysAlpha, duration: time.xlong2, ease: ease.pop }, 0);
    tl.to(holder.scale, { x: k, y: k, duration: C.popT, ease: ease.popStrong }, 0);
    cue(tl, "reveal", C.clapAt);
    call(C.clapAt, () => {
      haptic("win");
      sparks(fx, X, Y + C.dy, C.sparks.n, C.sparks.k);
    });
    tl.set(flash, { alpha: 1 }, C.clapAt);
    tl.to(flash, { alpha: 0, duration: time.xlong3, ease: ease.out }, C.clapAt);
    tl.to(holder.scale, { x: k * C.from, y: k * C.from, duration: C.shrinkT, ease: ease.in }, C.shrinkAt);
    tl.to(holder, { alpha: 0, duration: C.shrinkT, ease: ease.in, onComplete: () => void (holder.visible = false) }, C.shrinkAt);
    call(C.dealAt, dealOut);
  }

  // ---- the player's choices, then the summary ----
  const stopResting = setWaiting(() => deck.still && fx.count === 0);
  const dealt = await Promise.race([deck.finished.then(() => true), leave.then(() => false)]);
  const result = dealt ? await summary(env, deck, (fn) => void tickers.push(fn), leave) : null;

  // ---- clean up (the way into the room waits: its summary stays on the screen under the blue) ----
  let gone = false;
  const dispose = (): void => {
    if (gone) return;
    gone = true;
    stopResting();
    off();
    tl.kill();
    ctx.kill();
    killDeep(host, gsap);
    stopTweens(cam, shake);
    host.removeChildren().forEach((c) => c.destroy({ children: true, context: true }));
    rayTex.destroy(true);
    dropPieces();
  };
  if (!result?.room) dispose();
  return { result, dispose };
}
