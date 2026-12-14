// «СЕКРЕТНАЯ КОМНАТА» for a player with no key yet (owner 2026-12-14): the door on the home leads here instead of the
// dry «НУЖЕН КЛЮЧ». A heap of stars in the room's night light with «ВЫИГРЫВАЙ ЗВЁЗДЫ ★» over it (the call, not a number:
// owner 2026-12-14), one
// line on what is behind the door, three steps to get in (win a video → sell it for a key → spin for stars) and one
// button «КРУТИТЬ» that takes the player to the game's wheel, where the videos are won.
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { haloNight } from "../../fx/textures";
import { label, pic } from "../../ui/pixi/kit";
import { panel } from "../../ui/pixi/frames";
import { Sticker } from "../../ui/pixi/sticker";
import { Sheet } from "./base";
import { tk } from "./flows";
import { glintMark, lamp, note, tone } from "./parts";

const K = sheetsLook, Y = K.lure, B = K.layout.border;
const wave = (t: number, period: number): number => 0.5 - 0.5 * Math.cos((t / period) * Math.PI * 2);

/** Resolves true when the player chose to go to the wheel. */
export async function openRoomLure(): Promise<boolean> {
  const s = await Sheet.open({ title: tk("room.title"), tone: "epic" });
  const cx = s.bw / 2, cw = s.inner;
  let y = B + K.layout.padTop;
  let go = false;
  const ticks: ((t: number) => void)[] = [];
  const rows: Container[] = [];

  // the heap of stars in its light, the key swinging in front, «ВЫИГРЫВАЙ ЗВЁЗДЫ ★» over it
  const hero = new Container({ label: "lure" });
  hero.position.set(0, y);
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  // top to bottom: the words, `gap`, the heap, `pad`: the block is as tall as they need, nothing overlaps
  const P = Y.prize, wordY = P.pad + P.size / 2;
  const heap = pic("st_heap", Y.heap.w);
  const heapY = wordY + P.size / 2 + Y.heap.gap + heap.height / 2;
  const h = heapY + heap.height / 2 + Y.heap.pad;
  halo.position.set(cx, h / 2);
  ticks.push((t) => halo.scale.set((Y.halo.size / halo.texture.width) * (Y.halo.lo + (Y.halo.hi - Y.halo.lo) * wave(t, Y.halo.period))));
  heap.position.set(cx, heapY);
  ticks.push((t) => (heap.y = heapY - Y.heap.bob * wave(t, Y.heap.period)));
  const key = pic("nt_key", Y.key.w);
  key.position.set(B + cw * Y.key.x, h * Y.key.y);
  ticks.push((t) => (key.rotation = (Y.key.turn0 + (Y.key.turn1 - Y.key.turn0) * wave(t, Y.key.period)) * D2R));
  const word = new Sticker({ text: tk("lure.win"), style: "gold", tone: tone(Y.prize.size), letters: true, hot: true });
  // the words and the star fit the sheet's inner width together (a long language shrinks the words)
  word.setFit(cw - Y.prize.gap - Y.prize.star);
  const star = pic("rb_star", Y.prize.star);
  const pw = word.textWidth + Y.prize.gap + Y.prize.star;
  word.position.set(cx - pw / 2 + word.textWidth / 2, wordY);
  star.position.set(cx + pw / 2 - Y.prize.star / 2, wordY);
  hero.addChild(halo, heap, key, word, star);
  for (const g of Y.glints) {
    const m = glintMark(g.size, g.lag);
    m.position.set(B + cw * g.x, h * g.y);
    hero.addChild(m);
    ticks.push((t) => m.tick(t));
  }
  s.content.addChild(hero);
  rows.push(hero);
  y += h + s.gap;

  // what is behind the door
  const line = note(tk("lure.line"), cw);
  line.position.set(cx, y + line.height / 2);
  s.content.addChild(line);
  rows.push(line);
  y += line.height + s.gap;

  // three steps: win a video → sell it for a key → spin for stars
  const S = Y.steps;
  const steps = new Container({ label: "steps" });
  const pw3 = (cw - S.gap * 2) / 3;
  (["lure.step1", "lure.step2", "lure.step3"] as const).forEach((k, i) => {
    const x = B + i * (pw3 + S.gap);
    const plate = panel(pw3, S.h, S.border);
    plate.position.set(x, 0);
    const ic = pic(S.art[i], S.icon);
    ic.position.set(x + pw3 / 2, S.iconY);
    const tx = label(tk(k), "caption", "white", { align: "center", wrap: S.wrap, size: S.size, shadow: "ink5" });
    tx.position.set(x + pw3 / 2, S.textY);
    steps.addChild(plate, ic, tx);
    if (i < 2) {
      const ar = new Sticker({ text: "›", style: "gold", tone: tone(S.arrow) });
      ar.position.set(x + pw3 + S.gap / 2, S.h / 2);
      steps.addChild(ar);
    }
  });
  steps.position.set(0, y);
  s.content.addChild(steps);
  rows.push(steps);
  y += S.h + s.gap;

  const cta = lamp(tk("wheel.spin"), Y.cta.w, { size: Y.cta.size, fit: Y.cta.fit, onTap: () => {
    go = true;
    s.close();
  } });
  const top = y + Y.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + Y.cta.bottom;
  ticks.push((t) => cta.update(t));
  s.tick((t) => ticks.forEach((f) => f(t)));
  s.present(y + B, rows);
  await s.done;
  return go;
}
