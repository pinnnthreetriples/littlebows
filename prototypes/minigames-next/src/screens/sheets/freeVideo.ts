// «ВИДЕО БЕСПЛАТНО»: the bot's «🎞 Пробники» opens the game with this sheet (?open=video) instead of a page of its own. The
// video in the wheel's prize rays, «ВЫИГРАЙ ВИДЕО» over it, one line (the wheel gives videos away: one that falls is the
// player's, free), the free try when there is one, and «КРУТИТЬ», which takes the player to the wheel.
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { D2R } from "../../fx/curves";
import { haloNight } from "../../fx/textures";
import { getWallet } from "../../services/game";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { Sheet } from "./base";
import { tk } from "./flows";
import { note, richLine, roundRays } from "./parts";
import { glintMark } from "../../ui/pixi/glint";

const K = sheetsLook, Y = sheetsLateLook.freeVideo, B = K.layout.border;
const wave = (t: number, period: number): number => 0.5 - 0.5 * Math.cos((t / period) * Math.PI * 2);

/** Resolves true when the player chose to spin. */
export async function openFreeVideo(): Promise<boolean> {
  const s = await Sheet.open({ title: tk("fv.title"), tone: "epic", home: true });
  const cx = s.bw / 2, cw = s.inner;
  let y = s.top;
  let go = false;
  const ticks: ((t: number) => void)[] = [];
  const rows: Container[] = [];

  // the hero: rays turning, the halo breathing, the video floating, «ВЫИГРАЙ ВИДЕО» over it
  const hero = new Container({ label: "freeVideo" });
  hero.position.set(0, y);
  const rays = new Sprite(roundRays("rays_epic"));
  rays.anchor.set(0.5);
  rays.blendMode = "add";
  rays.alpha = Y.rays.alpha;
  rays.width = rays.height = Y.rays.size;
  rays.position.set(cx, Y.video.y);
  ticks.push((t) => (rays.rotation = (t / Y.rays.spin) * Math.PI * 2));
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  halo.position.set(cx, Y.video.y);
  ticks.push((t) => halo.scale.set((Y.halo.size / halo.texture.width) * (Y.halo.lo + (Y.halo.hi - Y.halo.lo) * wave(t, Y.halo.period))));
  const V = Y.video, video = pic("ic_video", V.w);
  video.position.set(cx, V.y);
  ticks.push((t) => {
    const w = wave(t, V.period);
    video.y = V.y - V.rise * w;
    video.rotation = (V.turn0 + (V.turn1 - V.turn0) * w) * D2R;
  });
  const words = new Sticker({ text: tk("fv.win"), role: "big", fit: cw * Y.words.fit, letters: true, hot: true });
  words.position.set(cx, Y.words.y);
  hero.addChild(rays, halo, video, words);
  for (const g of Y.glints) {
    const m = glintMark(g.size, g.lag);
    m.position.set(B + cw * g.x, Y.h * g.y);
    hero.addChild(m);
    ticks.push((t) => m.tick(t));
  }
  s.content.addChild(hero);
  rows.push(hero);
  y += Y.h + s.gap;

  // what the wheel gives, and the free try when it is here
  const line = note(tk("fv.line"), cw);
  line.position.set(cx, y + line.height / 2);
  s.content.addChild(line);
  rows.push(line);
  y += line.height + s.gap;
  if (getWallet().free) {
    const free = richLine([[tk("fv.freeHot"), true], [tk("fv.freeRest"), false]], cw);
    free.node.position.set(B, y);
    s.content.addChild(free.node);
    rows.push(free.node);
    y += free.h + s.gap;
  }

  const cta = new LampButton(tk("wheel.spin"), Y.cta.w, { onTap: () => {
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
