// «ПОПОЛНИТЬ» (old shell/profile.js sheet({title:"ПОПОЛНИТЬ", tn:"epic"}) + profile/wallet.js + wallet.css): the note, the
// amounts as glass pills with a star (violet at rest, the chosen one green with a tick, as the discount's quantity
// chips are; owner 2026-12-16: gold words on gold glass could not be read, the pills «моргают и лагают») and the green
// «ОПЛАТИТЬ» lamp button with the amount on a tag. The pay flow is the first sheets' one: POST /api/wallet/topup, a Telegram invoice.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { palette } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { DEMO } from "../../services/api";
import { methods, topupPacks } from "../../services/game";
import { num } from "../../services/i18n";
import type { LampButton } from "../../ui/pixi/lampButton";
import { ease } from "../../design/tokens";
import { Sheet } from "./base";
import { runTopup, tk } from "./flows";
import { check, cryptoCap, lamp, note, smallButton, type SmallButton } from "./parts";

const K = sheetsLook, U = K.topup, SH = K.shop, B = K.layout.border;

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
  y += nt.height + Math.max(s.gap, U.note.gap);

  // the packs: two columns of small jelly buttons
  const P = U.packs;
  const colW = (cw - P.padX * 2 - P.gapX * (P.cols - 1)) / P.cols;
  const cells: { node: Container; rest: SmallButton; on: SmallButton; tick: Sprite; halo: Sprite }[] = [];
  list.forEach((n, i) => {
    const node = new Container({ label: `pack-${n}` });
    const halo = new Sprite(glow());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = palette[U.on.glow];
    halo.width = colW * U.on.glowK;
    halo.height = P.h * U.on.glowK;
    halo.position.set(colW / 2, P.h / 2);
    halo.alpha = 0;
    // two pills in one place, the green one shown over the violet when picked. No sheen on them: four bands crossing at
    // their own moments read as blinking, and each needs a mask
    const pillOf = (kind: "cap" | "jelly"): SmallButton => smallButton(num(n), { kind, size: P.size, w: colW, h: P.h, icon: { art: "rb_star", w: P.star }, shift: P.shift, sheen: false });
    const rest = pillOf("cap"), on = pillOf("jelly");
    on.alpha = 0;
    const tick = check(U.tick.size);
    tick.position.set(colW - U.tick.right, U.tick.y);
    tick.scale.set(0);
    node.addChild(halo, rest, on, tick);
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
    cells.push({ node, rest, on, tick, halo });
  });
  const prow = Math.ceil(list.length / P.cols);
  y += prow * P.h + (prow - 1) * P.gapY + P.padBottom + s.gap;

  function choose(i: number, animate: boolean): void {
    pick = i;
    if (animate) s.showError(null); // old choose(): a new pick takes the last refusal away
    cells.forEach((c, j) => {
      const on = j === i, d = animate ? U.on.duration : 0;
      // the violet pill leaves once the green one covers it: left under it, its amount showed as a second number
      gsap.killTweensOf(c.on);
      c.rest.visible = true;
      gsap.to(c.on, { alpha: on ? 1 : 0, duration: d, ease: ease.out, onComplete: () => void (c.rest.visible = !on) });
      // the picked one pops and comes back to its own size: standing bigger, it was drawn between pixels (soft)
      gsap.killTweensOf(c.node.scale);
      c.node.scale.set(K.rest.x, K.rest.y);
      if (on && animate) gsap.fromTo(c.node.scale, { x: U.on.pop, y: U.on.pop }, { ...K.rest, duration: d, ease: ease.pop });
      gsap.to(c.halo, { alpha: on ? U.on.glowAlpha : 0, duration: d });
      gsap.to(c.tick.scale, { ...(on ? K.rest : { x: 0, y: 0 }), duration: animate ? U.tick.duration : 0, ease: ease.pop });
    });
  }

  // «ОПЛАТИТЬ» (Telegram Stars; no price tag under it, owner 2026-12-16: the chosen amount is the marked button above)
  // and «КРИПТОЙ» under it, as the tries' shop has them (owner 2026-12-16): each one when the bot has its method on
  const ms = methods();
  const wantStars = ms.includes("stars"), wantCrypto = ms.includes("cryptobot") || DEMO;
  const slot = y;
  let cta: LampButton | null = null, cap: Container | null = null;
  choose(pick, false);
  if (wantStars) {
    cta = lamp(tk("topup.pay"), U.cta.w, { size: U.cta.size, fit: U.cta.fit, onTap: () => void runTopup(list[pick], s) });
    const top = y + U.cta.top;
    cta.position.set(cx, top + cta.h / 2);
    s.content.addChild(cta);
    y = top + cta.h + U.cta.bottom;
  }
  if (wantCrypto) {
    if (wantStars) y += U.crypto.top;
    cap = cryptoCap(() => void runTopup(list[pick], s, "cryptobot"));
    cap.position.set(cx, y + SH.crypto.h / 2);
    s.content.addChild(cap);
    y += SH.crypto.h + U.crypto.bottom;
  }
  if (!wantStars && !wantCrypto) {
    const none = note(tk("shop.none"), cw);
    none.position.set(cx, y + none.height / 2);
    s.content.addChild(none);
    y += none.height;
  }
  s.errorSlot(slot, [cta, cap].filter((c): c is Container => !!c));
  s.tick((t) => cta?.update(t));
  s.present(y + B, [rSub, rPacks]);
  return s.done;
}
