// THE FIRST KEY: the player has sold a video for the first time and goes «В КОМНАТУ», knowing nothing of the room yet
// (design/parts/portal.ts `firstKey` holds every number). One scene, one way:
// 1. the night comes down whole over the summary (which is taken down under it); the key flies up out of its medal,
//    turning, and comes together as it lands (it is drawn in parts, design/art.ts `key_*`: its shaft slides out, the
//    stone drops into its socket with a flash, the ruby pops into the collar); it stands whole on the screen in its
//    own light (a glow, two slow fans of rays, stars twinkling round it); «СЕКРЕТНАЯ КОМНАТА» lands over it;
// 2. the key grows small and steps aside, and the door of the way in (the one the home opens) rises
//    out of the dark in the open; the key flies into its lock;
// 3. from there it is the door's own ceremony (fx/portal.ts `ceremony`): the turn, the click, the rubies, the leaves,
//    the dive, the blue, the room.
// Nothing here is built or allocated in a frame: the loop only moves what the scene made at its start.
import { Container, Rectangle, Sprite } from "pixi.js";
import { acquire, tex } from "../core/assets";
import type { Layout } from "../core/layout";
import { cue, hurryShow } from "../core/sound";
import { haptic } from "../core/telegram";
import { portalLook } from "../design/parts/portal";
import { palette } from "../design/tokens";
import { t as tr } from "../services/i18n";
import { Sticker } from "../ui/pixi/sticker";
import { D2R, TAU } from "./curves";
import { sparks } from "./particles";
import { BUNDLE, ceremony, DoorTrip, Run, type Way } from "./portal";
import { glow, rays as raysTex } from "./textures";

const F = portalLook.firstKey;
const BOW = portalLook.enter.key.bow;
const DOOR = portalLook.door;

/** one star of the night: its sprite, how fast it twinkles, where in its twinkle it starts */
interface Twinkle { s: Sprite; rate: number; phase: number }

/** The door's trip with the standing key's own light. */
class KeyTrip extends DoorTrip {
  glow = new Sprite(glow());
  fans: Sprite[] = [];
  glint = new Sprite(tex("fx_glint"));
  /** the dark under the key once it is over the door */
  shade = new Sprite(glow());
  night = new Container({ label: "keyNight" });
  private stars: Twinkle[] = [];
  /** the key stands (it floats and sways) until it leaves for the lock */
  standing = false;
  /** the key's place and turn while it stands, its length on the screen */
  stand = { x: 0, y: 0, turn: 0, len: 0 };
  private clock = 0;
  /** when it began to stand (the float starts from rest, with no jump) */
  private stoodAt = -1;
  constructor(W: number, H: number) {
    super(W, H);
    F.rays.fans.forEach((f, i) => this.fans.push(new Sprite(raysTex("firstKey" + i, F.rays.color, F.rays.texAlpha, f.on, f.period))));
    for (const s of [...this.fans, this.glow, this.glint]) {
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.alpha = 0;
    }
    this.glow.tint = palette[F.glow.tint];
    this.shade.anchor.set(0.5);
    this.shade.tint = palette[F.key.shade.color];
    this.shade.alpha = 0;
    this.night.alpha = 0;
    // behind the door, which rises in front of the light
    const at = this.root.getChildIndex(this.hold);
    this.root.addChildAt(this.night, at);
    this.root.addChildAt(this.glow, at);
    for (const f of this.fans) this.root.addChildAt(f, at);
    this.root.addChildAt(this.shade, this.root.getChildIndex(this.keyHalo));
    this.root.addChildAt(this.glint, this.root.getChildIndex(this.key) + 1);
  }
  /** the stars of the night, round `mid` */
  sky(mid: { x: number; y: number }, len: number): void {
    const S = F.stars;
    for (let i = 0; i < S.n; i++) {
      const s = new Sprite(tex(i % 3 ? "fx_glint" : "fx_star"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      const a = ((i + Math.random() * 0.6) / S.n) * TAU, d = (S.near + Math.random() * (S.far - S.near)) * len; // not-look: a scatter inside a slot
      s.position.set(mid.x + Math.cos(a) * d, mid.y + Math.sin(a) * d);
      s.width = s.height = S.size[0] + Math.random() * (S.size[1] - S.size[0]);
      s.rotation = Math.random() * TAU;
      this.night.addChild(s);
      this.stars.push({ s, rate: S.rate[0] + Math.random() * (S.rate[1] - S.rate[0]), phase: Math.random() * TAU });
    }
  }
  protected override frame(dt: number): void {
    super.frame(dt);
    this.clock += dt / 1000;
    const t = this.clock, G = F.gem, S = this.stand, key = this.key;
    for (let i = 0; i < this.fans.length; i++) this.fans[i].rotation = t * F.rays.fans[i].turn;
    if (this.night.alpha > 0) for (const st of this.stars) st.s.alpha = F.stars.alpha * (0.5 + 0.5 * Math.sin(st.phase + t * TAU * st.rate)); // not-look: the sine brought to 0…1
    // the spark rides on the stone, the dark lies under the key, wherever the key is
    const w = this.keyW * key.scale.x;
    this.glint.position.copyFrom(key.position);
    this.glint.rotation = t * G.turn;
    this.glint.width = this.glint.height = w * G.size * (1 + G.pulse * Math.sin(t * TAU * G.rate));
    const Sh = F.key.shade;
    this.shade.position.set(key.x + Math.cos(key.rotation) * w * (0.5 - BOW.x), key.y + Math.sin(key.rotation) * w * (0.5 - BOW.x) + w * Sh.dy); // not-look: the picture's middle
    this.shade.width = this.shade.height = w * Sh.k;
    if (!this.standing) return;
    if (this.stoodAt < 0) this.stoodAt = t;
    const B = F.key.bob, u = Math.sin((t - this.stoodAt) * TAU * B.rate);
    key.rotation = S.turn + B.sway * D2R * u;
    key.position.set(S.x + Math.cos(S.turn) * B.amp * u, S.y + Math.sin(S.turn) * B.amp * u);
    this.glow.scale.set((S.len * F.glow.k * (1 + F.glow.breathe * u)) / this.glow.texture.width);
  }
}

/** `from`: where on the screen the key is born (its medal on the summary). `onNight` runs once the night is whole (the
 * caller's own scene is hidden by it and may go). */
export async function enterFirstKey(L: Layout, from: { x: number; y: number }, onNight?: () => void): Promise<Way> {
  const W = L.width, H = L.height, K = F.key;
  const owner = "portal:first";
  await acquire(BUNDLE, owner, undefined, true);
  const trip = new KeyTrip(W, H);
  const { key, fx } = trip;
  const run = new Run(trip, owner);
  const { tl } = run;
  // a tap anywhere plays the rest fast (and nothing under the night is touched)
  trip.root.eventMode = "static";
  trip.root.hitArea = new Rectangle(0, 0, W, H);
  trip.root.once("pointerdown", () => {
    tl.timeScale(F.fast);
    hurryShow(F.fast);
  });

  // where the key stands: whole inside the screen, its middle on the screen's
  const len = Math.min(H * K.len, K.max, (W - 2 * K.side) / K.fit), turn = K.tilt * D2R;
  const mid = { x: W / 2, y: L.safe.top + (H - L.safe.top - L.safe.bottom) * K.y };
  // it is held by its bow: the picture's middle is this far along it
  const off = (0.5 - BOW.x) * len; // not-look: the picture's middle
  const st0 = trip.stand;
  st0.x = mid.x - Math.cos(turn) * off;
  st0.y = mid.y - Math.sin(turn) * off;
  st0.turn = turn;
  st0.len = len;
  const kw = trip.keyW, full = len / kw, rubyOff = (portalLook.enter.key.ruby.x - BOW.x) * kw;
  trip.glow.position.set(mid.x, mid.y);
  for (const f of trip.fans) {
    f.position.set(mid.x, mid.y);
    f.width = f.height = len * F.rays.k;
  }
  trip.sky(mid, len);

  // 1. the night, the key out of its medal
  tl.to(trip.dim, { alpha: F.dim.alpha, duration: F.dim.duration, ease: F.dim.ease }, 0);
  if (onNight) tl.call(onNight, [], F.dim.gone);
  const Bn = K.born;
  tl.call(() => {
    haptic("spinStart");
    key.visible = true;
  }, [], Bn.at);
  tl.fromTo(key, { x: from.x, y: from.y, rotation: turn + Bn.turn * D2R }, { x: st0.x, y: st0.y, rotation: turn, duration: Bn.duration, ease: Bn.ease }, Bn.at);
  tl.fromTo(key.scale, { x: Bn.w / kw, y: Bn.w / kw }, { x: full, y: full, duration: Bn.duration, ease: Bn.ease }, Bn.at);
  tl.call(() => (trip.standing = true), [], Bn.at + Bn.duration);
  // it comes together as it lands: the shaft slides out, the stone drops into its socket, the ruby pops in
  const P = F.parts, parts = trip.parts;
  tl.fromTo(parts.stem.scale, { x: P.stem.from }, { x: P.stem.to, duration: P.stem.duration, ease: P.stem.ease }, P.stem.at);
  tl.fromTo(parts.gem, { alpha: 0 }, { alpha: 1, duration: P.gem.duration / 2 }, P.gem.at);
  tl.fromTo(parts.gem.scale, { x: P.gem.from, y: P.gem.from }, { ...portalLook.whole, duration: P.gem.duration, ease: P.gem.ease }, P.gem.at);
  tl.fromTo(parts.ruby.scale, portalLook.none, { ...portalLook.whole, duration: P.ruby.duration, ease: P.ruby.ease }, P.ruby.at);
  tl.call(() => {
    haptic("land");
    sparks(fx, key.x + Math.cos(key.rotation) * rubyOff * key.scale.x, key.y + Math.sin(key.rotation) * rubyOff * key.scale.x, P.ruby.sparks, P.ruby.power);
  }, [], P.ruby.at);
  const Gl = F.glow, g1 = (len * Gl.k) / trip.glow.texture.width;
  tl.to(trip.glow, { alpha: Gl.alpha, duration: Gl.duration }, Gl.at);
  tl.fromTo(trip.glow.scale, { x: g1 * Gl.from, y: g1 * Gl.from }, { x: g1, y: g1, duration: Gl.duration, ease: Gl.ease }, Gl.at);
  trip.fans.forEach((f, i) => tl.to(f, { alpha: F.rays.fans[i].alpha, duration: F.rays.duration, ease: F.rays.ease }, F.rays.at));
  // the stone lands with a flash: its spark flares and settles
  tl.fromTo(trip.glint, { alpha: 0 }, { alpha: 1, duration: F.parts.gem.flash / 4 }, F.hit.at);
  tl.to(trip.glint, { alpha: F.gem.alpha, duration: F.parts.gem.flashOut }, F.hit.at + F.parts.gem.flash / 4);
  tl.to(trip.night, { alpha: 1, duration: F.stars.duration }, F.stars.at);
  const Hi = F.hit;
  cue(tl, "reveal", Hi.at);
  tl.call(() => {
    haptic("big");
    sparks(fx, key.x, key.y, Hi.sparks, Hi.power);
  }, [], Hi.at);
  trip.shake(tl, Hi.at, Hi.shake, Hi.step);
  // the room's name lands over it, where the door's top will be
  const Ti = F.title, Dr = F.door, As = K.aside, place = trip.stagePlace(L);
  const doorTop = place.y - DOOR.lock.y * place.k, bowTop = mid.y - (Math.sin(turn) * len) / 2;
  const title = new Sticker({ text: tr("room.title"), role: "big", fit: W * Ti.fit, letters: true, hot: true });
  title.position.set(W / 2, Math.max(L.safe.top + Ti.top + title.textHeight / 2, Math.min(doorTop, bowTop) - Ti.gap));
  title.alpha = 0;
  trip.root.addChildAt(title, trip.root.getChildIndex(trip.glint) + 1);
  tl.to(title, { alpha: 1, duration: Ti.duration }, Ti.at);
  tl.fromTo(title.scale, { x: Ti.from, y: Ti.from }, { ...portalLook.whole, duration: Ti.duration, ease: Ti.ease }, Ti.at);
  cue(tl, "slam", Ti.at + Ti.duration, Ti.sound);
  tl.call(() => {
    haptic("land");
    sparks(fx, W / 2, title.y, Ti.sparks);
  }, [], Ti.at + Ti.duration);

  // 2. the key grows small and steps aside; the door rises in the open, under the name
  const aside = { x: W / 2 + W * As.x, y: place.y - DOOR.lock.y * place.k * As.up, w: len * As.k };
  const asideAt = Dr.at - As.lead;
  tl.call(() => (trip.standing = false), [], asideAt);
  tl.to(key, { x: aside.x, y: aside.y, rotation: As.turn * D2R, duration: As.duration, ease: As.ease }, asideAt);
  tl.to(key.scale, { x: aside.w / kw, y: aside.w / kw, duration: As.duration, ease: As.ease }, asideAt);
  tl.to(trip.shade, { alpha: K.shade.alpha, duration: As.duration }, asideAt);
  tl.to([trip.glow, ...trip.fans], { alpha: 0, duration: Dr.lightOut, ease: F.rays.ease }, asideAt);
  tl.to(trip.night, { alpha: 0, duration: F.stars.out }, Dr.at);
  // the name stays until the leaves open; the key's spark and its dark go as it enters the lock
  const E = portalLook.enter, real = (at: number): number => Dr.at + at / Dr.speed;
  tl.to(title, { alpha: 0, duration: Ti.out }, real(E.release.at));
  tl.to([trip.glint, trip.shade], { alpha: 0, duration: E.key.insert.duration / Dr.speed }, real(E.key.insert.at));
  // 3. the door's own ceremony, a little faster
  const door = run.child();
  ceremony({ tl: door, run, trip, st: place, key0: aside, turnFrom: As.turn, dimKey: () => undefined, rise: true, waves: Dr.waves });
  door.timeScale(Dr.speed);
  tl.add(door, Dr.at);
  return run.show();
}
