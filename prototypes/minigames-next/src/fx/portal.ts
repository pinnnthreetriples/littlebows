// The way into the secret room and back (design/parts/portal.ts holds every number).
// IN: the key leaves the door's counter, flies into the lock, presses in and turns it with a spring; at the click the
// dial turns, the rubies light; the lock bursts into light, the leaves swing open onto a star
// tunnel, the camera dives through the arch and flies down the tunnel; the tunnel opens around the room's wheel.
// IN WITHOUT A DOOR (`enterBlue`, from the deck's summary and the first key): the same blue, born at a point.
// BACK (no door): the wheel's heart flares and opens into a round warm tunnel over the screen; a moment down it,
// and it fades open onto the home.
// The two scenes change under the tunnel while it covers the whole screen, so nothing ever flashes or waits.
import gsap from "gsap";
import { Color, Container, Graphics, PerspectiveMesh, Sprite, Texture } from "pixi.js";
import { layers } from "../core/app";
import { onFrame } from "../core/loop";
import { acquire, release, tex } from "../core/assets";
import { current } from "../core/quality";
import { cue, musicUnder } from "../core/sound";
import { haptic } from "../core/telegram";
import { probeHook } from "../core/probe";
import type { Layout } from "../core/layout";
import type { Show } from "../core/nav";
import { stopTweens } from "../core/tweens";
import { palette } from "../design/tokens";
import { portalLook } from "../design/parts/portal";
import { Emitter, sparks } from "./particles";
import { glow, rays as raysTex, ring as ringTex } from "./textures";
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
  /** the key on the counter: its centre and width on the screen */
  keyAt(): { x: number; y: number; w: number };
  /** the counter's key while its twin flies: 1 = as drawn, less = an outline (the number stays) */
  dimKey(alpha: number): void;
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
    stopTweens(room.arrive, room.ui);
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
  lock = new Container({ label: "lock" });
  /** the ring with its four rubies' lights (they turn with it) */
  ring = new Container({ label: "lockRing" });
  lockRubies: Sprite[] = [];
  lockOns: Sprite[] = [];
  star: Sprite;
  bow: Sprite;
  /** the fan of rays behind the lock as it charges */
  aura = new Sprite(raysTex("lockAura", D.lock.aura.color, D.lock.aura.rays));
  /** the shadow the key casts into the keyhole as it goes in */
  shade = new Sprite(glow());
  /** the ring that leaves the lock at the click */
  clickRing = new Sprite(ringTex());
  frame: Sprite;
  rubies: Sprite[] = [];
  /** each stone lit from inside (the picture over it) */
  rubyOns: Sprite[] = [];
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
    const ringPic = new Sprite(tex("dr2_lock_ring"));
    this.ring.addChild(ringPic);
    for (const [fx0, fy0] of D.lockRubies) {
      const g = new Sprite(glow()), on = new Sprite(tex("dr2_ruby_on"));
      g.blendMode = "add";
      g.tint = palette[D.rubyTint];
      g.scale.set((D.rubyGlow * D.lockRuby) / g.texture.width);
      on.scale.set(D.lockRubyOn / on.texture.width);
      for (const s of [g, on]) {
        s.anchor.set(0.5);
        s.position.set(fx0 * L.ring, fy0 * L.ring);
        s.alpha = 0;
      }
      this.lockRubies.push(g);
      this.lockOns.push(on);
      this.ring.addChild(on, g);
    }
    this.star = new Sprite(tex("dr2_lock_star"));
    this.bow = new Sprite(tex("dr2_key_bow"));
    for (const [s, w] of [[ringPic, L.ring], [this.star, L.star], [this.bow, L.bow]] as const) {
      s.anchor.set(0.5);
      s.scale.set(w / s.texture.width);
    }
    this.aura.anchor.set(0.5);
    this.aura.blendMode = "add";
    this.aura.alpha = 0;
    this.aura.width = this.aura.height = L.aura.from;
    this.shade.anchor.set(0.5);
    this.shade.scale.set(L.keyhole.shade / this.shade.texture.width);
    this.shade.tint = palette.ink6;
    this.shade.alpha = 0;
    this.shade.y = L.keyhole.y;
    this.clickRing.anchor.set(0.5);
    this.clickRing.blendMode = "add";
    this.clickRing.tint = palette.gold3;
    this.clickRing.alpha = 0;
    this.clickRing.scale.set(E.click.ring.size / this.clickRing.texture.width);
    this.bow.alpha = 0;
    this.lock.position.set(L.x, L.y);
    const back = new Graphics().circle(0, L.keyhole.y, L.keyhole.back / 2).fill(palette[L.keyhole.backColor]);
    this.lock.addChild(this.aura, back, this.ring, this.star, this.shade, this.clickRing, this.bow);
    this.frame = new Sprite(tex("dr2_frame"));
    this.frame.scale.set(D.frame.w / this.frame.texture.width);
    for (const [x, y] of D.rubies) {
      const r = new Sprite(glow());
      r.anchor.set(0.5);
      r.scale.set(D.rubyGlow / r.texture.width);
      r.blendMode = "add";
      r.tint = palette[D.rubyTint];
      r.position.set(x, y);
      r.alpha = 0;
      this.rubies.push(r);
      const crown = this.rubyOns.length === (D.rubies.length - 1) >> 1;
      const c = new Sprite(tex(crown ? "dr2_crown_on" : "dr2_ruby_on"));
      c.anchor.set(0.5);
      if (crown) {
        c.width = D.crownOn.w;
        c.height = D.crownOn.h;
      } else c.scale.set(D.rubyOn / c.texture.width);
      c.position.set(x, y);
      c.alpha = 0;
      this.rubyOns.push(c);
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
    this.addChild(this.arch, ...this.leaves, ...this.sides, this.seam, this.lock, this.frame, ...this.shafts, ...this.rubyOns, ...this.rubies, this.runner, this.burst, this.flare);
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
      this.frame(dt);
    });
  }
  protected frame(_dt: number): void {}
  shake(tl: gsap.core.Timeline, at: number, steps: readonly (readonly number[])[], every: number): void {
    steps.forEach(([x, y], i) => tl.set(this.root, { x, y }, at + i * every));
  }
  /** everything of the trip goes: its frame callback, its tweens, its pictures' containers (the pictures stay) */
  dispose(): void {
    this.stop();
    stopTweens(this.root, this.dim, this.heart, this.heart.scale, this.tunnel, this.tunnel.base);
    this.tunnel.mask = null;
    this.tunnel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}

/** The way in through the door: the trip with the big door, the key that flies into its lock, the light the key carries. */
export class DoorTrip extends Trip {
  hold = new Container({ label: "portalHold" });
  door = new PortalDoor();
  /** the key (its origin: the middle of its bow); with its gem laid over it for the first key */
  key = new Container({ label: "portalKey" });
  /** the key picture's own width (a scale of one) */
  keyW = tex("key_head").width;
  /** the key in parts, bottom to top: the shaft with its bit, the bow with the collar, the stone, the ruby */
  parts = { stem: new Sprite(tex("key_stem")), head: new Sprite(tex("key_head")), gem: new Sprite(tex("nt_key_gem_xl")), ruby: new Sprite(tex("key_ruby")) };
  keyHalo = new Sprite(glow());
  /** the tunnel's heart stays on the door's lock while the door is on the screen */
  follow = true;
  /** the dive has begun: the door is allowed past the screen's edges */
  diving = false;
  constructor(W: number, H: number) {
    super(W, H, false);
    const P = this.parts, B = E.key.bow, R = E.key.ruby;
    for (const s of [P.stem, P.head, P.gem]) s.anchor.set(B.x, B.y);
    // the ruby turns and grows about its own middle
    P.ruby.anchor.set(R.x, R.y);
    P.ruby.position.set((R.x - B.x) * P.ruby.texture.width, (R.y - B.y) * P.ruby.texture.height);
    this.key.addChild(P.stem, P.head, P.gem, P.ruby);
    // kept hidden until the tunnel shows at release: in Pixi 8 a Graphics mask whose container moves while the masked
    // tunnel is hidden gets an empty _gpuData and didViewUpdate = false from updateRenderable, so the mask later draws
    // nothing into the stencil buffer and clips out the whole tunnel
    this.door.arch.visible = false;
    this.key.visible = false;
    this.keyHalo.anchor.set(0.5);
    this.keyHalo.blendMode = "add";
    this.keyHalo.tint = palette.gold3;
    this.keyHalo.alpha = 0;
    this.hold.addChild(this.door);
    this.root.addChildAt(this.hold, this.root.getChildIndex(this.tunnel) + 1);
    this.root.addChildAt(this.keyHalo, this.root.getChildIndex(this.hold) + 1);
    this.root.addChildAt(this.key, this.root.getChildIndex(this.keyHalo) + 1);
    // the checks: where the door's frame is on the screen until the dive
    probeHook("portalFrame", () => {
      const r = this.door.frame.getBounds();
      return { x: r.x, y: r.y, w: r.width, h: r.height, diving: this.diving };
    });
  }
  protected override frame(_dt: number): void {
    if (!this.door.visible || !this.follow) return;
    const p = this.door.toGlobal({ x: D.lock.x, y: D.lock.y });
    this.tunnel.at(p.x, p.y);
  }
  /** The ceremony's door scale and where its lock stands (the frame's own middle on the screen's): the frame whole inside the grid margin and the safe zones (the smaller of
   * what the width and the height allow), and still whole after its slow push closer. */
  stagePlace(L: Layout): { x: number; y: number; k: number } {
    const S = E.stage, m = L.margin;
    const availW = L.width - L.safe.left - L.safe.right - 2 * m - S.slack;
    const availH = L.height - L.safe.top - L.safe.bottom - 2 * m - S.slack;
    const w = Math.min(S.maxW, availW, (availH * D.frame.w) / D.frame.h) / S.push.k;
    const k = w / D.frame.w;
    // the slack is shared by both sides (all of it below, the frame's top crossed the margin in a low window)
    const cy = L.safe.top + m + S.slack / 2 + availH * S.y;
    return { x: L.safe.left + (L.width - L.safe.left - L.safe.right) / 2 + (D.lock.x - D.frame.w / 2) * k, y: cy + (D.lock.y - D.frame.h / 2) * k, k };
  }
  override dispose(): void {
    probeHook("portalFrame", null);
    stopTweens(this.hold, this.hold.scale, this.door, this.door.scale, this.key, this.key.scale, this.keyHalo, ...[...this.door.rubies, ...this.door.lockRubies].map((r) => r.scale));
    super.dispose();
  }
}

const bez = (a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({
  x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x,
  y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y,
});

/** The portal's pictures are on the GPU only for a trip: each trip owns them, and lets them off the GPU when it ends
 * (decoded, they stay for the next one). */
export const BUNDLE = "portal";

/** The way in as the navigation takes it: the Show, and `cancel` for a trip the navigation never took (the room failed to
 * build, or the navigation refused): the trip is taken off the screen and everything it hid comes back. Harmless once
 * the trip is over. */
export type Way = Show & { cancel(): void };

/** One trip's course: its timeline, the moment the screen is covered (the scene change waits for it), the end. */
export class Run {
  tl: gsap.core.Timeline;
  private done: Promise<void>;
  private finish!: () => void;
  private covered!: () => void;
  private coveredP = new Promise<void>((r) => (this.covered = r));
  private roomIn = false;
  private ended = false;
  constructor(private trip: Trip, private owner: string, private undo: () => void = () => {}) {
    this.done = new Promise<void>((r) => (this.finish = r));
    this.tl = gsap.timeline({ onComplete: () => this.end() });
  }
  /** a timeline of its own for a part of the trip (to be added to `tl`) */
  child(): gsap.core.Timeline {
    return gsap.timeline();
  }
  /** the tunnel covers the screen: the scene change may happen now; the trip waits for the room if it is not in yet */
  cover = (): void => {
    this.covered();
    if (!this.roomIn) this.tl.pause();
  };
  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.trip.dispose();
    release(BUNDLE, this.owner, true);
    this.finish();
  }
  /** `under` runs the moment the old scene goes and the room is there under the tunnel */
  show(under?: () => void): Way {
    const way = (async (fromRoot, toRoot) => {
      if (toRoot) toRoot.alpha = 0;
      await this.coveredP;
      // the tunnel covers the screen: the old scene goes, the room is there under it
      if (fromRoot) fromRoot.alpha = 0;
      if (toRoot) toRoot.alpha = 1;
      under?.();
      this.roomIn = true;
      if (this.tl.paused()) this.tl.resume();
      await this.done;
      if (fromRoot) fromRoot.alpha = 1;
    }) as Way;
    way.cancel = () => {
      if (this.ended) return;
      this.tl.kill();
      musicUnder("rest");
      this.undo();
      this.end();
    };
    return way;
  }
}

/** THE BLUE, shared by every way in: from `at` the tunnel dives (rush, swirl, the black heart) and covers the screen;
 * then it flies down to the wheel's heart and opens around the room, which comes in under it. What a way adds before
 * (the door's dive, the opening that grows from a point) is timed by the caller to end with the dive. */
function blue(tl: gsap.core.Timeline, run: Run, trip: Trip, at: number): void {
  const { tunnel } = trip;
  const V2 = E.dive;
  tl.to(tunnel, { speed: portalLook.tunnel.speed.dive, duration: V2.duration, ease: V2.ease }, at);
  // pulled in like into a black hole: everything starts to wheel round the dark heart
  tl.to(tunnel, { swirl: V2.swirl, duration: V2.duration, ease: V2.ease }, at);
  tl.to(tunnel, { holeIn: 1, duration: V2.hole.duration, ease: V2.ease }, at + V2.hole.at);
  tl.call(run.cover, [], at + V2.duration);
  // the flight: down the tunnel to the wheel's heart. It starts where the dive ends (one tween at a time on each of
  // the tunnel's speed and swirl, so they never fight) and glides straight there: no swerves, no bank
  const F = E.fly, flyAt = at + V2.duration;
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
  const A = E.arrive, arriveAt = at + A.after;
  cue(tl, "arrive", arriveAt, A.sound);
  tl.call(() => musicUnder("rest"), [], arriveAt);
  tl.call(() => {
    portalRoom.arrive?.();
    const h = portalRoom.heart?.() ?? tunnel.heart;
    trip.heart.position.set(h.x, h.y);
  }, [], arriveAt);
  tl.to(tunnel.base, { alpha: 0, duration: A.open.duration, ease: A.open.ease }, arriveAt);
  tl.to(tunnel, { rest: 0, duration: A.open.duration, ease: A.open.ease }, arriveAt);
  tl.to(tunnel, { holeIn: 0, swirl: 0, duration: A.open.duration, ease: A.open.ease }, arriveAt);
  // (not drawn ahead of its time: without this the heart's light stood in the screen's corner from the first frame)
  tl.fromTo(trip.heart, { alpha: A.heart.alpha }, { alpha: 0, duration: A.heart.duration, ease: A.heart.ease, immediateRender: false }, arriveAt);
  tl.fromTo(trip.heart, { width: A.heart.from, height: A.heart.from }, { width: A.heart.to, height: A.heart.to, duration: A.heart.duration, ease: A.heart.ease, immediateRender: false }, arriveAt);
  // the trip ends once everything in it has (the flight to the heart is the longest)
  tl.set({}, {}, Math.max(arriveAt + A.open.duration, flyAt + F.cruise + F.slow.duration));
}

/** THE WAY IN THROUGH THE DOOR. Starts at the tap, once the portal's pictures are up (a few frames); the Way it gives is
 * handed to the navigation, which calls it once the room is built: the room comes in under the tunnel when the tunnel
 * covers the screen. */
export async function enterRoom(spot: DoorSpot, L: Layout): Promise<Way> {
  const W = L.width, H = L.height;
  const owner = "portal:in";
  await acquire(BUNDLE, owner, undefined, true);
  const trip = new DoorTrip(W, H);
  const { hold } = trip;
  const f0 = spot.frameAt();
  // the lock of the small door on the screen: the big door starts exactly over it
  hold.position.set(f0.x + (D.lock.x - D.frame.w / 2) * f0.k, f0.y + (D.lock.y - D.frame.h / 2) * f0.k);
  hold.scale.set(f0.k);
  spot.away = true;
  const st = trip.stagePlace(L);
  const home = (): void => {
    spot.away = false;
    spot.dimKey(1);
  };
  const run = new Run(trip, owner, home);
  ceremony({ tl: run.tl, run, trip, st, key0: spot.keyAt(), turnFrom: E.key.turnFrom, dimKey: (al) => spot.dimKey(al), rise: false });
  return run.show(home);
}

/** What a way through the door gives the ceremony: the timeline it is written on (seconds from its start), the trip with
 * the door, where the door stands (`st`), where the key starts (`key0`: its bow's middle and its width on the screen) and
 * how it is turned there, the counter's key to dim. `rise`: there is no small door to start from (the first key): the big
 * door rises out of the dark at its place, and the dark is the caller's. */
export interface Ceremony {
  tl: gsap.core.Timeline; run: Run; trip: DoorTrip; st: { x: number; y: number; k: number };
  key0: { x: number; y: number; w: number }; turnFrom: number; dimKey(alpha: number): void; rise: boolean;
  /** the share of the waves of stars drawn into the doorway that come (1: all; less when the ceremony plays faster) */
  waves?: number;
}

/** THE DOOR'S CEREMONY, the same for every way through it: the key flies into the lock, presses in and turns; the click,
 * the rubies, the charge; the leaves swing open onto the tunnel, the camera dives through; then the blue. */
export function ceremony({ tl, run, trip, st, key0: k0, turnFrom, dimKey, rise, waves = 1 }: Ceremony): void {
  const { door: dr, hold, key, tunnel, fx } = trip;
  if (rise) {
    // no small door to come from: the big one rises out of the dark at its place
    const Ri = portalLook.firstKey.rise;
    tl.fromTo(hold, { alpha: 0, x: st.x, y: st.y + Ri.dy }, { alpha: 1, y: st.y, duration: Ri.duration, ease: Ri.ease }, Ri.at);
    tl.fromTo(hold.scale, { x: st.k * Ri.from, y: st.k * Ri.from }, { x: st.k, y: st.k, duration: Ri.duration, ease: Ri.ease }, Ri.at);
  } else {
    // tap: the door gives a touch and springs back, the home goes dark
    const T = E.tap;
    tl.to(trip.dim, { alpha: E.dim.alpha, duration: E.dim.duration, ease: E.dim.ease }, 0);
    tl.to(dr.scale, { x: T.squash[0], y: T.squash[1], duration: T.down, ease: T.downEase }, 0);
    tl.to(dr.scale, { x: T.rebound[0], y: T.rebound[1], duration: T.up, ease: T.upEase }, T.down);
    tl.to(dr.scale, { ...portalLook.whole, duration: T.settle }, T.down + T.up);
    // to the centre, whole inside the screen; then it keeps coming slowly closer until the dive
    const V = E.travel;
    tl.to(hold, { x: st.x, y: st.y, duration: V.duration, ease: V.ease }, V.at);
    tl.to(hold.scale, { x: st.k, y: st.k, duration: V.duration, ease: V.ease }, V.at);
  }
  const P = E.stage.push;
  tl.to(hold.scale, { x: st.k * P.k, y: st.k * P.k, duration: P.duration, ease: P.ease }, P.at);
  // the key leaves its counter and flies an arc to the keyhole
  const K = E.key;
  const kw = trip.keyW;
  const fly = { u: 0 };
  let frames = 0;
  const every = lite() ? K.trail.litePerFrames : K.trail.perFrames;
  // at the end of its flight the key's bow is the lock's bow, size for size
  const keyEnd = (D.lock.bow * st.k) / K.bow.share;
  tl.call(() => {
    dimKey(K.counterAlpha);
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
      trip.keyHalo.width = trip.keyHalo.height = kw * key.scale.x * K.bow.share * K.halo.k;
      key.rotation = (turnFrom + (K.turnTo - turnFrom) * fly.u) * D2R;
      frames += 1;
      if (frames % every === 0) fx.add({ art: "fx_glint", x: p.x, y: p.y, size: K.trail.size[0] + Math.random() * (K.trail.size[1] - K.trail.size[0]), life: K.trail.life, g: 0, vx: 0, vy: 0 });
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
  // in: the shaft shortens into the keyhole (it goes away from us), the hole darkens under it, the bow takes its place
  const I = K.insert;
  tl.to(key.scale, { x: (keyEnd * I.shrink) / kw, duration: I.duration, ease: I.ease }, I.at);
  tl.to(key, { rotation: 0, duration: I.duration, ease: I.ease }, I.at);
  tl.to(dr.shade, { alpha: I.shade, duration: I.duration, ease: I.ease }, I.at);
  tl.to(key, { alpha: 0, duration: I.duration, ease: I.ease }, I.at + I.duration * 0.5);
  tl.fromTo(trip.keyHalo, { alpha: 0 }, { alpha: K.halo.alpha, duration: K.halo.in }, K.at);
  tl.to(trip.keyHalo, { alpha: 0, duration: I.duration, ease: I.ease }, I.at);
  tl.fromTo(dr.bow, { alpha: 0 }, { alpha: 1, duration: I.duration, ease: I.ease }, I.at);
  // the pause before the turn: the bow is pressed in a touch
  const bow0 = dr.bow.scale.x;
  const Pr = E.press;
  tl.to(dr.bow.scale, { x: bow0 * Pr.to, y: bow0 * Pr.to, duration: Pr.duration, ease: Pr.ease }, Pr.at);
  // the key turns a quarter and springs back
  const U = E.turn;
  tl.to(dr.bow, { rotation: U.bowDeg * D2R, duration: U.duration, ease: U.ease }, U.at);
  tl.to(dr.bow.scale, { x: bow0, y: bow0, duration: U.springBack.duration, ease: U.springBack.ease }, U.at);
  // THE CLICK: a flash in the lock, a ring, sparks, a tick; the dial turns, the
  // rubies light, a light runs round the arch
  const C = E.click;
  cue(tl, "lock", C.at, C.sound);
  tl.call(() => {
    haptic("tap");
    const p = dr.toGlobal({ x: D.lock.x, y: D.lock.y });
    sparks(fx, p.x, p.y, C.sparks.n, C.sparks.power);
  }, [], C.at);
  // (not drawn ahead of its time: a `fromTo` in a timeline shows its start at once unless told not to)
  tl.fromTo(dr.clickRing, { alpha: C.ring.alpha }, { alpha: 0, duration: C.ring.duration, ease: C.ring.ease, immediateRender: false }, C.at);
  const r0 = dr.clickRing.scale.x;
  tl.fromTo(dr.clickRing.scale, { x: r0 * C.ring.from, y: r0 * C.ring.from }, { x: r0, y: r0, duration: C.ring.duration, ease: C.ring.ease }, C.at);
  tl.to(dr.ring, { rotation: U.ringDeg * D2R, duration: U.duration, ease: U.ringEase }, C.at);
  tl.to(dr.star, { rotation: U.starDeg * D2R, duration: U.duration, ease: U.ringEase }, C.at);
  // the lock's own four light with the crown, the last of the arch, and breathe too
  const crownAt = C.at + ((dr.rubies.length - 1) >> 1) * U.rubies.each;
  // the breath never ends, so it runs beside the timeline (inside it the trip would never be over); the trip's end stops it
  const breathe = (r: Sprite, k: number, at: number): void => {
    const Pu = D.rubyPulse;
    tl.call(() => void gsap.to(r.scale, { x: k * Pu.k, y: k * Pu.k, duration: Pu.beat, ease: Pu.ease, yoyo: true, repeat: -1 }), [], at);
  };
  dr.lockRubies.forEach((r, i) => {
    tl.to(r, { alpha: D.rubyAlpha, duration: U.rubies.duration, ease: U.rubies.ease }, crownAt);
    tl.to(dr.lockOns[i], { alpha: 1, duration: U.rubies.duration, ease: U.rubies.ease }, crownAt);
    const k = r.scale.x, Pu = D.rubyPulse;
    breathe(r, k, crownAt + U.rubies.duration + i * Pu.lag);
  });
  dr.rubies.forEach((r, i) => {
    // both sides at once, from the bottom up to the crown
    const n = dr.rubies.length - 1, step = Math.min(i, n - i);
    tl.to(r, { alpha: D.rubyAlpha, duration: U.rubies.duration, ease: U.rubies.ease }, C.at + step * U.rubies.each);
    tl.to(dr.rubyOns[i], { alpha: 1, duration: U.rubies.duration, ease: U.rubies.ease }, C.at + step * U.rubies.each);
    // lit, it breathes
    const k = r.scale.x, Pu = D.rubyPulse;
    breathe(r, k, C.at + step * U.rubies.each + U.rubies.duration + i * Pu.lag);
    // a glint flashes on the stone as it lights
    tl.call(() => {
      const p = dr.toGlobal({ x: D.rubies[i][0], y: D.rubies[i][1] }), Gl = D.rubyGlint;
      fx.add({ art: "fx_glint", x: p.x, y: p.y, size: Gl.size[0] + Math.random() * (Gl.size[1] - Gl.size[0]), life: Gl.life, g: 0, vx: 0, vy: 0 });
    }, [], C.at + step * U.rubies.each);
    // a tick in the hand as each pair lights; the crown's, the last, with sparks
    // (the first pair lights with the lock's click)
    if (i && i <= n - i) cue(tl, "count", C.at + step * U.rubies.each, U.rubies.sound.level, 1 + step * U.rubies.sound.higher);
    if (i <= n - i) tl.call(() => {
      haptic("tap");
      if (i !== n - i) return;
      const p = dr.toGlobal({ x: D.rubies[i][0], y: D.rubies[i][1] });
      sparks(fx, p.x, p.y, U.crown.sparks, U.crown.power);
    }, [], C.at + step * U.rubies.each);
  });
  // the combination: the dial swings back the other way
  tl.to(dr.ring, { rotation: U.dial.ringTo * D2R, duration: U.dial.duration, ease: U.dial.ease }, U.dial.at);
  tl.to(dr.star, { rotation: U.dial.starTo * D2R, duration: U.dial.duration, ease: U.dial.ease }, U.dial.at);
  // THE CHARGE: the lock winds up, its light and the seam's swell, the door trembles more and more
  const G = E.charge;
  tl.call(() => musicUnder("still"), [], G.at);
  tl.to(dr.ring, { rotation: G.ringTo * D2R, duration: G.duration, ease: G.ease }, G.at);
  tl.to(dr.star, { rotation: G.starTo * D2R, duration: G.duration, ease: G.ease }, G.at);
  // the light comes from behind the lock: a fan of rays grows and turns, the lock stays crisp before it
  const Au = D.lock.aura;
  tl.to(dr.aura, { alpha: Au.alpha, width: Au.to, height: Au.to, rotation: Au.turnDeg * D2R, duration: G.duration, ease: G.ease }, G.at);
  tl.to(dr.seam.scale, { x: `*=${G.seam}`, duration: G.duration, ease: G.ease }, G.at);
  trip.shake(tl, G.at, Array.from({ length: G.shakes + 1 }, (_, j) => {
    const a = j === G.shakes ? 0 : (G.shake * (j + 1)) / G.shakes;
    return [j % 2 ? a : -a, j % 3 ? -a / 2 : a / 2];
  }), G.duration / G.shakes);
  const run1 = { u: 0 };
  tl.to(dr.runner, { alpha: 1, duration: U.rubies.duration }, C.at);
  tl.to(run1, {
    u: 1, duration: U.runner.duration, ease: U.runner.ease,
    onUpdate: () => {
      const p = dr.along(run1.u);
      dr.runner.position.set(p.x, p.y);
      dr.runner.scale.set(U.runner.size / dr.runner.texture.width / hold.scale.x * st.k);
    },
  }, C.at);
  tl.to(dr.runner, { alpha: 0, duration: U.rubies.duration }, C.at + U.runner.duration);
  tl.to(dr.seam, { alpha: U.seam.to, duration: U.seam.duration, ease: U.seam.ease }, C.at);
  tl.call(() => {
    dr.seam.width = D.seam.glowW;
    dr.seam.height = O.bottom - O.top;
  }, [], 0);
  // THE MOMENT: the lock bursts into light, the leaves swing open onto the tunnel: the blue begins
  const R = E.release;
  const at = R.at + R.hold;
  cue(tl, "leaves", at);
  tl.call(() => {
    musicUnder("show");
    haptic("big");
    dr.arch.visible = true;
    tunnel.mask = dr.arch;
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
  const op = { a: 0, b: 0 };
  // a crack first, held: the light pours through; then they swing wide
  const Ck = R.leaves.crack, wide = at + Ck.duration + Ck.hold;
  tl.to(op, { a: Ck.to, b: Ck.to, duration: Ck.duration, ease: Ck.ease, onUpdate: () => { dr.open[0] = op.a; dr.open[1] = op.b; dr.shape(); } }, at);
  // the seam's light stays in the crack until the leaves go wide
  tl.to(dr.seam, { alpha: 0, duration: R.lock.gone }, wide);
  tl.to(op, { a: 1, duration: R.leaves.duration, ease: R.leaves.ease, onUpdate: () => { dr.open[0] = op.a; dr.shape(); } }, wide);
  tl.to(op, { b: 1, duration: R.leaves.duration, ease: R.leaves.ease, onUpdate: () => { dr.open[1] = op.b; dr.shape(); } }, wide + R.leaves.lag);
  tl.fromTo(dr.flare, { alpha: 1 }, { alpha: 0, duration: R.flare.duration, ease: R.flare.ease, immediateRender: false }, at);
  tl.fromTo(dr.flare.scale, { x: R.flare.w / dr.flare.texture.width / 2, y: R.flare.h / dr.flare.texture.height }, { x: (R.flare.w / dr.flare.texture.width) * 2, duration: R.flare.duration, ease: R.flare.ease }, at);
  for (const s of dr.shafts) {
    tl.to(s, { alpha: R.shafts.alpha, duration: R.lock.duration }, at);
    tl.to(s, { alpha: 0, duration: R.shafts.duration, ease: R.shafts.ease }, wide);
  }
  trip.shake(tl, at, R.shake, R.shakeStep);
  // the dive: into the arch, the door passes the screen's edges; then the tunnel is everything
  const V2 = E.dive;
  const Lg = E.lunge, pullAt = at + Lg.recoil.duration, pullEnd = pullAt + Lg.pull.duration;
  // the tunnel's dive ends with the pull, once the doorway has passed every edge of the screen and the unmasked tunnel
  // covers everything (so the scene swap and the glide to the wheel's heart never happen while the door is still visible)
  const diveAt = pullEnd - V2.duration;
  // the leaves have been the blow; the way in is one long breath
  cue(tl, "tunnel", pullEnd);
  // the dive begins with the spring forward: from there the door may pass the screen's edges
  tl.call(() => (trip.diving = true), [], wide);
  // the camera: it recoils as the leaves crack, springs forward as they swing wide, then lunges through
  const front = st.k * E.stage.push.k;
  tl.to(hold.scale, { x: front * Lg.recoil.k, y: front * Lg.recoil.k, duration: Lg.recoil.duration, ease: Lg.recoil.ease }, at);
  // sucked in: one pull straight from the recoil, drawn in faster and faster, and whipped through the doorway
  const back = front * Lg.recoil.k, grow = (st.k * Lg.pull.scale) / back, zoom = { p: 0 };
  tl.to(zoom, { p: 1, duration: Lg.pull.duration, ease: Lg.pull.ease, onUpdate: () => hold.scale.set(back * Math.pow(grow, zoom.p)) }, pullAt);
  // THE BURST, before the doorway: a jolt, and stars fly out of it past us
  const Cr = Lg.cross, burstAt = pullAt + Lg.pull.duration * Lg.pull.burst;
  trip.shake(tl, burstAt, Cr.shake, Cr.step);
  tl.call(() => {
    haptic("big");
    const c = dr.toGlobal({ x: D.lock.x, y: D.lock.y });
    for (let i = 0; i < Cr.stars; i++) {
      const a = (i / Cr.stars) * Math.PI * 2 + Math.random() * Cr.fan, v = Cr.speed[0] + Math.random() * (Cr.speed[1] - Cr.speed[0]);
      fx.add({ art: i % 2 ? "fx_star" : "fx_glint", x: c.x + Math.cos(a) * Cr.from, y: c.y + Math.sin(a) * Cr.from, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, size: Cr.size[0] + Math.random() * (Cr.size[1] - Cr.size[0]), life: Cr.life });
    }
  }, [], burstAt);
  // and everything round is sucked into the doorway: waves of stars spiral to its heart
  const Sk = Lg.suck;
  for (let wv = 0; wv < Sk.waves; wv++) if (Math.floor((wv + 1) * waves) > Math.floor(wv * waves)) tl.call(() => {
    const c = dr.toGlobal({ x: D.lock.x, y: D.lock.y });
    for (let i = 0; i < Sk.n; i++) {
      const more = 1 + ((Sk.grow - 1) * wv) / (Sk.waves - 1);
      const a = ((i + wv * Sk.turn) / Sk.n) * Math.PI * 2, d = (Sk.from[0] + Math.random() * (Sk.from[1] - Sk.from[0])) * more;
      fx.add({ art: i % 2 ? "fx_star" : "fx_glint", x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: (-Math.cos(a) * d) / Sk.life, vy: (-Math.sin(a) * d) / Sk.life, g: 0, size: (Sk.size[0] + Math.random() * (Sk.size[1] - Sk.size[0])) * more, life: Sk.life });
    }
  }, [], at + wv * Sk.every);
  tl.call(() => {
    dr.visible = false;
    tunnel.mask = null;
    dr.arch.visible = false;
    trip.dim.visible = false;
    trip.follow = false;
  }, [], pullEnd);
  blue(tl, run, trip, diveAt);
}

/** THE WAY IN WITHOUT A DOOR (the deck's summary «В КОМНАТУ», the first key): the blue is born at `from` (a point on the
 * screen): a light flares there, a round opening grows out of it over the whole screen with the tunnel in it, then the same
 * blue as through the door. `onCovered` runs when the opening covers the screen (the caller's own scene may go). */
export async function enterBlue(L: Pick<Layout, "width" | "height">, from: { x: number; y: number }, onCovered?: () => void): Promise<Way> {
  const W = L.width, H = L.height;
  const owner = "portal:through";
  await acquire(BUNDLE, owner, undefined, true);
  const trip = new Trip(W, H, false);
  const { tunnel, fx, heart } = trip;
  const run = new Run(trip, owner);
  const { tl } = run;
  const Th = portalLook.through, V2 = E.dive;
  // the tunnel shows through a round opening that grows out of the point
  const iris = new Graphics().circle(0, 0, Th.iris.r).fill({ color: palette.white });
  iris.position.set(from.x, from.y);
  iris.scale.set(Th.iris.start);
  trip.root.addChild(iris);
  tunnel.mask = iris;
  tunnel.visible = true;
  tunnel.at(from.x, from.y);
  heart.position.set(from.x, from.y);
  tl.fromTo(heart, { alpha: 0, width: 0, height: 0 }, { alpha: 1, width: Th.heart.size, height: Th.heart.size, duration: Th.heart.duration, ease: Th.heart.ease }, 0);
  tl.call(() => {
    haptic("big");
    sparks(fx, from.x, from.y, Th.sparks);
  }, [], Th.iris.at);
  cue(tl, "tunnel", Th.iris.at + V2.duration);
  const reach = Math.hypot(W, H);
  tl.to(trip.dim, { alpha: Th.dim.alpha, duration: Th.dim.duration, ease: Th.dim.ease }, 0);
  // a rim of light on the opening's edge, growing with it
  const rim = new Sprite(ringTex());
  rim.anchor.set(0.5);
  rim.blendMode = "add";
  rim.position.set(from.x, from.y);
  const rim1 = (Th.iris.r * 2 * Th.rim.k) / rim.texture.width;
  rim.scale.set(rim1 * Th.iris.start);
  trip.root.addChild(rim);
  tl.to(rim.scale, { x: (rim1 * reach) / Th.iris.r, y: (rim1 * reach) / Th.iris.r, duration: V2.duration, ease: V2.ease }, Th.iris.at);
  tl.fromTo(rim, { alpha: Th.rim.alpha }, { alpha: 0, duration: V2.duration, ease: V2.ease }, Th.iris.at);
  tl.to(iris.scale, { x: reach / Th.iris.r, y: reach / Th.iris.r, duration: V2.duration, ease: V2.ease }, Th.iris.at);
  tl.to(heart, { alpha: 0, duration: V2.duration, ease: V2.ease }, Th.iris.at);
  tl.call(() => {
    tunnel.mask = null;
    iris.visible = false;
    onCovered?.();
  }, [], Th.iris.at + V2.duration);
  blue(tl, run, trip, Th.iris.at);
  return run.show();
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
    // the tunnel shows through a round opening that grows out of the wheel's heart (starts at a tiny non-zero scale
    // when the iris opens: scale 0 is degenerate triangles on Metal and a hidden tunnel's mask can lose its batches)
    const iris = new Graphics().circle(0, 0, B.iris.r).fill({ color: palette.white });
    iris.position.set(h0.x, h0.y);
    iris.scale.set(portalLook.through.iris.start);
    iris.visible = false;
    trip.root.addChild(iris);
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
    tl.call(() => {
      iris.visible = true;
      tunnel.mask = iris;
      tunnel.visible = true;
      sparks(fx, h0.x, h0.y, B.sparks);
    }, [], B.iris.at);
    // the opening grows over the whole screen, the tunnel speeds up and turns
    const I = B.iris, reach = Math.hypot(W, H);
    cue(tl, "tunnel", I.at + I.duration);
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
