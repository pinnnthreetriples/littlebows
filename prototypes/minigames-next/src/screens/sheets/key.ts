// «НУЖЕН КЛЮЧ» (old funnel/nokeys.html + room/nokeys.js): a violet ribbon, a big golden key drifting in its own light with
// two glints, two lines (the key opens the secret room; sell a video from the deck, each gives a key) and one violet
// button. It only explains: the button closes the sheet.
import { Container, Sprite } from "pixi.js";
import { has } from "../../core/assets";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { D2R } from "../../fx/curves";
import { haloNight } from "../../fx/textures";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";
import { tk } from "./flows";
import { note, richLine } from "./parts";
import { glintMark } from "../../ui/pixi/glint";

const K = sheetsLook, Y = sheetsLateLook.key, B = K.layout.border;

export async function openNoKey(): Promise<void> {
  const s = await Sheet.open({ title: tk("room.needKey"), tone: "epic", bundles: ["room"] });
  const cx = s.bw / 2, cw = s.inner;
  let y = s.top;
  const ticks: ((t: number) => void)[] = [];
  const rows: Container[] = [];

  const block = new Container({ label: "nokey" });
  block.position.set(0, y);
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  halo.width = halo.height = Y.halo.size;
  halo.position.set(cx, Y.h / 2);
  ticks.push((t) => halo.scale.set((Y.halo.size / halo.texture.width) * (Y.halo.lo + (Y.halo.hi - Y.halo.lo) * (0.5 - 0.5 * Math.cos((t / Y.halo.period) * Math.PI * 2)))));
  // the key: drifts around a point left of its middle; its gem pulses
  const xl = has("nt_key_xl");
  const fl = new Container({ label: "drift" });
  const px = (Y.key.pivotX - 0.5) * Y.key.w;
  const keyPic = pic(xl ? "nt_key_xl" : "nt_key", Y.key.w);
  const gem = pic(xl ? "nt_key_gem_xl" : "nt_key_gem", Y.key.w);
  gem.blendMode = "add";
  keyPic.x = gem.x = -px;
  fl.addChild(keyPic, gem);
  fl.position.set(cx + px, Y.h / 2);
  ticks.push((t) => {
    const w = 0.5 - 0.5 * Math.cos((t / Y.key.period) * Math.PI * 2);
    fl.rotation = (Y.key.turn0 + (Y.key.turn1 - Y.key.turn0) * w) * D2R;
    fl.y = Y.h / 2 - Y.key.rise * w;
    gem.alpha = Y.key.gem * (0.5 - 0.5 * Math.cos((t / Y.key.gemPeriod) * Math.PI * 2));
  });
  block.addChild(halo, fl);
  for (const g of Y.glints) {
    const m = glintMark(g.size, g.lag);
    m.position.set(B + cw * g.x, Y.h * g.y);
    block.addChild(m);
    ticks.push((t) => m.tick(t));
  }
  s.content.addChild(block);
  rows.push(block);
  y += Y.h + s.gap;

  // two lines
  const sub = new Container({ label: "sub" });
  const n1 = note(tk("room.keyOpens"), cw);
  n1.position.set(cx, y + n1.height / 2);
  const rich = richLine([[tk("sheets.keyHot1"), true], [tk("sheets.keyRest"), false], [tk("sheets.keyHot2"), true]], cw);
  rich.node.position.set(B, y + n1.height);
  sub.addChild(n1, rich.node);
  s.content.addChild(sub);
  rows.push(sub);
  y += n1.height + rich.h + s.gap;

  const cta = new LampButton(tk("room.ok"), Y.cta.w, { short: tk("deck.toWheel.short"), violet: true, onTap: () => s.close() });
  const top = y + Y.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + Y.cta.bottom;
  ticks.push((t) => cta.update(t));
  s.tick((t) => ticks.forEach((f) => f(t)));
  s.present(y + B, rows);
  return s.done;
}
