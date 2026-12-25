// Tokens → CSS: one <style> with @font-face rules and :root variables, written once at start. DOM screens use only
// these variables (var(--c-gold5), var(--sp-4), var(--t-medium2) …), so they follow every edit in tokens.ts.
import { faces, stack } from "./fonts";
import { ease, grid, palette, radius, role, space, time, touch, type, z, hex } from "./tokens";
import { typeSet } from "./type-set";

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()).replace(/(\d+)/g, "$1");
/** GSAP ease names → CSS cubic-bezier approximations, so DOM moves like the canvas. */
export const cssEase: Record<keyof typeof ease, string> = {
  out: "cubic-bezier(.25,.46,.45,.94)",
  outStrong: "cubic-bezier(.215,.61,.355,1)",
  in: "cubic-bezier(.55,.085,.68,.53)",
  inStrong: "cubic-bezier(.55,.055,.675,.19)",
  inOut: "cubic-bezier(.455,.03,.515,.955)",
  wave: "cubic-bezier(.445,.05,.55,.95)",
  linear: "linear",
  pop: "cubic-bezier(.3,1.5,.5,1)",
  popStrong: "cubic-bezier(.3,1.9,.5,1)",
  windup: "cubic-bezier(.6,-.28,.735,.045)",
  spring: "cubic-bezier(.3,1.6,.4,1)",
  bounce: "cubic-bezier(.3,1.4,.5,1)",
};

export function cssVariables(): Record<string, string> {
  const v: Record<string, string> = {};
  for (const [k, c] of Object.entries(palette)) {
    v[`--c-${kebab(k)}`] = hex(k as keyof typeof palette);
    v[`--rgb-${kebab(k)}`] = `${(c >> 16) & 255} ${(c >> 8) & 255} ${c & 255}`;
  }
  for (const [k, c] of Object.entries(role)) v[`--${kebab(k)}`] = `var(--c-${kebab(c)})`;
  for (const [k, px] of Object.entries(space)) v[`--sp-${k}`] = `${px}px`;
  for (const [k, px] of Object.entries(radius)) v[`--r-${k}`] = `${px}px`;
  for (const [k, s] of Object.entries(time)) v[`--t-${kebab(k)}`] = `${Math.round(s * 1000)}ms`;
  for (const [k, e] of Object.entries(cssEase)) v[`--e-${kebab(k)}`] = e;
  for (const [k, n] of Object.entries(z)) v[`--z-${k}`] = String(n);
  for (const [k, r] of Object.entries(type)) {
    v[`--fs-${kebab(k)}`] = `${r.size}px`;
    v[`--lh-${kebab(k)}`] = `${r.line}px`;
    v[`--fw-${kebab(k)}`] = String(r.weight);
    v[`--ff-${kebab(k)}`] = stack(r.family);
    v[`--ls-${kebab(k)}`] = `${r.track}px`;
  }
  v["--ff-display"] = stack("display");
  v["--ff-text"] = stack("text");
  v["--tap"] = `${touch.min}px`;
  v["--tap-gap"] = `${touch.gap}px`;
  v["--grid-step"] = `${grid.step}px`;
  v["--grid-gutter"] = `${grid.gutter}px`;
  return v;
}

export function cssText(): string {
  const ff = faces
    .map((f) => `@font-face{font-family:${f.family};font-weight:${f.weight};font-display:block;src:url(${f.src}) format("woff2");unicode-range:${f.range}}`)
    .join("\n");
  const vars = Object.entries(cssVariables()).map(([k, val]) => `${k}:${val}`).join(";");
  return `${ff}\n:root{${vars}}`;
}

export function installCss(): void {
  const el = document.createElement("style");
  el.id = "design-tokens";
  el.textContent = cssText();
  document.head.prepend(el);
}

/** Waits for every face so that the first Pixi Text is drawn with the right font (canvas text does not re-render). */
export async function loadFonts(sample = "АаЯяAaZz0123456789عربي"): Promise<void> {
  const fams = [...new Set(faces.map((f) => f.family))];
  const weights = [...new Set(Object.values(typeSet).map((r) => r.weight))];
  await Promise.all(
    fams.flatMap((f) => weights.map((w) => document.fonts.load(`${w} 16px ${f}`, sample).catch(() => []))),
  );
}
