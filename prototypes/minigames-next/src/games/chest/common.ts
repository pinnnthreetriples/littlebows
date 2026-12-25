// Shared bits of the chest scene: the one text helper, the environment every part gets, small helpers.
import type gsap from "gsap";
import type { Container } from "pixi.js";
import { triesToPay } from "../../services/game";
import { t as tr, type Key } from "../../services/i18n";
import { notice } from "../../ui/notice";
import { chestLook } from "../../design/parts/chest";
import type { ArtName } from "../../design/art";
import type { Emitter } from "../../fx/particles";
import { settings } from "../../core/quality";
import { quality } from "../../design/tokens";

// Russian fallbacks keep the scene readable until docs/new-keys-chest.json is merged into src/i18n/.
const FALLBACK: Record<string, string> = {
  "chest.count": "{n} ВИДЕО",
  "chest.netError": "Нет связи. Попробуй ещё раз",
};
/** One text by key: existing keys come from src/i18n, new ones from docs/new-keys-chest.json once merged. */
export const tk = (k: string, v?: Record<string, string | number>): string => {
  try {
    return tr(k as Key, v);
  } catch {
    return (FALLBACK[k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(v?.[n] ?? ""));
  }
};

/** A purchase made for the chests that brought fewer tries than they cost says how many more they ask for (`had`: the tries before it;
 *  none came yet: the payment's own plate says it). */
export function sayShort(need: number, had: number): void {
  const n = triesToPay();
  if (n > had && n < need) notice("tries", tk("trio.needTries", { n: need - n }));
}

export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export interface Env {
  /** layout stage: 390 wide, `h` tall, centre x = cx */
  w: number; h: number; cx: number;
  /** everything that follows the camera (rays, chest, cards) and a layer above it that does not */
  world: Container; ui: Container;
  /** particles above everything */
  fx: Emitter;
  /** runs `fn` inside the scene's gsap context, so its tweens die with the scene */
  run: <T>(fn: () => T) => T;
  ctx: gsap.Context;
}

/** A few pictures thrown from a point. High and ultra throw them all (the approved look); low and lite fewer. */
export function spray(env: Env, n: number, art: ArtName, x: number, y: number, power = 1): void {
  const m = Math.max(1, Math.round(n * Math.min(1, settings().particles / quality.high.particles)));
  for (let i = 0; i < m; i++) {
    const F = chestLook.fx.spray, a = Math.random() * Math.PI * 2, v = rnd(F.vMin, F.vMax) * power * F.vK;
    env.fx.add({ art, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, size: rnd(F.sizeMin, F.sizeMax), life: rnd(F.lifeMin, F.lifeMax), fade: F.fade, delay: Math.random() * F.delayMax });
  }
}

/** Stops every tween on an object and its children (a destroyed object must not be written to by a late tween). */
export function killDeep(c: Container, g: typeof gsap): void {
  g.killTweensOf(c);
  g.killTweensOf(c.scale);
  g.killTweensOf(c.position);
  for (const k of c.children) killDeep(k as Container, g);
}
