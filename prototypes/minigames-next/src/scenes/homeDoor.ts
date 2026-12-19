// THE DOOR OF THE SECRET ROOM: it pops out of the night wheel's heart on the home's second slide (scenes/homeSlide.ts)
// and is the one the way in opens (fx/portal.ts); the first key's scene shows a big one (games/chest/firstKey.ts) and its
// flight through it (old shell/door.js). Built once the room bundle is in. The room itself is scenes/room.ts.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import { layers } from "../core/app";
import { haptic } from "../core/telegram";
import { tex } from "../core/assets";
import { ease, palette } from "../design/tokens";
import { roomLook } from "../design/parts/room";
import { haloNight, glow as glowTex } from "../fx/textures";
import { portalLook } from "../design/parts/portal";
import { pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";

/** The door of the secret room and the flight through it (old shell/door.js). Built once the room bundle is in. */
export class HomeDoor extends Container {
  private glow = new Sprite(haloNight());
  private box = new Container({ label: "doorBox" });
  /** the door picture in its own pixels (design/parts/portal.ts), scaled into the box's 300 × 374 */
  private art = new Container({ label: "doorArt" });
  private leaves: Sprite[] = [];
  /** a leaf's own width scale (shut) */
  private leafK = 1;
  private hole = new Container({ label: "hole" });
  private holeHalo = new Sprite(haloNight());
  private seam = new Sprite(glowTex());
  /** big: the pictures for a door shown large (the first-key scene); the home's own door is small */
  constructor(onTap: () => void, big = false) {
    super({ label: "door" });
    const D = roomLook.door;
    const L = D.layout;
    const P = portalLook.door, O = P.opening;
    const name = (n: "dr2_frame" | "dr2_leaf" | "dr2_lock_ring" | "dr2_lock_star") => tex(big ? n : (`${n}_s` as const));
    const k = L.frame.w / P.frame.w;
    this.art.scale.set(k);
    // the night through the doorway (baked with its arched top), under the two leaves
    const iw = (O.x1 - O.x0) * k, ih = (O.bottom - O.top) * k, ir = O.r * k;
    const inner = atlasPiece(iw, ih, (c) => {
      c.beginPath();
      c.moveTo(0, ih);
      c.lineTo(0, ir);
      c.arc(ir, ir, ir, Math.PI, 0);
      c.lineTo(iw, ih);
      c.closePath();
      c.clip();
      const sky = tex("nb_bg").source.resource as CanvasImageSource & { width: number; height: number };
      const s = Math.max(iw / sky.width, ih / sky.height);
      const sw = sky.width * s, sh = sky.height * s;
      c.drawImage(sky, (iw - sw) / 2, (ih - sh) * L.skyShiftY, sw, sh);
    });
    const sky = new Sprite(inner);
    sky.position.set(O.x0, O.top);
    sky.scale.set(k ** -1);
    this.art.addChild(sky);
    const ov = P.leafOver;
    for (const side of [0, 1]) {
      const lf = new Sprite(name("dr2_leaf"));
      lf.anchor.set(0, 0);
      lf.width = O.cx - O.x0 + ov;
      lf.height = O.bottom - O.top + ov * 2;
      this.leafK = lf.scale.x;
      if (side) lf.scale.x *= -1;
      lf.position.set(side ? O.x1 + ov : O.x0 - ov, O.top - ov);
      this.leaves.push(lf);
      this.art.addChild(lf);
    }
    this.seam.anchor.set(0.5);
    this.seam.tint = palette.cyan1;
    this.seam.blendMode = "add";
    this.seam.position.set(O.cx, (O.top + O.bottom) / 2);
    this.seam.width = L.seam.w / k;
    this.seam.height = O.bottom - O.top;
    const frame = new Sprite(name("dr2_frame"));
    frame.width = P.frame.w;
    frame.height = P.frame.h;
    this.holeHalo.anchor.set(0.5);
    this.holeHalo.width = this.holeHalo.height = L.hole.halo / k;
    this.holeHalo.blendMode = "add";
    const ring = new Sprite(name("dr2_lock_ring"));
    const star = new Sprite(name("dr2_lock_star"));
    for (const [s, w] of [[ring, P.lock.ring], [star, P.lock.star]] as const) {
      s.anchor.set(0.5);
      s.width = s.height = w;
    }
    this.hole.addChild(this.holeHalo, ring, star);
    this.hole.position.set(P.lock.x, P.lock.y);
    this.art.addChild(this.seam, this.hole, frame);
    this.box.addChild(this.art);
    this.box.pivot.set(L.pivot.x, L.pivot.y);
    this.box.scale.set(L.restScale);
    this.glow.anchor.set(0.5);
    this.glow.width = this.glow.height = L.glowSize;
    this.glow.blendMode = "add";
    // the press is on a layer of its own: `pressable` shrinks and releases to the scale its container had when it was made, and
    // the home sets this door's own scale (the wheel's size) after that: released, the door would grow to its unscaled size
    const press = new Container({ label: "doorPress" });
    press.addChild(this.glow, this.box);
    this.addChild(press);
    pressable(press, onTap, { scale: L.press.scale, hit: { ...L.press.hit } });
  }
  /** the frame's centre on the screen and its scale (frame picture px → screen px) */
  frameAt(): { x: number; y: number; k: number } {
    const F = portalLook.door.frame;
    const p = this.art.toGlobal({ x: F.w / 2, y: F.h / 2 });
    return { x: p.x, y: p.y, k: this.art.worldTransform.a };
  }
  /** the door alone: it takes no taps (the home's tap is the night wheel's; the first key's scene has none) */
  bare(): void {
    this.eventMode = "none";
  }
  holeAt(): { x: number; y: number } {
    return this.hole.getGlobalPosition();
  }
  /** the keyhole flares as the key turns */
  flare(k: number, duration: number): void {
    gsap.to(this.holeHalo, { alpha: 1, duration, ease: ease.linear });
    gsap.fromTo(this.holeHalo.scale, { x: this.holeHalo.scale.x, y: this.holeHalo.scale.y }, { x: this.holeHalo.scale.x * k, y: this.holeHalo.scale.y * k, duration });
  }
  update(t: number): void {
    const I = roomLook.door.idle;
    this.y = this.baseY - I.bobAmp * (0.5 - 0.5 * Math.cos((t / I.bobPeriod) * Math.PI * 2));
    this.glow.scale.set((roomLook.door.layout.glowSize / this.glow.texture.width) * (1 + I.glowSwell * (0.5 - 0.5 * Math.cos((t / I.glowPeriod) * Math.PI * 2))));
    this.seam.alpha = I.seamAlphaBase + I.seamAlphaAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed));
    this.seam.scale.x = (roomLook.door.layout.seam.w / this.art.scale.x / this.seam.texture.width) * (I.seamWidthBase + I.seamWidthAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed)));
    this.hole.rotation = I.holeTurn * Math.sin(t * I.holeTurnSpeed);
    this.holeHalo.alpha = I.haloAlphaBase + I.haloAlphaAmp * Math.sin(t * I.haloSpeed);
  }
  baseY = 0;
  /**
   * The flight: a full-size copy of this door comes to the screen centre on the flight layer, the keyhole flares,
   * the leaves swing open, the door rushes past the camera into the light (the first key's scene); resolves when the light covers
   * the screen (the room then starts under it).
   */
  flight(W: number, H: number): Promise<void> {
    const F = roomLook.door.flight;
    const g = this.box.getGlobalPosition();
    const k0 = this.box.worldTransform.a;
    const fl = new Container({ label: "flight" });
    const bg = new Sprite(Texture.WHITE);
    bg.tint = palette.night5;
    bg.width = W;
    bg.height = H;
    bg.alpha = 0;
    const light = new Sprite(haloNight());
    light.anchor.set(0.5);
    light.position.set(W / 2, H * F.lightY);
    light.width = light.height = Math.hypot(W, H) * F.lightSize;
    light.alpha = 0;
    fl.addChild(bg, light);
    layers.flight.addChild(fl);
    // the real door goes up to the flight layer for the trip
    const box = this.box;
    const parent = box.parent!;
    fl.addChild(box);
    box.position.set(g.x, g.y);
    box.scale.set(k0);
    this.visible = false;
    const k = Math.min(F.maxK, W / F.refW, H / F.refH) * F.margin;
    return new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: () => {
        {
          parent.addChild(box);
          box.position.set(0, 0);
          box.scale.set(F.restScale);
          box.alpha = 1;
          this.leaves.forEach((l, i) => (l.scale.x = this.leafK * (i ? -1 : 1)));
          this.hole.alpha = 1;
          this.hole.scale.set(F.holeRestScale);
          this.visible = true;
          // only its own layer goes: the blue of the way in may still be over it (the first key's scene)
          fl.destroy({ children: false });
        }
      } });
      tl.to(bg, { alpha: 1, duration: F.bgIn.duration, ease: F.bgIn.ease }, F.bgIn.at);
      tl.to(box, { x: W / 2, y: H * F.landY + F.landDrop * k, duration: F.landPos.duration, ease: F.landPos.ease }, F.landPos.at);
      tl.to(box.scale, { x: k, y: k, duration: F.landScale.duration, ease: F.landScale.ease }, F.landScale.at);
      tl.to(this.holeHalo.scale, { x: this.holeHalo.scale.x * F.haloFlare.scale, y: this.holeHalo.scale.y * F.haloFlare.scale, duration: F.haloFlare.duration, ease: F.haloFlare.ease }, F.haloFlare.at);
      tl.add("open", F.openAt);
      tl.to(this.hole.scale, { x: F.holeShrink.to, y: F.holeShrink.to, duration: F.holeShrink.duration, ease: F.holeShrink.ease }, F.holeShrink.at);
      tl.to(this.hole, { alpha: 0, duration: F.holeFade.duration, ease: F.holeFade.ease }, F.holeFade.at);
      tl.to(this.seam.scale, { x: this.seam.scale.x * F.seamWiden.scale, duration: F.seamWiden.duration, ease: F.seamWiden.ease }, F.seamWiden.at);
      // a leaf turning on its hinge, seen from the front, is its width shrinking to the hinge
      tl.to(this.leaves[0].scale, { x: this.leafK * F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
      tl.to(this.leaves[1].scale, { x: -this.leafK * F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
      tl.to(light, { alpha: 1, duration: F.lightIn.duration, ease: F.lightIn.ease }, "open");
      tl.to(box.scale, { x: k * F.rush.scale, y: k * F.rush.scale, duration: F.rush.duration, ease: F.rush.ease }, `open+=${F.rush.gap}`);
      tl.to(box, { alpha: 0, duration: F.rush.duration, ease: F.rush.ease }, `open+=${F.rush.gap}`);
      tl.call(() => haptic("big"), [], `open+=${F.hapticGap}`);
      // the light covers the screen: the room is swapped in under it, then the light lets go
      tl.call(resolve, [], `open+=${F.coverGap}`);
      tl.to(fl, { alpha: 0, duration: F.lightOut.duration, ease: F.lightOut.ease }, `open+=${F.lightOut.gap}`);
    });
  }
}
