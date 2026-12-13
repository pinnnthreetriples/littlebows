// Small building blocks every Pixi screen uses: a picture at a width, press feedback (SPEC §5: .96 in 80 ms, back in
// 140 ms, a light haptic), plain text in a type role.
import gsap from "gsap";
import { Container, Sprite, Text, type ContainerChild } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ease, palette, time, touch, type as T, type ColorName, type TypeRole } from "../../design/tokens";
import { pixiFamilies } from "../../design/fonts";
import { tex } from "../../core/assets";
import { haptic } from "../../core/telegram";

/** A picture `w` CSS px wide (height keeps the art's proportions), anchored at (ax, ay). */
export function pic(name: ArtName, w: number, ax = 0.5, ay = 0.5): Sprite {
  const s = new Sprite(tex(name));
  s.anchor.set(ax, ay);
  s.scale.set(w / s.texture.width);
  return s;
}

/** Plain text in a type role (DOM-like text: names, lines, captions). */
export function label(text: string, role: TypeRole, color: ColorName, opts: { align?: "left" | "center" | "right"; wrap?: number; upper?: boolean; track?: number; shadow?: ColorName } = {}): Text {
  const r = T[role];
  const t = new Text({
    text: opts.upper ? text.toUpperCase() : text,
    style: {
      fontFamily: pixiFamilies(r.family),
      fontSize: r.size,
      fontWeight: String(r.weight) as "800",
      lineHeight: r.line,
      fill: palette[color],
      align: opts.align ?? "left",
      letterSpacing: opts.track ?? 0,
      wordWrap: !!opts.wrap,
      wordWrapWidth: opts.wrap ?? 0,
      dropShadow: opts.shadow ? { color: palette[opts.shadow], alpha: 1, blur: 0, distance: 1, angle: Math.PI / 2 } : undefined,
    },
    resolution: Math.min(2, devicePixelRatio || 1) * 1.25,
  });
  t.anchor.set(opts.align === "center" ? 0.5 : opts.align === "right" ? 1 : 0, 0.5);
  return t;
}

/** Makes a container a button: hit area at least 48×48, press scale and haptic, tap → fn. */
export function pressable(c: Container, fn: () => void, { scale = touch.pressScale, hit }: { scale?: number; hit?: { x: number; y: number; w: number; h: number } } = {}): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  if (hit) {
    const w = Math.max(touch.min, hit.w), h = Math.max(touch.min, hit.h);
    c.hitArea = { contains: (x: number, y: number) => x >= hit.x - (w - hit.w) / 2 && x <= hit.x + hit.w + (w - hit.w) / 2 && y >= hit.y - (h - hit.h) / 2 && y <= hit.y + hit.h + (h - hit.h) / 2 };
  }
  const base = { x: c.scale.x, y: c.scale.y };
  let down = false;
  c.on("pointerdown", () => {
    down = true;
    haptic("press");
    gsap.to(c.scale, { x: base.x * scale, y: base.y * scale, duration: time.pressDown, ease: ease.out, overwrite: true });
  });
  const up = () => {
    if (!down) return;
    down = false;
    gsap.to(c.scale, { x: base.x, y: base.y, duration: time.pressUp, ease: ease.pop, overwrite: true });
  };
  c.on("pointerup", up);
  c.on("pointerupoutside", up);
  c.on("pointercancel", up);
  c.on("pointertap", fn);
}

/** Adds children and returns the parent (for terse building). */
export function group(label: string, ...kids: ContainerChild[]): Container {
  const c = new Container({ label });
  if (kids.length) c.addChild(...kids);
  return c;
}
