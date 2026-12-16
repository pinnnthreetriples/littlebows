// The turbo button's blast (owner 2026-12-15: «кнопка должна эффектно взорваться»): shards of its glass, stars and glints
// thrown from its face. One small pool of sprites made once (at most `blast.pool`, the quality level thins the spray),
// stepped by the frame clock, no tween per piece. The glass pieces are the button's own picture (red lacquer; the room's
// repainted sapphire), the stars and glints are the game's, tinted in the button's colours. Screen pixels.
import { Container, Sprite, type Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { settings } from "../../core/quality";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { repaint } from "../../fx/textures";

const B = turboLook.salute.blast;
const rnd = (r: readonly [number, number]): number => r[0] + Math.random() * (r[1] - r[0]);

type Kind = "shards" | "stars" | "glints";
interface Piece { s: Sprite; kind: Kind; x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; max: number; size: number; live: boolean }

export class ButtonBurst extends Container {
  private pieces: Piece[] = [];

  constructor(private night: boolean) {
    super({ label: "buttonBurst" });
    this.eventMode = "none";
    // the glass first (drawn normally), then the added light: one change of blend for the whole spray
    const glass: Texture = night ? repaint(turboLook.button.glass) : tex(turboLook.button.glass);
    const add = (kind: Kind, art: Texture, n: number, blend: boolean): void => {
      for (let i = 0; i < n; i++) {
        const s = new Sprite(art);
        s.anchor.set(0.5);
        if (blend) s.blendMode = "add";
        s.visible = false;
        this.pieces.push({ s, kind, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, life: 0, max: 1, size: 1, live: false });
        this.addChild(s);
      }
    };
    const rest = B.pool - B.shards.n;
    const stars = Math.round((rest * B.stars.n) / (B.stars.n + B.glints.n));
    add("shards", glass, B.shards.n, false);
    add("stars", tex("fx_star"), stars, true);
    add("glints", tex("fx_glint"), rest - stars, true);
  }

  /** the button bursts: `w` wide, its face at (x, y) of the screen */
  blast(x: number, y: number, w: number): void {
    const q = settings().particles, tints = this.night ? B.night : null;
    const per = new Map<Kind, number>();
    for (const p of this.pieces) {
      const C = B[p.kind], want = Math.max(2, Math.round(C.n * q)), got = per.get(p.kind) ?? 0;
      if (p.live || got >= want) continue;
      per.set(p.kind, got + 1);
      // from the button's face, thrown out from its middle, a wide button throws more sideways than up (squashed in y)
      p.x = x + (Math.random() - 0.5) * w * B.spread.w;
      p.y = y + (Math.random() - 0.5) * B.spread.y;
      const a = Math.atan2((p.y - y) * 3, p.x - x) + (Math.random() - 0.5) * B.spread.angle, v = rnd(C.v);
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - C.lift;
      p.rot = Math.random() * Math.PI * 2;
      p.vr = (Math.random() - 0.5) * 2 * C.spin;
      p.max = p.life = rnd(C.life);
      p.size = rnd(C.size);
      p.live = true;
      if (p.kind === "stars") p.s.tint = palette[tints ? tints.star : B.stars.tint];
      else if (p.kind === "glints") p.s.tint = palette[tints ? tints.glint : B.glints.tint];
    }
  }

  /** every frame (ms) */
  step(dt: number): void {
    const d = dt / 1000;
    for (const p of this.pieces) {
      if (!p.live) continue;
      p.life -= d;
      if (p.life <= 0) {
        p.live = false;
        p.s.visible = false;
        continue;
      }
      const C = B[p.kind], k = Math.exp(-C.drag * d);
      p.vx *= k;
      p.vy = p.vy * k + C.g * d;
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.rot += p.vr * d;
      const s = p.s;
      s.visible = true;
      s.position.set(p.x, p.y);
      s.rotation = p.rot;
      s.scale.set(p.size / s.texture.width);
      const u = p.life / p.max;
      // shards keep whole to the end of their flight and shrink out; the light thins out
      s.alpha = p.kind === "shards" ? Math.min(1, u * 3) : u;
    }
  }

  get busy(): boolean {
    return this.pieces.some((p) => p.live);
  }
}
