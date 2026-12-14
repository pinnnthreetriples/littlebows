// Candidate hubs for the night wheel (design/parts/hubs.ts): built from the game's own art in layers, each layer with
// its own motion. Demo only (?hub=1|2|3) until the owner picks one; the wheel's own hub is not drawn under it.
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { hubsLook } from "../../design/parts/hubs";
import { palette, rgba } from "../../design/tokens";
import { atlasPiece } from "../../ui/pixi/atlas";
import { blit } from "../../ui/pixi/painter";
import type { ArtName } from "../../design/art";
import { pic } from "../../ui/pixi/kit";

const L = hubsLook;
const D2R = Math.PI / 180;

/** an art piece baked once in the night colours (its red turned violet) */
const nightCache = new Map<string, Texture>();
function night(name: ArtName, w: number, inner = 0): Sprite {
  const t0 = tex(name);
  const h = (w * t0.frame.height) / t0.frame.width;
  let t = nightCache.get(name + w);
  if (!t) {
    t = atlasPiece(w, h, (c) => {
      // inner > 0: only the centre inside that share of the radius changes colour (a gold frame stays gold)
      if (inner) {
        blit(c, name, 0, 0, w, h);
        c.save();
        c.beginPath();
        c.arc(w / 2, h / 2, (w / 2) * inner, 0, Math.PI * 2);
        c.clip();
        c.clearRect(0, 0, w, h);
      }
      c.filter = L.night.filter;
      blit(c, name, 0, 0, w, h);
      c.filter = "none";
      if (inner) c.restore();
    });
    nightCache.set(name + w, t);
  }
  const s = new Sprite(t);
  s.anchor.set(0.5);
  return s;
}

export class RoomHub extends Container {
  private sun = pic("hb_sun", L.sun);
  private ring: Sprite;
  private parts: ((t: number, theta: number) => void)[] = [];
  constructor(kind: 1 | 2 | 3) {
    super({ label: "roomHub" });
    this.eventMode = "none";
    this.ring = night("hb_ring", L.ring, L.ringInner);
    this.addChild(this.sun, this.ring);
    if (kind === 1) {
      const J = L.jewel;
      const gem = night("hb_ruby", J.gem);
      const glow = night("hb_ruby", J.gem);
      glow.blendMode = "add";
      const prong = pic("hb_prong", J.prong);
      this.addChild(gem, prong, glow);
      this.parts.push((t, th) => {
        gem.rotation = th * J.turn;
        gem.scale.set((J.gem / gem.texture.width) * (1 + L.breath.k * Math.sin(t * L.breath.speed)));
        glow.rotation = gem.rotation;
        glow.scale.copyFrom(gem.scale);
        glow.alpha = J.glow.base + J.glow.amp * Math.sin(t * J.glow.speed);
        prong.rotation = th + Math.PI / 4;
      });
    } else if (kind === 2) {
      const M = L.moon;
      const sky = new Sprite(atlasPiece(M.sky.r * 2, M.sky.r * 2, (c) => {
        const g = c.createRadialGradient(M.sky.r, M.sky.r, 0, M.sky.r, M.sky.r, M.sky.r);
        for (const [o, col, a] of M.sky.stops) g.addColorStop(o, rgba(col, a));
        c.fillStyle = g;
        c.beginPath();
        c.arc(M.sky.r, M.sky.r, M.sky.r, 0, Math.PI * 2);
        c.fill();
      }));
      sky.anchor.set(0.5);
      const moon = pic("nt_moon", M.moon);
      moon.position.set(M.x, M.y);
      const stars = M.stars.map((s) => {
        const p = pic("fx_star", s.size);
        p.position.set(s.x, s.y);
        p.tint = palette.gold2;
        return p;
      });
      this.addChild(sky, moon, ...stars);
      this.parts.push((t) => {
        moon.rotation = M.rock.deg * D2R * Math.sin(t * M.rock.speed);
        stars.forEach((p, i) => {
          const k = M.twinkle.min + (1 - M.twinkle.min) * (0.5 + 0.5 * Math.sin(t * M.twinkle.speed + M.stars[i].phase));
          p.alpha = k;
          p.scale.set((M.stars[i].size / p.texture.width) * (M.twinkle.grow0 + (1 - M.twinkle.grow0) * k));
        });
      });
    } else {
      const C = L.crown;
      const t0 = tex("nt_key_gem_xl");
      const fr = t0.frame;
      const gem = new Sprite(new Texture({ source: t0.source, frame: new Rectangle(fr.x, fr.y, fr.width * C.gem.frameW, fr.height) }));
      gem.anchor.set(0.5);
      gem.scale.set(C.gem.w / gem.texture.width);
      gem.y = C.gem.y;
      const crown = pic("pp_crown", C.crown.w);
      crown.y = C.crown.y;
      this.addChild(gem, crown);
      this.parts.push((t) => {
        gem.rotation = C.gem.turn.deg * D2R * Math.sin(t * C.gem.turn.speed);
        gem.scale.set((C.gem.w / gem.texture.width) * (1 + L.breath.k * Math.sin(t * L.breath.speed)));
        crown.y = C.crown.y + C.crown.bob.px * Math.sin(t * C.crown.bob.speed);
      });
    }
  }
  update(t: number, theta: number): void {
    this.sun.rotation = -theta * L.sunTurn + t * L.sunDrift;
    this.ring.rotation = theta;
    for (const f of this.parts) f(t, theta);
  }
}
