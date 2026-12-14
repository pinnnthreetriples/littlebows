// The way into the secret room and back (design/parts/portal.ts holds every number).
// IN: the key leaves the door's plate, flies into the lock and turns it; the dial turns, the bolts slide back, the
// rubies light one by one; the lock bursts into light, the leaves swing open onto a star tunnel, the camera dives
// through the arch and flies down the tunnel; the tunnel opens around the room's wheel.
// BACK (no door): the wheel's heart flares and opens into a round warm tunnel over the screen; a moment down it,
// and it fades open onto the home.
// The two scenes change under the tunnel while it covers the whole screen, so nothing ever flashes or waits.
import gsap from "gsap";
import { Color, Container, Graphics, PerspectiveMesh, Sprite, Texture } from "pixi.js";
import { layers } from "../core/app";
import { onFrame } from "../core/loop";
import { acquire, release, tex } from "../core/assets";
import { current } from "../core/quality";
import { haptic } from "../core/telegram";
import type { Show } from "../core/nav";
import { palette } from "../design/tokens";
import { portalLook } from "../design/parts/portal";
import { Emitter, sparks } from "./particles";
import { glow } from "./textures";
import { Tunnel } from "./tunnel";
import { D2R } from "./curves";

const D = portalLook.door;
const O = D.opening;
const E = portalLook.enter;
const B = portalLook.back;

/** Where the home's small door is now and how to hide its key (the home's HomeDoor gives this). */
export interface DoorSpot {
  /** the frame's centre on the screen and its scale (frame picture px → screen px) */
  frameAt(): { x: number; y: number; k: number };
  /** the key on the plate: its centre and width on the screen */
  keyAt(): { x: number; y: number; w: number };
  showKey(v: boolean): void;
  /** the door is away on the trip (the home must not show it) */
  away: boolean;
}

/** What the room lends the portal while it is shown: its UI (faded in and out), its wheel (the tunnel's end: its heart),
 * the wheel's own scale factor on top of the room's camera (`arrive.k`), its sparks. */
export interface RoomSide { ui: Container; wheel: Container; arrive: { k: number }; fx: Emitter }

/** The room's side of it: where the wheel's heart is, the arrival, the leaving. Set by `roomSide` while the room is
 * shown. */
const portalRoom: {
  heart: (() => { x: number; y: number }) | null;
  arrive: (() => void) | null;
  depart: (() => void) | null;
} = { heart: null, arrive: null, depart: null };

/** Called by the room as it is shown (`incoming`: it comes in through the portal, so it waits under the tunnel: its
 * wheel a touch small, its UI hidden, until the tunnel lets it in). Gives the call that ends it (the room leaving). */
export function roomSide(room: RoomSide, incoming: boolean): () => void {
  const A = E.arrive;
  portalRoom.heart = () => ({ x: room.wheel.x, y: room.wheel.y });
  portalRoom.depart = () => {
    gsap.to(room.ui, { alpha: 0, duration: B.ui.duration });
    gsap.to(room.arrive, { k: B.wheel.to, duration: B.wheel.duration, ease: B.wheel.ease });
  };
  portalRoom.arrive = () => {
    // one gentle pulse: grows to its size, breathes once (never past its size, it fills the screen's width)
    const tl = gsap.timeline();
    for (const [k, duration] of A.wheel.keys) tl.to(room.arrive, { k, duration, ease: A.wheel.ease });
    gsap.to(room.ui, { alpha: 1, duration: A.ui.duration, delay: A.ui.delay });
    sparks(room.fx, room.wheel.x, room.wheel.y, A.sparks);
  };
  room.arrive.k = incoming ? A.wheel.from : 1;
  if (incoming) room.ui.alpha = 0;
  return () => {
    portalRoom.heart = portalRoom.arrive = portalRoom.depart = null;
    gsap.killTweensOf([room.arrive, room.ui]);
    room.arrive.k = 1;
    room.ui.alpha = 1;
  };
}

/** the weak phones draw the lighter tunnel */
const lite = (): boolean => (portalLook.tunnel.lighterOn as readonly string[]).includes(current());
const grey = (k: number): number => new Color([k, k, k]).toNumber();

/** The big door of the ceremony, built of its parts, in the frame picture's own pixels (origin: the lock). */
export class PortalDoor extends Container {
  /** the arch of the opening: the tunnel shows only inside it */
  arch = new Graphics();
  private leaves: PerspectiveMesh[] = [];
  private sides: Sprite[] = [];
  seam = new Sprite(glow());
  bolts: Sprite[] = [];
  lock = new Container({ label: "lock" });
  ring: Sprite;
  star: Sprite;
  bow: Sprite;
  keyGlow = new Sprite(glow());
  frame: Sprite;
  rubies: Sprite[] = [];
  runner = new Sprite(glow());
  burst: Sprite;
  flare: Sprite;
  shafts: Sprite[] = [];
  /** how far the leaves are open, 0 shut … 1 edge-on (the right one may lag) */
  open = [0, 0];

  constructor() {
    super({ label: "portalDoor" });
    this.eventMode = "none";
    const L = D.lock;
    this.pivot.set(L.x, L.y);
    this.arch.moveTo(O.x0, O.bottom).lineTo(O.x0, O.top + O.r).arc(O.cx, O.top + O.r, O.r, Math.PI, 0).lineTo(O.x1, O.bottom).closePath().fill({ color: palette.white });
    for (let i = 0; i < 2; i++) {
      const leaf = new PerspectiveMesh({ texture: tex("dr2_leaf"), verticesX: D.perspective.grid, verticesY: D.perspective.grid });
      // drawn in the sprites' batch: on its own it needs the mesh shader, compiled at its first draw (a 140 ms stall
      // at the tap)
      leaf.geometry.batchMode = "batch";
      this.leaves.push(leaf);
      const s = new Sprite(tex("dr2_leaf_side"));
      s.anchor.set(i ? 1 : 0, 0.5);
      this.sides.push(s);
    }
    this.seam.anchor.set(0.5);
    this.seam.blendMode = "add";
    this.seam.tint = palette.gold3;
    this.seam.position.set(O.cx, (O.top + O.bottom) / 2);
    this.seam.alpha = 0;
    for (const b of D.bolts) {
      const s = new Sprite(tex("dr2_bolt"));
      s.anchor.set(0.5);
      s.scale.set(b.w / s.texture.width);
      s.position.set(O.cx, b.y);
      this.bolts.push(s);
    }
    this.ring = new Sprite(tex("dr2_lock_ring"));
    this.star = new Sprite(tex("dr2_lock_star"));
    this.bow = new Sprite(tex("dr2_key_bow"));
    for (const [s, w] of [[this.ring, L.ring], [this.star, L.star], [this.bow, L.bow], [this.keyGlow, L.keyhole.glow]] as const) {
      s.anchor.set(0.5);
      s.scale.set(w / s.texture.width);
    }
    this.keyGlow.blendMode = "add";
    this.keyGlow.tint = palette.gold3;
    this.keyGlow.alpha = 0;
    this.keyGlow.y = L.keyhole.y;
    this.bow.alpha = 0;
    this.lock.position.set(L.x, L.y);
    this.lock.addChild(this.ring, this.star, this.keyGlow, this.bow);
    this.frame = new Sprite(tex("dr2_frame"));
    this.frame.scale.set(D.frame.w / this.frame.texture.width);
    for (const [x, y] of D.rubies) {
      const r = new Sprite(tex("dr2_ruby_lit"));
      r.anchor.set(0.5);
      r.scale.set(D.rubyGlow / r.texture.width);
      r.blendMode = "add";
      r.position.set(x, y);
      r.alpha = 0;
      this.rubies.push(r);
    }
    this.runner.anchor.set(0.5);
    this.runner.blendMode = "add";
    this.runner.tint = palette.gold3;
    this.runner.alpha = 0;
    this.burst = new Sprite(tex("pt_burst"));
    this.flare = new Sprite(tex("pt_flare"));
    for (const s of [this.burst, this.flare]) {
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.position.set(L.x, L.y);
      s.alpha = 0;
    }
    const R = E.release;
    for (const deg of R.shafts.deg) {
      const s = new Sprite(tex("pt_shaft"));
      s.anchor.set(0.5, 1);
      s.blendMode = "add";
      s.position.set(L.x, L.y);
      s.rotation = deg * D2R;
      s.scale.set(R.shafts.w / s.texture.width, R.shafts.len / s.texture.height);
      s.alpha = 0;
      this.shafts.push(s);
    }
    this.addChild(this.arch, ...this.leaves, ...this.sides, this.seam, ...this.bolts, this.lock, this.frame, ...this.shafts, ...this.rubies, this.runner, this.burst, this.flare);
    this.shape();
  }

  /** puts the leaves where `open` says: each turns on its hinge, its free edge going back and getting shorter */
  shape(): void {
    const P = D.perspective, ov = D.leafOver;
    const top = O.top - ov, bottom = O.bottom + ov, mid = D.lock.y;
    for (let i = 0; i < 2; i++) {
      const f = Math.min(1, Math.max(0, this.open[i]));
      const a = f * P.maxDeg * D2R;
      const full = O.cx - O.x0 + ov;
      const w = full * Math.cos(a);
      const k = 1 - P.far * Math.sin(a);
      const t = mid + (top - mid) * k, b = mid + (bottom - mid) * k;
      const m = this.leaves[i];
      if (i === 0) {
        const h = O.x0 - ov;
        m.setCorners(h, top, h + w, t, h + w, b, h, bottom);
      } else {
        const h = O.x1 + ov;
        m.setCorners(h, top, h - w, t, h - w, b, h, bottom);
      }
      m.tint = grey(1 - (1 - P.brightTo) * f);
      m.visible = w > 1;
      const s = this.sides[i];
      s.visible = f > 0 && w > 1;
      s.position.set(i === 0 ? O.x0 - ov + w : O.x1 + ov - w, (t + b) / 2);
      s.scale.set((D.side.w * Math.sin(a)) / s.texture.width, (b - t) / s.texture.height);
    }
  }

  /** the arch's centre line through the rubies: u 0 → 1 runs bottom-left, over the crown, to bottom-right */
  along(u: number): { x: number; y: number } {
    const p = D.rubies, n = p.length - 1;
    const v = Math.min(n, Math.max(0, u * n));
    const i = Math.min(n - 1, Math.floor(v)), f = v - i;
    return { x: p[i][0] + (p[i + 1][0] - p[i][0]) * f, y: p[i][1] + (p[i + 1][1] - p[i][1]) * f };
  }
}

/** The pieces of one trip: the dark over the scene, the tunnel, the light at its heart, the sparks. */
class Trip {
  root = new Container({ label: "portal" });
  dim = new Sprite(Texture.WHITE);
  tunnel: Tunnel;
  heart = new Sprite(glow());
  fx = new Emitter(true);
  private stop: () => void;
  constructor(public W: number, public H: number, warm: boolean) {
    this.dim.tint = palette[E.dim.color];
    this.dim.alpha = 0;
    this.tunnel = new Tunnel(W, H, warm, lite());
    this.tunnel.visible = false;
    this.heart.anchor.set(0.5);
    this.heart.blendMode = "add";
    this.heart.tint = palette.cyan1;
    this.heart.alpha = 0;
    this.root.addChild(this.dim, this.tunnel, this.heart, this.fx);
    // the dark reaches past the edges so the shake never shows them
    const pad = Math.max(W, H);
    this.dim.position.set(-pad, -pad);
    this.dim.width = W + pad * 2;
    this.dim.height = H + pad * 2;
    layers.flight.addChild(this.root);
    this.stop = onFrame((dt) => {
      this.fx.step(dt);
      this.frame();
    });
  }
  protected frame(): void {}
  shake(tl: gsap.core.Timeline, at: number, steps: readonly (readonly number[])[], every: number): void {
    steps.forEach(([x, y], i) => tl.set(this.root, { x, y }, at + i * every));
  }
  /** everything of the trip goes: its frame callback, its tweens, its pictures' containers (the pictures stay) */
  dispose(): void {
    this.stop();
    gsap.killTweensOf([this.root, this.dim, this.heart, this.heart.scale, this.tunnel, this.tunnel.base]);
    this.tunnel.mask = null;
    this.tunnel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}

/** The way in: the trip with the big door, the key that flies into its lock, the light the key carries. */
class DoorTrip extends Trip {
  hold = new Container({ label: "portalHold" });
  door = new PortalDoor();
  key = new Sprite(tex("nt_key_xl"));
  keyHalo = new Sprite(glow());
  /** the tunnel's heart stays on the door's lock while the door is on the screen */
  follow = true;
  constructor(W: number, H: number) {
    super(W, H, false);
    this.tunnel.mask = this.door.arch;
    this.key.anchor.set(E.key.bow.x, E.key.bow.y);
    this.key.visible = false;
    this.keyHalo.anchor.set(0.5);
    this.keyHalo.blendMode = "add";
    this.keyHalo.tint = palette.gold3;
    this.keyHalo.alpha = 0;
    this.hold.addChild(this.door);
    this.root.addChildAt(this.hold, this.root.getChildIndex(this.tunnel) + 1);
    this.root.addChildAt(this.keyHalo, this.root.getChildIndex(this.hold) + 1);
    this.root.addChildAt(this.key, this.root.getChildIndex(this.keyHalo) + 1);
  }
  protected override frame(): void {
    if (!this.door.visible || !this.follow) return;
    const p = this.door.toGlobal({ x: D.lock.x, y: D.lock.y });
    this.tunnel.at(p.x, p.y);
  }
  /** the ceremony's door scale and centre */
  stagePlace(): { x: number; y: number; k: number } {
    const S = E.size;
    const w = Math.min(S.w, this.W * S.share);
    const k = w / D.frame.w;
    return { x: this.W / 2, y: this.H * S.y + (D.lock.y - D.frame.h / 2) * k, k };
  }
  override dispose(): void {
    gsap.killTweensOf([this.hold, this.hold.scale, this.door, this.door.scale, this.key, this.key.scale, this.keyHalo]);
    super.dispose();
  }
}

const bez = (a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({
  x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x,
  y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y,
});

/** The portal's pictures are on the GPU only for a trip: each trip owns them, and lets them off the GPU when it ends
 * (decoded, they stay for the next one). */
const BUNDLE = "portal";

/** THE WAY IN. Starts at the tap, once the portal's pictures are up (a few frames); the Show it gives is handed to the
 * navigation, which calls it once the room is built: the room comes in under the tunnel when the tunnel covers the
 * screen. */
export async function enterRoom(spot: DoorSpot, W: number, H: number): Promise<Show> {
  const owner = "portal:in";
  await acquire(BUNDLE, owner, undefined, true);
  const trip = new DoorTrip(W, H);
  const { door: dr, hold, key, tunnel, fx } = trip;
  const f0 = spot.frameAt();
  // the lock of the small door on the screen: the big door starts exactly over it
  hold.position.set(f0.x + (D.lock.x - D.frame.w / 2) * f0.k, f0.y + (D.lock.y - D.frame.h / 2) * f0.k);
  hold.scale.set(f0.k);
  spot.away = true;
  const st = trip.stagePlace();
  let covered!: () => void;
  const coveredP = new Promise<void>((r) => (covered = r));
  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));
  let roomIn = false;
  const tl = gsap.timeline({ onComplete: () => {
    trip.dispose();
    release(BUNDLE, owner, true);
    finish();
  } });
  // tap: the door squashes and rebounds, the home goes dark
  const T = E.tap;
  tl.to(trip.dim, { alpha: E.dim.alpha, duration: E.dim.duration, ease: E.dim.ease }, 0);
  tl.to(dr.scale, { x: T.squash[0], y: T.squash[1], duration: T.down, ease: T.downEase }, 0);
  tl.to(dr.scale, { x: T.rebound[0], y: T.rebound[1], duration: T.up, ease: T.upEase }, T.down);
  tl.to(dr.scale, { ...portalLook.whole, duration: T.settle }, T.down + T.up);
  // to the centre
  const V = E.travel;
  tl.to(hold, { x: st.x, y: st.y, duration: V.duration, ease: V.ease }, V.at);
  const Z = E.zoom;
  tl.to(hold.scale, { x: st.k * Z.k, y: st.k * Z.k, duration: V.duration, ease: V.ease }, V.at);
  // after the key the door never goes back: it keeps coming slowly closer until we dive into it
  tl.to(hold.scale, { x: st.k * Z.push.k, y: st.k * Z.push.k, duration: Z.push.duration, ease: Z.push.ease }, Z.push.at);
  // the key leaves its plate and flies an arc to the keyhole
  const K = E.key;
  const k0 = spot.keyAt();
  const kw = key.texture.width;
  const fly = { u: 0 };
  let trailT = 0;
  // at the end of its flight the key's bow is the lock's bow, size for size
  const keyEnd = (D.lock.bow * st.k * E.zoom.k) / K.bow.share;
  tl.call(() => {
    spot.showKey(false);
    key.visible = true;
    key.position.set(k0.x, k0.y);
    key.scale.set(k0.w / kw);
  }, [], K.at);
  tl.to(fly, {
    u: 1, duration: K.duration, ease: K.ease,
    onUpdate: () => {
      const end = { x: st.x, y: st.y + D.lock.keyhole.y * st.k };
      const ctl = { x: (k0.x + end.x) / 2 + K.bend.x, y: (k0.y + end.y) / 2 + K.bend.y };
      const p = bez(k0, ctl, end, fly.u);
      key.position.set(p.x, p.y);
      key.scale.set((k0.w + (keyEnd - k0.w) * fly.u) / kw);
      trip.keyHalo.position.set(p.x, p.y);
      trip.keyHalo.width = trip.keyHalo.height = key.width * K.bow.share * K.halo.k;
      key.rotation = (K.turnFrom + (K.turnTo - K.turnFrom) * fly.u) * D2R;
      trailT += 1;
      if (trailT % 2 === 0) fx.add({ art: "fx_glint", x: p.x, y: p.y, size: K.trail.size[0] + Math.random() * (K.trail.size[1] - K.trail.size[0]), life: K.trail.life, g: 0, vx: 0, vy: 0 });
    },
  }, K.at);
  // dust is pulled into the keyhole
  const S = E.suck;
  tl.call(() => {
    for (let i = 0; i < S.n; i++) {
      const a = (i / S.n) * Math.PI * 2;
      const x = st.x + Math.cos(a) * S.from, y = st.y + Math.sin(a) * S.from;
      fx.add({ art: i % 2 ? "fx_star" : "fx_glint", x, y, vx: -Math.cos(a) * (S.from / S.duration), vy: -Math.sin(a) * (S.from / S.duration), g: 0, size: S.size[0] + Math.random() * (S.size[1] - S.size[0]), life: S.duration });
    }
  }, [], S.at);
  tl.to(dr.keyGlow, { alpha: 1, duration: S.duration, ease: S.ease }, S.at);
  // in: the key shrinks into the keyhole, its bow pops into the lock
  const I = K.insert;
  // it turns to point into the door: the shaft goes short, the bow takes its place in the lock
  tl.to(key.scale, { x: (keyEnd * I.shrink) / kw, duration: I.duration, ease: I.ease }, I.at);
  tl.to(key, { alpha: 0, duration: I.duration, ease: I.ease }, I.at);
  tl.fromTo(trip.keyHalo, { alpha: 0 }, { alpha: K.halo.alpha, duration: K.halo.in }, K.at);
  tl.to(trip.keyHalo, { alpha: 0, duration: I.duration, ease: I.ease }, I.at);
  tl.fromTo(dr.bow, { alpha: 0 }, { alpha: 1, duration: I.duration, ease: I.ease }, I.at);
  tl.call(() => haptic("tick"), [], E.click.at);
  // the key turns: the dial the other way, the bolts slide back, the rubies light, a light runs round the arch
  const U = E.turn;
  tl.to(dr.bow, { rotation: U.bowDeg * D2R, duration: U.duration, ease: U.ease }, U.at + E.click.hold);
  tl.to(dr.ring, { rotation: U.ringDeg * D2R, duration: U.duration, ease: U.ease }, U.at + E.click.hold);
  dr.bolts.forEach((b, i) => tl.to(b, { x: O.cx - D.bolts[i].w * D.boltSlide, duration: U.bolts.duration, ease: U.bolts.ease }, U.at + E.click.hold));
  dr.rubies.forEach((r, i) => {
    // both sides at once, from the bottom up to the crown
    const n = dr.rubies.length - 1, step = Math.min(i, n - i);
    tl.to(r, { alpha: 1, duration: U.rubies.duration, ease: U.rubies.ease }, U.rubies.at + step * U.rubies.each);
  });
  const run = { u: 0 };
  tl.to(dr.runner, { alpha: 1, duration: U.rubies.duration }, U.runner.at);
  tl.to(run, {
    u: 1, duration: U.runner.duration, ease: U.runner.ease,
    onUpdate: () => {
      const p = dr.along(run.u);
      dr.runner.position.set(p.x, p.y);
      dr.runner.scale.set(U.runner.size / dr.runner.texture.width / hold.scale.x * st.k);
    },
  }, U.runner.at);
  tl.to(dr.runner, { alpha: 0, duration: U.rubies.duration }, U.runner.at + U.runner.duration);
  tl.to(dr.seam, { alpha: U.seam.to, duration: U.seam.duration, ease: U.seam.ease }, U.at);
  tl.call(() => {
    dr.seam.width = D.seam.glowW;
    dr.seam.height = O.bottom - O.top;
  }, [], 0);
  // THE MOMENT: the lock bursts into light, the leaves swing open onto the tunnel
  const R = E.release;
  const at = R.at + R.hold;
  tl.call(() => {
    haptic("big");
    tunnel.visible = true;
    const p = dr.toGlobal({ x: D.lock.x, y: D.lock.y });
    sparks(fx, p.x, p.y, R.sparks.gold, R.sparks.power);
    sparks(fx, p.x, p.y, R.sparks.cyan, R.sparks.power);
  }, [], at);
  tl.to(dr.scale, { ...portalLook.whole, duration: R.lock.duration, ease: R.lock.ease }, at);
  tl.fromTo(dr.burst.scale, { x: 0, y: 0 }, { x: (R.burst.size / dr.burst.texture.width) * R.burst.peak, y: (R.burst.size / dr.burst.texture.width) * R.burst.peak, duration: R.burst.up, ease: R.burst.ease }, at);
  tl.to(dr.burst, { alpha: 1, duration: R.burst.up }, at);
  tl.to(dr.burst.scale, { x: 0, y: 0, duration: R.burst.down, ease: R.burst.downEase }, at + R.burst.up);
  tl.to(dr.lock.scale, { x: R.lock.to, y: R.lock.to, duration: R.lock.duration, ease: R.lock.ease }, at);
  tl.to(dr.lock, { alpha: 0, duration: R.lock.gone }, at);
  for (const b of dr.bolts) tl.to(b, { alpha: 0, duration: R.lock.gone }, at);
  tl.to(dr.seam, { alpha: 0, duration: R.lock.gone }, at);
  const op = { a: 0, b: 0 };
  tl.to(op, { a: 1, duration: R.leaves.duration, ease: R.leaves.ease, onUpdate: () => { dr.open[0] = op.a; dr.shape(); } }, at);
  tl.to(op, { b: 1, duration: R.leaves.duration, ease: R.leaves.ease, onUpdate: () => { dr.open[1] = op.b; dr.shape(); } }, at + R.leaves.lag);
  tl.fromTo(dr.flare, { alpha: 1 }, { alpha: 0, duration: R.flare.duration, ease: R.flare.ease }, at);
  tl.fromTo(dr.flare.scale, { x: R.flare.w / dr.flare.texture.width / 2, y: R.flare.h / dr.flare.texture.height }, { x: (R.flare.w / dr.flare.texture.width) * 2, duration: R.flare.duration, ease: R.flare.ease }, at);
  for (const s of dr.shafts) {
    tl.to(s, { alpha: R.shafts.alpha, duration: R.lock.duration }, at);
    tl.to(s, { alpha: 0, duration: R.shafts.duration, ease: R.shafts.ease }, at + R.lock.duration);
  }
  trip.shake(tl, at, R.shake, R.shakeStep);
  // the dive: into the arch, the door passes the screen's edges; then the tunnel is everything
  const V2 = E.dive;
  tl.to(hold.scale, { x: st.k * V2.scale, y: st.k * V2.scale, duration: V2.duration, ease: V2.ease }, V2.at);
  tl.to(tunnel, { speed: portalLook.tunnel.speed.dive, duration: V2.duration, ease: V2.ease }, V2.at);
  // pulled in like into a black hole: the door turns as it goes, everything starts to wheel round the dark heart
  tl.to(hold, { rotation: V2.spinDeg * D2R, duration: V2.duration, ease: V2.ease }, V2.at);
  tl.to(tunnel, { swirl: V2.swirl, duration: V2.duration, ease: V2.ease }, V2.at);
  tl.to(tunnel, { holeIn: 1, duration: V2.hole.duration, ease: V2.ease }, V2.at + V2.hole.at);
  tl.call(() => {
    dr.visible = false;
    tunnel.mask = null;
    dr.arch.visible = false;
    trip.dim.visible = false;
    trip.follow = false;
  }, [], V2.at + V2.duration * V2.gone);
  tl.call(() => {
    covered();
    if (!roomIn) tl.pause();
  }, [], V2.at + V2.duration);
  // the flight: down the tunnel to the wheel's heart. It starts where the dive ends (one tween at a time on each of
  // the tunnel's speed and swirl, so they never fight) and glides straight there: no swerves, no bank
  const F = E.fly, flyAt = V2.at + V2.duration;
  const toHeart = { u: 0 };
  let from = { x: 0, y: 0 };
  tl.call(() => (from = tunnel.heart), [], flyAt);
  tl.to(toHeart, {
    u: 1, duration: F.cruise + F.slow.duration, ease: F.path,
    onUpdate: () => {
      const h = portalRoom.heart?.() ?? from;
      tunnel.at(from.x + (h.x - from.x) * toHeart.u, from.y + (h.y - from.y) * toHeart.u);
    },
  }, flyAt);
  tl.to(tunnel, { swirl: F.swirl, speed: portalLook.tunnel.speed.cruise, duration: F.cruise, ease: F.path }, flyAt);
  tl.to(tunnel, { speed: portalLook.tunnel.speed.land, duration: F.slow.duration, ease: F.slow.ease }, flyAt + F.cruise);
  // arrival: the tunnel opens around the room, its light shrinks into the wheel's heart
  const A = E.arrive;
  tl.call(() => {
    portalRoom.arrive?.();
    const h = portalRoom.heart?.() ?? tunnel.heart;
    trip.heart.position.set(h.x, h.y);
  }, [], A.at);
  tl.to(tunnel.base, { alpha: 0, duration: A.open.duration, ease: A.open.ease }, A.at);
  tl.to(tunnel, { rest: 0, duration: A.open.duration, ease: A.open.ease }, A.at);
  tl.to(tunnel, { holeIn: 0, swirl: 0, duration: A.open.duration, ease: A.open.ease }, A.at);
  tl.fromTo(trip.heart, { alpha: A.heart.alpha }, { alpha: 0, duration: A.heart.duration, ease: A.heart.ease }, A.at);
  tl.fromTo(trip.heart, { width: A.heart.from, height: A.heart.from }, { width: A.heart.to, height: A.heart.to, duration: A.heart.duration, ease: A.heart.ease }, A.at);
  // the trip ends once everything in it has (the flight to the heart is the longest)
  tl.set({}, {}, Math.max(A.at + A.open.duration, flyAt + F.cruise + F.slow.duration));

  return async (fromRoot, toRoot) => {
    if (toRoot) toRoot.alpha = 0;
    await coveredP;
    // the tunnel covers the screen: the home goes, the room is there under it
    if (fromRoot) fromRoot.alpha = 0;
    if (toRoot) toRoot.alpha = 1;
    spot.away = false;
    spot.showKey(true);
    roomIn = true;
    if (tl.paused()) tl.resume();
    await done;
    if (fromRoot) fromRoot.alpha = 1;
  };
}

/** THE WAY BACK (the room's outro): no door. The wheel's heart flares and opens into a round warm tunnel that grows
 * over the screen; we fly down it a moment, and it fades open onto the home. */
export function backHome(W: number, H: number): Show {
  return async (fromRoot, toRoot) => {
    if (toRoot) toRoot.alpha = 0;
    const owner = "portal:back";
    await acquire(BUNDLE, owner, undefined, true);
    const trip = new Trip(W, H, true);
    const { tunnel, fx } = trip;
    const h0 = portalRoom.heart?.() ?? { x: W / 2, y: H / 2 };
    // the tunnel shows through a round opening that grows out of the wheel's heart
    const iris = new Graphics().circle(0, 0, B.iris.r).fill({ color: palette.white });
    iris.position.set(h0.x, h0.y);
    iris.scale.set(0);
    trip.root.addChild(iris);
    tunnel.mask = iris;
    tunnel.visible = true;
    tunnel.at(h0.x, h0.y);
    trip.heart.tint = palette.gold3;
    trip.heart.position.set(h0.x, h0.y);
    let covered!: () => void;
    const coveredP = new Promise<void>((r) => (covered = r));
    let finish!: () => void;
    const done = new Promise<void>((r) => (finish = r));
    const tl = gsap.timeline({ onComplete: () => {
      trip.dispose();
      release(BUNDLE, owner, true);
      finish();
    } });
    // the room lets go: its heart flares, the wheel shrinks back
    portalRoom.depart?.();
    tl.fromTo(trip.heart, { alpha: 0, width: 0, height: 0 }, { alpha: 1, width: B.heart.size, height: B.heart.size, duration: B.heart.duration, ease: B.heart.ease }, 0);
    tl.call(() => sparks(fx, h0.x, h0.y, B.sparks), [], B.iris.at);
    // the opening grows over the whole screen, the tunnel speeds up and turns
    const I = B.iris, reach = Math.hypot(W, H);
    tl.to(iris.scale, { x: reach / I.r, y: reach / I.r, duration: I.duration, ease: I.ease }, I.at);
    tl.to(trip.heart, { alpha: 0, duration: I.duration, ease: I.ease }, I.at);
    tl.to(tunnel, { speed: portalLook.tunnel.speed.dive, swirl: B.swirl, duration: I.duration, ease: I.ease }, I.at);
    tl.call(() => {
      tunnel.mask = null;
      iris.visible = false;
      covered();
    }, [], I.at + I.duration);
    // a moment down the tunnel, its heart drifting to the middle; then it fades open onto the home
    const Fl = B.fly, Op = B.open;
    const mid = { u: 0 };
    tl.to(mid, {
      u: 1, duration: Fl.duration, ease: Fl.ease,
      onUpdate: () => tunnel.at(h0.x + (W / 2 - h0.x) * mid.u, h0.y + (H / 2 - h0.y) * mid.u),
    }, I.at + I.duration);
    tl.to(tunnel, { speed: portalLook.tunnel.speed.cruise, duration: Fl.duration, ease: Fl.ease }, I.at + I.duration);
    const at = I.at + I.duration + Fl.duration;
    tl.to(tunnel.base, { alpha: 0, duration: Op.duration, ease: Op.ease }, at);
    tl.to(tunnel, { rest: 0, swirl: 0, speed: portalLook.tunnel.speed.land, duration: Op.duration, ease: Op.ease }, at);

    await coveredP;
    if (fromRoot) fromRoot.alpha = 0;
    if (toRoot) toRoot.alpha = 1;
    await done;
    if (fromRoot) fromRoot.alpha = 1;
  };
}
