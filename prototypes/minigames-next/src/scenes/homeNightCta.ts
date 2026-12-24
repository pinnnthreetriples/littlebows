// The night slide's small parts. The KEY TAG hangs on the door under its lock (with a panel beside the door: in it, in the ticket's place): a key and how many the player has (with none:
// 0/1, what is missing); the key that flies to the lock leaves from it. The EDGE TAB on the day slide is the way to the
// door: a capsule sticking out of the screen's edge at the wheel's middle with a chevron pointing out.
import { Container, Rectangle, Sprite } from "pixi.js";
import { palette, hex, touch } from "../design/tokens";
import { slideLook } from "../design/parts/slide";
import { glow as glowTex } from "../fx/textures";
import { capsule } from "../ui/pixi/frames";
import { pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { num } from "../services/i18n";
import { TAU } from "../fx/curves";

const P = slideLook.keyTag, T = slideLook.tab;

export class KeyTag extends Container {
  /** the breath scales this */
  private hopper = new Container({ label: "keyTag" });
  private count = new Sticker({ text: "0", role: "num" });
  private key = pic("nt_key", P.keyPic);
  private bg = capsule(P.minW, P.h);

  constructor() {
    super({ label: "nightKeyTag" });
    this.hopper.addChild(this.bg, this.key, this.count);
    this.addChild(this.hopper);
    this.setKeys(1);
  }

  /** the keys' number (Infinity for the owner's practice: «∞»); with none it counts what is missing: 0/1 */
  setKeys(n: number): void {
    const t = n === 0 ? "0/1" : num(n);
    if (this.count.text !== t) this.count.text = t;
    // the key and its number in a row at the tag's middle
    const text = this.count, total = P.keyPic + P.gap + text.textWidth, left = -total / 2;
    const w = Math.max(P.minW, Math.ceil(total) + P.pad * 2);
    this.bg.resize(w, P.h);
    this.bg.position.set(-w / 2, -P.h / 2);
    this.hitArea = new Rectangle(-w / 2, -touch.min / 2, w, touch.min);
    this.key.position.set(left + P.keyPic / 2, 0);
    text.position.set(left + P.keyPic + P.gap + text.textWidth / 2, 0);
  }

  /** the tag's key on the screen (the flight starts there) */
  keyAt(): { x: number; y: number; w: number } {
    const p = this.key.getGlobalPosition();
    return { x: p.x, y: p.y, w: this.key.width * this.worldTransform.a };
  }
  /** the tag's key goes to an outline while its twin flies (the number stays: the key is spent in the room) */
  dimKey(alpha: number): void {
    this.key.alpha = alpha;
  }
  /** the tag on the screen (the checks) */
  body(): Rectangle {
    return this.bg.getBounds().rectangle;
  }
  /** it breathes */
  live(t: number): void {
    this.hopper.scale.set(P.rest + P.breath * Math.sin((t / P.period) * TAU));
  }
}

/** The arrow «›» baked once (smooth edges): white with a dark outline, as the round arrow buttons of the plates. */
let chevron: ReturnType<typeof atlasPiece> | null = null;
function chevronTex(): ReturnType<typeof atlasPiece> {
  const C = T.pointer;
  return (chevron ??= atlasPiece(C.w, C.h, (c) => {
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const [width, color] of [[C.line + 2 * C.outline, C.edge], [C.line, C.fill]] as const) {
      c.lineWidth = width;
      c.strokeStyle = hex(color);
      c.beginPath();
      for (let i = 0; i < C.pts.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, C.pts[i], C.pts[i + 1]);
      c.stroke();
    }
  }));
}

/** The edge tab to the door: `side` 1 at the right edge, -1 at the left. Its origin is the screen's edge point at the wheel's
 *  middle; the capsule lies half behind the edge: a key on night-blue glass. */
export class EdgeTab extends Container {
  private light = new Sprite(glowTex());
  private cap: ReturnType<typeof capsule>;
  private chev = new Sprite(chevronTex());
  private icon: Sprite;
  private v = T.visible;
  /** 1 at the right edge, -1 at the left (right-to-left) */
  private at: 1 | -1 = 1;
  constructor(side: 1 | -1, go: () => void) {
    super({ label: "edgeTabNight" });
    this.light.anchor.set(0.5);
    this.light.blendMode = "add";
    this.light.tint = palette[T.glow.tint];
    this.light.width = T.glow.w;
    this.light.height = T.glow.h;
    this.cap = capsule(T.w, T.h);
    this.icon = pic(T.icon.art, T.icon.pic);
    this.chev.anchor.set(0.5);
    this.addChild(this.light, this.cap, this.icon, this.chev);
    pressable(this, go);
    this.eventMode = "none";
    this.side = side;
  }

  /** its key: a won one flies there */
  get mark(): Container {
    return this.icon;
  }
  get side(): 1 | -1 {
    return this.at;
  }
  set side(side: 1 | -1) {
    const v = this.v;
    this.at = side;
    this.light.position.set(side * -v / 2, 0);
    this.cap.position.set(side > 0 ? -v : v - T.w - this.under, -T.h / 2);
    this.icon.position.set(side * -T.icon.x, 0);
    this.chev.scale.x = side;
    this.chev.position.set(side * -T.pointer.x, 0);
    this.hitArea = new Rectangle(side > 0 ? -v : 0, -T.zone / 2, v, T.zone);
  }

  /** `k`: how far out it is (0 hidden behind the edge … 1 at its place); `t` the clock: the nudge outward and the breath */
  live(k: number, t: number, lit = false): void {
    const u = (t % T.period) / T.period;
    const hop = u < T.len ? Math.sin((u / T.len) * Math.PI) * T.nudge : 0;
    this.x = this.edge + this.side * ((1 - k) * (T.visible + T.glow.w / 2) + hop * k);
    this.light.alpha = T.glow.alpha * (lit ? T.glow.lit : 1) * k * (1 - T.glow.breath + T.glow.breath * (0.5 + 0.5 * Math.sin((t / T.glow.period) * TAU)));
    this.visible = k > 0;
  }
  /** the x of the edge it sticks out of: the safe zone's */
  edge = 0;
  /** how much of the screen is past that edge, under the notch: the capsule goes on to the screen's own edge */
  set past(px: number) {
    if (px === this.under) return;
    this.under = px;
    this.cap.resize(T.w + px, T.h);
    this.side = this.at;
  }
  private under = 0;
  /** the capsule on the screen (the checks read it) */
  body(): Rectangle {
    return this.cap.getBounds().rectangle;
  }
  /** the part of the capsule on the player's side of the edge (the tutorial lights it) */
  inSight(): { x: number; y: number; w: number; h: number } {
    const b = this.body(), e = this.edge, x = this.at > 0 ? Math.min(b.x, e) : e;
    return { x, y: b.y, w: (this.at > 0 ? e : Math.max(b.right, e)) - x, h: b.height };
  }
}
