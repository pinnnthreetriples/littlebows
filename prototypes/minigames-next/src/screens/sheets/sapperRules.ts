// «КАК ИГРАТЬ» of «Сапёр» (owner 2026-12-21): the rules in three lines, each beside a picture of the field's own drawings
// in layers (the hat, three clappers, the bomb), a small line on what a game costs, and «ИГРАТЬ». It opens before the
// first-game lesson for a newcomer and by the «?» beside the arrow for everyone (scenes/sapper.ts). Its look:
// design/parts/sapper.ts `rules`.
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { layout } from "../../core/viewport";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { Rig } from "../../games/sapper/parts";
import { t as tr } from "../../services/i18n";
import { Words } from "../../ui/intro/words";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";

const R = sapperLook.rules, A = sapperArt;
const TAU = Math.PI * 2; // not-look: a full turn
const HALF = [0.5, 0.5] as const; // not-look: the middle of a drawing
const wave = (t: number, period: number, lag = 0): number => Math.sin(((t + lag) / period) * TAU);

/** a drawing in layers, its longest side `size`, round its own middle (`mid`, shares of its size) */
function rig(d: { size: readonly number[]; layers: ConstructorParameters<typeof Rig>[0] }, size: number, mid: readonly number[] = HALF): Rig {
  return new Rig(d.layers, size / Math.max(d.size[0], d.size[1]), d.size[0] * mid[0], d.size[1] * mid[1]);
}

type Icon = { node: Container; tick(t: number): void };

/** the hat on its brim: it bobs and leans */
function hatIcon(): Icon {
  const H = R.hat, node = new Container({ label: "rulesHat" }), r = rig(A.up, H.size, A.up.mid);
  node.addChild(r);
  return {
    node,
    tick: (t) => {
      const w = wave(t, H.period);
      r.y = -H.bob * Math.abs(w);
      r.rotation = H.deg * w * D2R;
    },
  };
}

/** three clappers in a row: each lifts and claps its stick in turn */
function clapsIcon(): Icon {
  const C = R.claps, node = new Container({ label: "rulesClaps" }), rigs: Rig[] = [];
  for (const at of C.at) {
    const r = rig(A.prizes.clap, C.size * at[2]);
    r.position.set(at[0] * C.step, at[1]);
    rigs.push(r);
  }
  // the middle one in front
  node.addChild(rigs[0], rigs[2], rigs[1]);
  return {
    node,
    tick: (t) => {
      for (let i = 0; i < rigs.length; i++) {
        const w = Math.max(0, wave(t, C.period, -i * C.lag)), r = rigs[i];
        r.y = C.at[i][1] - C.lift * w;
        const stick = r.one("stick");
        if (stick) stick.rotation = -C.swing * w * D2R;
      }
    },
  };
}

/** the bomb rocks; its flame flickers at the fuse's end */
function bombIcon(): Icon {
  const B = R.bomb, F = B.flame, node = new Container({ label: "rulesBomb" }), r = rig(A.bomb, B.size);
  const k = B.size / Math.max(A.bomb.size[0], A.bomb.size[1]), end = A.bomb.path[A.bomb.path.length - 1];
  const flame = new Sprite(tex(A.bomb.flame.art));
  flame.anchor.set(0.5);
  const fk = F.size / Math.max(flame.texture.width, flame.texture.height);
  flame.position.set((end[0] - A.bomb.size[0] / 2) * k, (end[1] - A.bomb.size[1] / 2) * k);
  r.addChild(flame);
  node.addChild(r);
  return {
    node,
    tick: (t) => {
      r.rotation = B.deg * wave(t, B.period) * D2R;
      flame.scale.set(fk * (F.lo + (F.hi - F.lo) * (0.5 + 0.5 * wave(t, F.period))));
    },
  };
}

export async function openSapperRules(): Promise<void> {
  const s = await Sheet.open({ title: tr("sapper.rules.title"), tone: "legend", bundles: ["sapper"] });
  const left = sheetsLook.layout.border, cw = s.inner, cx = s.bw / 2, rtl = layout().rtl, dir = rtl ? -1 : 1;
  const ticks: ((t: number) => void)[] = [];
  const lines = ([[hatIcon(), "sapper.rules.hats"], [clapsIcon(), "sapper.rules.three"], [bombIcon(), "sapper.rules.bomb"]] as const).map(([icon, key]) => {
    const row = new Container({ label: "rulesRow" }), words = new Words(tr(key));
    row.addChild(icon.node, words);
    ticks.push(icon.tick);
    return { row, icon, words };
  });
  const cost = new Words(tr("sapper.rules.cost"));
  const cta = new LampButton(tr("sapper.rules.go"), s.ctaW(R.cta.w), { onTap: () => s.close() });
  /** lays the lines out with the pictures and the room between the lines at `k` of their size; returns the panel's height */
  const place = (k: number): number => {
    const icon = R.icon * k, gap = R.gap * k, textW = cw - icon - gap;
    let y = s.top;
    for (const { row, icon: ic, words } of lines) {
      const size = words.layout(textW), h = Math.max(R.iconH * k, size.h);
      // the picture on the reading side, the words after it, both on the row's middle
      ic.node.scale.set(k);
      ic.node.position.set(rtl ? left + cw - icon / 2 : left + icon / 2, h / 2);
      const textStart = rtl ? left + cw - icon - gap : left + icon + gap;
      words.position.set(textStart + (dir * size.w) / 2, (h - size.h) / 2);
      row.y = y;
      y += h + R.row * k;
    }
    y += R.note * k;
    cost.position.set(cx, y);
    y += cost.layout(cw).h;
    const ctop = y + R.cta.top;
    cta.position.set(cx, ctop + cta.h / 2);
    return ctop + cta.h + R.cta.bottom + sheetsLook.layout.border;
  };
  // a low screen (a phone on its side): the pictures and the gaps shrink until the window fits
  let k = 1, h = place(k);
  while (h > s.maxH && k > R.shrink.min) h = place((k = Math.max(R.shrink.min, k - R.shrink.step)));
  const rows = [...lines.map((l) => l.row), cost, cta];
  s.content.addChild(...rows);
  s.tick((t) => {
    for (const f of ticks) f(t);
    cta.update(t);
  });
  s.present(h, rows);
  await s.done;
}
