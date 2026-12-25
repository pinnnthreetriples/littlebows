// «ОТКРОЙ В TELEGRAM»: shown in the website preview when a visitor tries to spin, open the room or touch the wallet.
// Uses the native PixiJS design system (Sheet + LampButton) and opens the Telegram bot synchronously on tap (Safari iOS safe).
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { haloNight } from "../../fx/textures";
import { telegramOnly } from "../../services/game";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";
import { tk } from "./flows";
import { note } from "./parts";
import { glintMark } from "../../ui/pixi/glint";

export type TgReason = "spin" | "room" | "wallet";

const K = sheetsLook, T = sheetsLateLook.telegram, B = K.layout.border;
const wave = (t: number, period: number): number => 0.5 - 0.5 * Math.cos((t / period) * Math.PI * 2);

function openExternal(url: string): void {
  const tab = window.open(url, "_blank", "noopener,noreferrer");
  if (!tab) location.href = url;
}

export async function openTelegramOnly(reason: TgReason): Promise<void> {
  const info = telegramOnly();
  const s = await Sheet.open({ title: tk("tgOnly.title"), tone: "epic" });
  const cx = s.bw / 2, cw = s.inner;
  let y = s.top;
  const ticks: ((t: number) => void)[] = [];
  const rows: Container[] = [];

  const hero = new Container({ label: "tgOnly" });
  hero.position.set(0, y);
  const halo = new Sprite(haloNight());
  halo.anchor.set(0.5);
  halo.position.set(cx, T.h / 2);
  ticks.push((t) => halo.scale.set((T.halo.size / halo.texture.width) * (T.halo.lo + (T.halo.hi - T.halo.lo) * wave(t, T.halo.period))));
  const art = reason === "room" ? "nt_key" : "rb_star";
  const icon = pic(art, T.icon.w);
  icon.position.set(cx, T.h / 2);
  ticks.push((t) => (icon.y = T.h / 2 - T.icon.rise * wave(t, T.icon.period)));
  hero.addChild(halo, icon);
  for (const g of T.glints) {
    const m = glintMark(g.size, g.lag);
    m.position.set(B + cw * g.x, T.h * g.y);
    hero.addChild(m);
    ticks.push((t) => m.tick(t));
  }
  s.content.addChild(hero);
  rows.push(hero);
  y += T.h + s.gap;

  const body = note(tk(`tgOnly.${reason}`), cw);
  body.position.set(cx, y + body.height / 2);
  s.content.addChild(body);
  rows.push(body);
  y += body.height + s.gap;

  const cta = new LampButton(tk("tgOnly.cta"), T.cta.w, {
    short: tk("tgOnly.cta.short"),
    onTap: () => {
      if (info?.url) openExternal(info.url);
      s.close();
    },
  });
  const top = y + T.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + T.cta.bottom;
  ticks.push((t) => cta.update(t));

  y += T.hintGap;
  const hint = label(tk("tgOnly.hint"), "line", { align: "center", wrap: cw });
  hint.position.set(cx, y + hint.height / 2);
  s.content.addChild(hint);
  rows.push(hint);
  y += hint.height;

  if (info?.support_url) {
    const helpUrl = info.support_url;
    y += T.helpGap;
    const help = label(tk("tgOnly.help"), "line", { align: "center", wrap: cw });
    help.alpha = T.helpAlpha;
    help.position.set(cx, y + help.height / 2);
    pressable(help, () => openExternal(helpUrl));
    s.content.addChild(help);
    rows.push(help);
    y += help.height;
  }

  s.tick((t) => ticks.forEach((f) => f(t)));
  s.present(y + B, rows);
  return s.done;
}
