// The pieces of the three chests' screen (games/chest/trio.ts), each from the design system: the deck's stage with its
// podium, the chests in their light, the two lamp buttons of one height with the price on the green one and a line under
// each, and the big key of a sale (the «НУЖЕН КЛЮЧ» sheet's key in its light, drifting, its gem pulsing, with glints).
import { Container, Sprite } from "pixi.js";
import { has } from "../../core/assets";
import { sheetsLook } from "../../design/parts/sheets";
import { trioLook } from "../../design/parts/trio";
import { deckLook } from "../../design/parts/deck";
import { palette } from "../../design/tokens";
import { D2R, TAU } from "../../fx/curves";
import { glow, haloNight, rays } from "../../fx/textures";
import { glintMark } from "../../screens/sheets/parts";
import { Frame } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";
import { ChestRig } from "./rig";
import { Scenery } from "./scenery";
import type { Spot, TrioLayout } from "./trioLayout";

const L = trioLook.layout, C = L.chest, D = L.buttons, Y = sheetsLook.key;
type Tick = (t: number) => void;

/** the deck's stage: arch, curtains, spotlights and the podium under the row (no counter plaque); the rays behind */
export function stage(lay: TrioLayout, cx: number): { scenery: Scenery; rays: Sprite } {
  const k = lay.podium.k, S = deckLook.stage;
  const scenery = new Scenery(cx, { x: cx, y: lay.podium.y - S.podium.dy * k }, k);
  scenery.plaque.visible = false;
  const R = L.rays, ry = new Sprite(rays(R.key, R.color, R.alpha, R.on, R.period, R.tex));
  ry.anchor.set(0.5);
  ry.blendMode = "add";
  ry.width = ry.height = lay.rowW * R.k;
  ry.position.set(cx, lay.at[1].y);
  ry.alpha = 0;
  return { scenery, rays: ry };
}

export interface Chest { slot: Container; rig: ChestRig; light: Sprite; size: number }
/** the three chests at their places, the middle one in front; `tap(i)` on a tap */
export function chests(lay: TrioLayout, tap: (i: number) => void, pressable: (c: Container, fn: () => void, hit: { x: number; y: number; w: number; h: number }) => void): Chest[] {
  return lay.sizes.map((size, i) => {
    const slot = new Container({ label: `chest-${i}` });
    slot.position.set(lay.at[i].x, lay.at[i].y);
    const light = new Sprite(glow());
    light.anchor.set(0.5);
    light.blendMode = "add";
    light.tint = palette[C.light.tint];
    light.width = light.height = size * C.wK * C.light.k;
    light.alpha = C.light.alpha;
    const rig = new ChestRig(size, C.glint);
    slot.addChild(light, rig);
    const w = size * C.wK * C.hitK, top = size * C.topK;
    pressable(slot, () => tap(i), { x: -w / 2, y: -top, w, h: top + size * C.baseK });
    return { slot, rig, light, size };
  });
}

const line = (text: string, size: number) =>
  new Sticker({ text, style: "gold", tone: { size, sw: L.caption.sw, depth: L.caption.depth }, letters: false });

/** a line under a button; `icon`: a picture before it */
function caption(text: string, at: Spot, h: number, icon?: "nt_key"): Container {
  const c = new Container({ label: "caption" }), s = line(text, L.caption.size);
  s.setFit(at.w);
  c.addChild(s);
  if (icon) {
    const k = pic(icon, L.caption.key), half = (L.caption.key + L.caption.keyGap + s.textWidth) / 2;
    k.x = -half + L.caption.key / 2;
    s.x = k.x + L.caption.key / 2 + L.caption.keyGap + s.textWidth / 2;
    c.addChild(k);
  }
  c.position.set(at.x, at.y + h / 2 + L.caption.dy);
  return c;
}

/** the price on the green button's corner: a gold pill with «120 ★» */
function price(text: string, b: LampButton): Container {
  const P = L.price, s = new Sticker({ text, style: "price", tone: { ...P.text }, letters: false });
  const w = s.textWidth + 2 * P.padX, c = new Container({ label: "price" });
  const pill = new Frame("bt_pill", w, P.h, P.h / 2);
  pill.position.set(-w / 2, -P.h / 2);
  c.addChild(pill, s);
  c.position.set(Math.min((P.dx * b.w) / 2, b.w / 2 - w / 2), (P.dy * b.h) / 2);
  c.rotation = P.tilt;
  return c;
}

export interface Buttons { bar: Container; lamps: LampButton[]; sell: LampButton; all: LampButton }
/** «ПРОДАТЬ» (violet, «+1 ключ» with a key under it) and «ОТКРЫТЬ ВСЕ» (green, its price on it, «все 3 видео» under it) */
export function buttons(lay: TrioLayout, cost: number, onSell: () => void, onAll: () => void): Buttons {
  const bar = new Container({ label: "trioButtons" }), h = lay.h;
  const make = (text: string, at: Spot, violet: boolean, fn: () => void) => {
    const b = new LampButton(text, at.w, { violet, onTap: fn, h, fit: at.w - D.caps * h, tone: { ...D.tone } });
    b.position.set(at.x, at.y);
    bar.addChild(b);
    return b;
  };
  const sell = make(tk("trio.sell"), lay.sell, true, onSell), all = make(tk("trio.all"), lay.all, false, onAll);
  all.addChild(price(tk("trio.price", { price: cost }), all));
  bar.addChild(caption(tk("trio.sellSub"), lay.sell, h, "nt_key"), caption(tk("trio.allSub"), lay.all, h));
  return { bar, lamps: [sell, all], sell, all };
}

/** the way on after the choice: «К КОЛЕСУ», or after a sale also «В КОМНАТУ» (green), one height, where the buttons were */
export function exits(lay: TrioLayout, cx: number, sold: boolean, onWheel: () => void, onRoom: () => void): { ways: Container; lamps: LampButton[] } {
  const ways = new Container({ label: "trioExits" }), h = lay.h, lamps: LampButton[] = [];
  const add = (text: string, at: Spot, violet: boolean, fn: () => void) => {
    const b = new LampButton(text, at.w, { violet, onTap: fn, h, fit: at.w - D.caps * h, tone: { ...D.tone } });
    b.position.set(at.x, at.y);
    ways.addChild(b);
    lamps.push(b);
  };
  if (!sold) add(tk("deck.toWheel"), { x: cx, y: lay.sell.y, w: lay.stacked ? lay.sell.w : lay.all.w }, false, onWheel);
  else if (lay.stacked) {
    add(tk("deck.toRoom"), lay.all, false, onRoom);
    add(tk("deck.toWheel"), lay.sell, true, onWheel);
  } else {
    add(tk("deck.toWheel"), lay.sell, true, onWheel);
    add(tk("deck.toRoom"), lay.all, false, onRoom);
  }
  return { ways, lamps };
}

/** the key of a sale: big, in the middle of the row, in its light, drifting; «+1» beside it */
export function bigKey(lay: TrioLayout, cx: number): { key: Container; plus: Sticker; tick: Tick } {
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
  const plus = new Sticker({ text: "+1", style: "btnViolet", tone: { ...K.num }, letters: true, hot: true });
  plus.position.set(cx + w * K.numDx, y + w * K.numDy);
  const wave = (t: number, p: number) => 0.5 - 0.5 * Math.cos((t / p) * TAU);
  const tick = (t: number) => {
    halo.scale.set((hs / halo.texture.width) * (Y.halo.lo + (Y.halo.hi - Y.halo.lo) * wave(t, Y.halo.period)));
    const u = wave(t, Y.key.period);
    fl.rotation = (Y.key.turn0 + (Y.key.turn1 - Y.key.turn0) * u) * D2R;
    fl.y = -Y.key.rise * u;
    gem.alpha = Y.key.gem * wave(t, Y.key.gemPeriod);
    glints.forEach((g) => g.tick(t));
  };
  return { key, plus, tick };
}
