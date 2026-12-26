// The pieces of the three chests' screen (games/chest/trio.ts), each from the design system: the deck's stage with its
// podium, the chests in their light, the two lamp buttons with what each costs or gives
// inside, and the big key of a sale (the «НУЖЕН КЛЮЧ» sheet's key in its light, drifting, its gem pulsing, with glints).
import { Container, Sprite } from "pixi.js";
import { has } from "../../core/assets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { trioLook } from "../../design/parts/trio";
import { deckLook } from "../../design/parts/deck";
import { palette } from "../../design/tokens";
import { plate } from "../../ui/pixi/frames";
import { D2R, TAU } from "../../fx/curves";
import { glow, haloNight, rays } from "../../fx/textures";
import { uiLook } from "../../design/parts/ui";
import { glintMark } from "../../ui/pixi/glint";
import { num } from "../../services/i18n";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";
import { ChestRig } from "./rig";
import { Scenery } from "./scenery";
import type { Box, TrioLayout } from "./trioLayout";
import { backWords } from "./from";

const L = trioLook.layout, C = L.chest, Y = sheetsLateLook.key;
type Tick = (t: number) => void;

/** the deck's stage: arch, curtains, spotlights and the podium under the row (no counter plaque); the rays behind */
export function stage(lay: TrioLayout, cx: number): { scenery: Scenery; rays: Sprite } {
  const k = lay.podium.k, S = deckLook.stage;
  // each lamp aims from its side chest `aim` of the way towards the middle one
  const toMid = (p: { x: number; y: number }) => ({ x: p.x + (lay.at[1].x - p.x) * C.aim, y: p.y + (lay.at[1].y - p.y) * C.aim });
  const scenery = new Scenery(cx, { x: cx, y: lay.podium.y - S.podium.dy * k }, k, Infinity, [toMid(lay.at[0]), toMid(lay.at[2])]);
  scenery.plaque.visible = false;
  return { scenery, rays: raysBehind(lay, cx) };
}
/** the rays that turn behind the row, still clear */
export function raysBehind(lay: TrioLayout, cx: number): Sprite {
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
    const rig = new ChestRig(size, C.glint, C.glintAt);
    slot.addChild(light, rig);
    const w = size * C.wK * C.hitK, top = size * C.topK;
    pressable(slot, () => tap(i), { x: -w / 2, y: -top, w, h: top + size * C.baseK });
    return { slot, rig, light, size };
  });
}

const PK = L.pocket, KEY = L.line;

/** what a choice gives or costs, as a line of its own: the price «6» with the ticket (the common Price; videos are paid with tries) or «+1» and the key.
 *  Origin: its middle; `w` its width */
export interface Line { node: Container; w: number }
export function priceLine(value: number): Line {
  const p = new Price(num(value), "numS", { tries: true });
  return { node: p, w: p.textWidth };
}
export function keyLine(): Line {
  const n = new Sticker({ text: "+1", role: "numS" }), k = pic("nt_key", KEY.key.w), w = n.textWidth + KEY.key.gap + KEY.key.w, c = new Container({ label: "reward" });
  n.x = -w / 2 + n.textWidth / 2;
  k.x = w / 2 - KEY.key.w / 2;
  c.addChild(n, k);
  return { node: c, w };
}

export interface Buttons { bar: Container; lamps: LampButton[]; sell: LampButton; all: LampButton }

/** the glass of a lamp button in `box` that a pocket `lineW` wide leaves to the word */
export function pocketRoom(box: Box, lineW: number): number {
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

/** the green main button and the violet other one (lamp buttons): what each costs or gives stands in a pocket at the end of its
 *  glass, the word in the middle of what is left */
function lamp(lay: TrioLayout, cost: number, onSell: () => void, onAll: () => void): LampButton[] {
  return [pocketButton(tk("trio.sell"), lay.sell, true, keyLine(), onSell), pocketButton(tk("trio.all"), lay.all, false, priceLine(cost), onAll, tk("trio.all.short"))];
}

/** the blurred preview's offer after one chest (variant «щёлка», games/chest/peek.ts): «ЗАБРАТЬ ВСЕ» for the price of
 *  «ОТКРЫТЬ ВСЕ» (the three for the same tries as now: the free one is in it) above, «К КОЛЕСУ» below */
export function offer(lay: TrioLayout, cost: number, onTake: () => void, onWheel: () => void): Buttons {
  const bar = new Container({ label: "trioOffer" });
  const take = pocketButton(tk("trio.takeBoth"), lay.all, false, priceLine(cost), onTake, tk("trio.all.short"));
  const wheel = new LampButton(tk(backWords().full), lay.exits.lower.w, { violet: true, onTap: onWheel, h: lay.exits.lower.h });
  wheel.position.set(lay.exits.lower.x, lay.exits.lower.y);
  bar.addChild(wheel, take);
  return { bar, lamps: [wheel, take], sell: wheel, all: take };
}

/** «ОТКРЫТЬ ВСЕ» (the main one, its price in it) and «ПРОДАТЬ» (what it gives, in it) */
export function buttons(lay: TrioLayout, cost: number, onSell: () => void, onAll: () => void): Buttons {
  const bar = new Container({ label: "trioButtons" });
  const [sell, all] = lamp(lay, cost, onSell, onAll);
  bar.addChild(sell, all);
  return { bar, lamps: [sell, all], sell, all };
}

/** the way on after the choice: «К КОЛЕСУ», or after a sale also «В КОМНАТУ» (green, above), stacked on the block's place */
export function exits(lay: TrioLayout, sold: boolean, onWheel: () => void, onRoom: () => void): { ways: Container; lamps: LampButton[] } {
  const ways = new Container({ label: "trioExits" }), lamps: LampButton[] = [];
  const add = (text: string, at: Box, violet: boolean, fn: () => void) => {
    const b = new LampButton(text, at.w, { violet, onTap: fn, h: at.h });
    b.position.set(at.x, at.y);
    ways.addChild(b);
    lamps.push(b);
  };
  if (!sold) add(tk(backWords().full), lay.exits.lower, false, onWheel);
  else {
    add(tk("deck.toRoom"), lay.exits.upper, false, onRoom);
    add(tk(backWords().full), lay.exits.lower, true, onWheel);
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
  const plus = new Sticker({ text: "+1", role: "big", letters: true, hot: true });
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
