// Hooks for the automatic checks (Playwright reads window.__probe): texts that left the screen or were squeezed to
// fit, scene switching without taps, a frozen clock for keyframe snapshots, memory numbers. Cheap and inert until
// called; nothing here runs per frame.
import type { Container } from "pixi.js";
import gsap from "gsap";
import { app } from "./app";
import { back, go, depth } from "./nav";
import { freezeAt } from "./loop";
import { atlasStats } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { Label } from "../ui/pixi/kit";

// A check that records every animation (tests/e2e/same-look.spec.ts) defines this hook before the page loads.
(globalThis as { __gsapHook?: (g: typeof gsap) => void }).__gsapHook?.(gsap);

interface TextReport { text: string; x: number; y: number; w: number; h: number; squeeze: number; px: number; off: boolean }

function texts(): TextReport[] {
  const out: TextReport[] = [];
  const W = app.screen.width, H = app.screen.height;
  const walk = (c: Container): void => {
    if (!c.visible || c.alpha < 0.05) return;
    if (c instanceof Sticker || c instanceof Label) {
      const b = c.getBounds();
      const text = String((c as { text?: string }).text ?? "");
      if (text.trim() && b.width > 0) {
        const off = b.x < -2 || b.y < -2 || b.x + b.width > W + 2 || b.y + b.height > H + 2;
        // letters' size on the screen in CSS px: own size × the world scale
        const k = Math.hypot(c.worldTransform.a, c.worldTransform.b);
        const own = c instanceof Sticker ? c.style.size : c.fontPx;
        out.push({ text, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), squeeze: c instanceof Sticker ? +c.squeeze.toFixed(2) : 1, px: +(own * k).toFixed(1), off });
      }
      return;
    }
    for (const k of c.children) walk(k as Container);
  };
  walk(app.stage);
  return out;
}

export function installProbe(): void {
  const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
  (window as unknown as { __probe: unknown }).__probe = {
    texts,
    go: (id: string) => go(id),
    back: () => back(),
    depth,
    freeze: (ms: number | null) => freezeAt(ms),
    // every texture on the GPU, largest first: { w, h, mib, label }
    textures: () => {
      const sys = (app.renderer as unknown as { texture?: { managedTextures?: { pixelWidth: number; pixelHeight: number; autoGenerateMipmaps?: boolean; label?: string; resource?: { src?: string; currentSrc?: string } }[] } }).texture;
      return (sys?.managedTextures ?? []).filter(Boolean).map((t) => ({ w: t.pixelWidth, h: t.pixelHeight, mib: +((t.pixelWidth * t.pixelHeight * 4 * (t.autoGenerateMipmaps ? 4 / 3 : 1)) / 1048576).toFixed(2), label: t.label ?? t.resource?.currentSrc ?? t.resource?.src ?? "" })).sort((a, b) => b.mib - a.mib);
    },
    stage: () => app.stage,
    mem: () => ({ heapMiB: +(heap() / 1048576).toFixed(1), atlas: atlasStats(), sprites: count(app.stage) }),
  };
}

function count(c: Container): number {
  let n = 1;
  for (const k of c.children) n += count(k as Container);
  return n;
}
