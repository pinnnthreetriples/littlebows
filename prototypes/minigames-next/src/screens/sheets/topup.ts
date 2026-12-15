// «ПОПОЛНИТЬ» (old shell/profile.js sheet({title:"ПОПОЛНИТЬ", tn:"epic"}) + profile/wallet.js + wallet.css): the note, small
// gold jelly buttons with a star and an amount (the chosen one is bigger, bright, with a green tick) and the green
// «ОПЛАТИТЬ» lamp button with the amount on a tag. The pay flow is the first sheets' one: POST /api/wallet/topup, a Telegram invoice.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { palette } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { topupPacks } from "../../services/game";
import { num } from "../../services/i18n";
import { pic } from "../../ui/pixi/kit";
import { ease } from "../../design/tokens";
import { Sheet } from "./base";
import { runTopup, tk } from "./flows";
import { check, note, smallButton, taggedLamp, tickSmall, type SmallButton } from "./parts";

const K = sheetsLook, U = K.topup, B = K.layout.border;

export async function openTopup(): Promise<void> {
  const list = topupPacks();
  const s = await Sheet.open({ title: tk("topup.title"), tone: "epic" });
  const cx = s.bw / 2, cw = s.inner;
  let pick = Math.min(1, list.length - 1);
  let y = B + K.layout.padTop;
  const rSub = new Container({ label: "sub" }), rPacks = new Container({ label: "packs" });
  s.content.addChild(rSub, rPacks);

  y += U.note.top;
  const nt = note(tk("topup.note"), cw);
  nt.position.set(cx, y + nt.height / 2);
  rSub.addChild(nt);
  y += nt.height + s.gap;

  // the packs: two columns of small jelly buttons
  const P = U.packs;
  const colW = (cw - P.padX * 2 - P.gapX * (P.cols - 1)) / P.cols;
  const cells: { node: Container; btn: SmallButton; tick: Sprite; halo: Sprite }[] = [];
  list.forEach((n, i) => {
    const node = new Container({ label: `pack-${n}` });
    const halo = new Sprite(glow());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = palette.gold3;
    halo.width = colW * U.on.glowK;
    halo.height = P.h * U.on.glowK;
    halo.position.set(colW / 2, P.h / 2);
    halo.alpha = 0;
    const btn = smallButton(num(n), { kind: "gold", size: P.size, w: colW, h: P.h, icon: { art: "rb_star", w: P.star }, shift: P.shift });
    const tick = check(U.tick.size);
    tick.position.set(colW - U.tick.right, U.tick.y);
    tick.scale.set(0);
    node.addChild(halo, btn, tick);
    node.pivot.set(colW / 2, P.h / 2);
    node.position.set(B + P.padX + (i % P.cols) * (colW + P.gapX) + colW / 2, y + Math.floor(i / P.cols) * (P.h + P.gapY) + P.h / 2);
    node.hitArea = new Rectangle(0, 0, colW, P.h);
    node.eventMode = "static";
    node.cursor = "pointer";
    node.on("pointertap", () => {
      haptic("press");
      choose(i, true);
    });
    rPacks.addChild(node);
    cells.push({ node, btn, tick, halo });
  });
  const prow = Math.ceil(list.length / P.cols);
  y += prow * P.h + (prow - 1) * P.gapY + P.padBottom + s.gap;

  function choose(i: number, animate: boolean): void {
    pick = i;
    if (animate) s.showError(null); // old choose(): a new pick takes the last refusal away
    cells.forEach((c, j) => {
      const on = j === i, d = animate ? U.on.duration : 0;
      gsap.to(c.node, { alpha: on ? 1 : U.idle, duration: d, ease: ease.out });
      gsap.to(c.node.scale, { x: on ? U.on.scale : K.rest.x, y: on ? U.on.scale : K.rest.y, duration: d, ease: ease.pop });
      gsap.to(c.halo, { alpha: on ? U.on.glowAlpha : 0, duration: d });
      gsap.to(c.tick.scale, { ...(on ? K.rest : { x: 0, y: 0 }), duration: animate ? U.tick.duration : 0, ease: ease.pop });
    });
    cta.tag.set(num(list[i]));
  }

  // «ОПЛАТИТЬ» with the amount on a tag under it, so there is no separate «chosen» line and the word keeps its size
  const slot = y;
  const cta = taggedLamp(tk("topup.pay"), U.cta.w, { size: U.cta.size, fit: U.cta.fit, tag: num(list[pick]), star: true, onTap: () => void runTopup(list[pick], s) });
  choose(pick, false);
  const top = y + U.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + U.cta.bottom + K.tag.hang;
  s.errorSlot(slot, [cta]);
  void pic;
  s.tick((t) => {
    cta.update(t);
    cells.forEach((c) => tickSmall(c.btn, t * 1000));
  });
  s.present(y + B, [rSub, rPacks]);
  return s.done;
}
