// The pieces of the three chests' page (sale.ts), each from the design system: the rays, the chests in their light, a lamp button with what it costs
// or gives inside, and the big key of a sold video (the «НУЖЕН КЛЮЧ» sheet's key in its light, drifting, its gem pulsing, with glints).
import { Container, Sprite } from "pixi.js";
import { has } from "../../core/assets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { trioLook } from "../../design/parts/trio";
import { palette } from "../../design/tokens";
import { plate } from "../../ui/pixi/frames";
import { D2R, TAU } from "../../fx/curves";
import { glow, haloNight, rays } from "../../fx/textures";
import { uiLook } from "../../design/parts/ui";
import { glintMark } from "../../ui/pixi/glint";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";
import { ChestRig } from "./rig";
import type { Box, SaleLayout } from "./saleLayout";
import { backWords } from "./from";

const L = trioLook.layout, C = L.chest, Y = sheetsLateLook.key;
type Tick = (t: number) => void;

/** the rays that turn behind the row, still clear */
export function raysBehind(lay: SaleLayout, cx: number): Sprite {
  const R = L.rays, ry = new Sprite(rays(R.key, R.color, R.alpha, R.on, R.period, R.tex));
  ry.anchor.set(0.5);
  ry.blendMode = "add";
  ry.width = ry.height = lay.rowW * R.k;
  ry.position.set(cx, lay.at[1].y);
  ry.alpha = 0;
  return ry;
}

export interface Chest { slot: Container; rig: ChestRig; light: Sprite; size: number }
/** the three chests at their places, the middle one in front; `tap(i)` on a tap */
export function chests(lay: SaleLayout, tap: (i: number) => void, pressable: (c: Container, fn: () => void, hit: { x: number; y: number; w: number; h: number }) => void): Chest[] {
  return lay.sizes.map((size, i) => {
    const slot = new Container({ label: `chest-${i}` });
    slot.position.set(lay.at[i].x, lay.at[i].y);
    const light = new Sprite(glow());
    light.anchor.set(0.5);
    light.blendMode = "add";
    light.tint = palette[C.light.tint];
    light.width = light.height = size * C.wK * C.light.k;
    light.alpha = C.light.alpha;
    const rig = new ChestRig(size, C.glint, C.glintAt);
    slot.addChild(light, rig);
    // one zone for the chest and the price on it
    const w = Math.max(size * C.wK * C.hitK, lay.tags[i].w), top = size * C.topK;
    pressable(slot, () => tap(i), { x: -w / 2, y: -top, w, h: top + lay.foot - lay.at[i].y });
    return { slot, rig, light, size };
  });
}

const PK = L.pocket, KEY = L.line;

/** what a choice gives or costs, as a line of its own (origin: its middle; `w` its width): the price of the page (salePrice.ts), or «+1» and the key */
export interface Line { node: Container; w: number }
export function keyLine(): Line {
  const n = new Sticker({ text: "+1", role: "numS" }), k = pic("nt_key", KEY.key.w), w = n.textWidth + KEY.key.gap + KEY.key.w, c = new Container({ label: "reward" });
  n.x = -w / 2 + n.textWidth / 2;
  k.x = w / 2 - KEY.key.w / 2;
  c.addChild(n, k);
  return { node: c, w };
}

/** the glass of a lamp button in `box` that a pocket `lineW` wide leaves to the word */
function pocketRoom(box: Box, lineW: number): number {
  const F = uiLook.lampButton.frame;
  return box.w - 2 * F.glassX * F.h * box.h - (lineW + 2 * uiLook.tag.pad) - PK.end - PK.gap - PK.start;
}

/** a lamp button with what it costs or gives in a pocket at the end of its glass, the word in the middle of what is left (`short`: its
 *  shorter wording, for a button too narrow for both) */
export function pocketButton(text: string, box: Box, violet: boolean, line: Line, fn: () => void, short?: string): LampButton {
  const F = uiLook.lampButton.frame;
  const gw = box.w - 2 * F.glassX * F.h * box.h, pw = line.w + 2 * uiLook.tag.pad;
  const b = new LampButton(text, box.w, { violet, onTap: fn, h: box.h, fit: pocketRoom(box, line.w), short });
  b.position.set(box.x, box.y);
  const gy = b.glass.y, ph = Math.min(uiLook.tag.h, b.glass.height - PK.pad), px = gw / 2 - PK.end - pw / 2, pocket = new Container({ label: "pocket" });
  // the rim lies on the box's edge, half of it outside: the plate is that much bigger
  const bw = pw + PK.rimW, bh = ph + PK.rimW, bg = plate(bw, bh, { fill: PK.fill, alpha: PK.alpha, rim: PK.rim, rimW: PK.rimW });
  bg.position.set(-bw / 2, -bh / 2);
  pocket.addChild(bg);
  pocket.position.set(px, gy);
  line.node.position.set(px, gy);
  b.addChild(pocket, line.node);
  b.word.x = (PK.start - PK.gap - pw - PK.end) / 2;
  return b;
}

/** the way on after a sale: «В КОМНАТУ» (green, above), «К КОЛЕСУ» under it */
export function exits(lay: SaleLayout, onWheel: () => void, onRoom: () => void): { ways: Container; lamps: LampButton[] } {
  const ways = new Container({ label: "trioExits" }), add = (text: string, at: Box, violet: boolean, fn: () => void): LampButton => {
    const b = new LampButton(text, at.w, { violet, onTap: fn, h: at.h });
    b.position.set(at.x, at.y);
    return ways.addChild(b);
  };
  return { ways, lamps: [add(tk("deck.toRoom"), lay.all, false, onRoom), add(tk(backWords().full), lay.lower, true, onWheel)] };
}

/** the key of a sale: big, in the middle of the row, in its light, drifting */
export function bigKey(lay: SaleLayout, cx: number): { key: Container; tick: Tick } {
  const K = L.key, w = Math.min(K.max, lay.rowW * K.k), y = lay.at[1].y;
  const key = new Container({ label: "bigKey" });
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  const hs = (w * Y.halo.size) / Y.key.w;
  halo.width = halo.height = hs;
  const xl = has("nt_key_xl"), fl = new Container({ label: "drift" }), px = (Y.key.pivotX - 0.5) * w;
  const art = pic(xl ? "nt_key_xl" : "nt_key", w), gem = pic(xl ? "nt_key_gem_xl" : "nt_key_gem", w);
  gem.blendMode = "add";
  art.x = gem.x = -px;
  fl.addChild(art, gem);
  fl.x = px;
  const glints = Y.glints.map((g) => {
    const m = glintMark(g.size, g.lag);
    m.position.set((g.x - 0.5) * w, (g.y - 0.5) * w);
    return m;
  });
  key.addChild(halo, fl, ...glints);
  key.position.set(cx, y);
  const wave = (t: number, p: number) => 0.5 - 0.5 * Math.cos((t / p) * TAU);
  const tick = (t: number) => {
    halo.scale.set((hs / halo.texture.width) * (Y.halo.lo + (Y.halo.hi - Y.halo.lo) * wave(t, Y.halo.period)));
    const u = wave(t, Y.key.period);
    fl.rotation = (Y.key.turn0 + (Y.key.turn1 - Y.key.turn0) * u) * D2R;
    fl.y = -Y.key.rise * u;
    gem.alpha = Y.key.gem * wave(t, Y.key.gemPeriod);
    glints.forEach((g) => g.tick(t));
  };
  return { key, tick };
}
