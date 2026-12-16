// «ПОПЫТКИ» (old shell/v3.html #shop + buy.js + home/sheets.css): a ribbon, the note, three packs of tickets with their
// prices, the big green «N ЗВЁЗД» lamp button and the «WITH CRYPTO» capsule (no sum: the Mini App shows stars only). What is bought and how it is paid is the
// first sheets' logic: POST /api/tries/buy, a Telegram invoice (stars), CryptoBot out of sight.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite } from "pixi.js";
import { haptic, tg } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, palette } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { buyTries, getWallet, methods, packs, refresh } from "../../services/game";
import { num } from "../../services/i18n";
import { toast } from "../../ui/dom/toast";
import { Frame, panel } from "../../ui/pixi/frames";
import { pic, pressable } from "../../ui/pixi/kit";
import { DEMO } from "../../services/api";
import { Sheet } from "./base";
import { pay, refuse, tk } from "./flows";
import { check, lamp, note, pill, text } from "./parts";
import type { LampButton } from "../../ui/pixi/lampButton";

const K = sheetsLook, SH = K.shop, P = SH.pack, B = K.layout.border;
type Pack = { count: number; stars: number; cents: number };

/** One pack: the drawn panel, a stack of tickets, the count and the price pill; chosen = lifted, green, with a tick. */
class PackCard extends Container {
  private lift = new Container();
  private jel: Frame;
  private halo = new Sprite(glow());
  private stack = new Container();
  private stackIn = new Container();
  private ok: Sprite;
  private picked = false;
  constructor(readonly pack: Pack, readonly w: number) {
    super({ label: "pack" });
    const h = P.h;
    this.hitArea = new Rectangle(0, 0, w, h);
    this.eventMode = "static";
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette.gold4;
    this.halo.alpha = 0;
    this.halo.width = w * P.on.glowK;
    this.halo.height = h * P.on.glowK;
    this.halo.position.set(w / 2, h / 2);
    const frame = panel(w, h, P.border);
    this.jel = new Frame("bt_glass", w - P.on.jelly * 2, h - P.on.jelly * 2, P.on.border);
    // it grows from its middle when the card is picked
    this.jel.pivot.set(w / 2 - P.on.jelly, h / 2 - P.on.jelly);
    this.jel.position.set(w / 2, h / 2);
    this.jel.alpha = 0;
    // the stack of tickets: 1, 3 or 5 of them, fanned
    const [k1, k3, k5] = P.tickets.counts, k = pack.count <= P.tickets.one ? k1 : pack.count <= P.tickets.few ? k3 : k5;
    for (let j = 0; j < k; j++) {
      const d = j - (k - 1) / 2;
      const tkt = pic("tk_body", P.stack.w);
      tkt.position.set(d * P.stack.spread, -j * P.stack.rise);
      tkt.rotation = d * P.stack.turn * D2R;
      this.stackIn.addChild(tkt);
    }
    this.stack.addChild(this.stackIn);
    this.stack.position.set(w / 2, P.stackY);
    const n = text(tk("home.triesBadge", { n: num(pack.count) }), "gold", P.count.size);
    n.position.set(w / 2, P.countY);
    const pill = this.pill();
    pill.position.set(w / 2, P.priceY);
    this.ok = check(P.ok.size);
    this.ok.position.set(w - P.ok.right, P.ok.top);
    this.ok.scale.set(0);
    this.lift.addChild(this.halo, frame, this.jel, this.stack, n, pill, this.ok);
    this.addChild(this.lift);
  }
  private pill(): Container {
    const L = P.pill, c = new Container();
    const star = pic("fx_star", L.star);
    const price = text(num(this.pack.stars), "price", L.size);
    const pw = L.pad * 2 + L.star + L.gap + price.textWidth;
    c.addChild(new Graphics().roundRect(-pw / 2, -L.h / 2, pw, L.h, L.h / 2).fill({ color: palette.ink5, alpha: L.alpha }));
    star.position.set(-pw / 2 + L.pad + L.star / 2, 0);
    price.position.set(-pw / 2 + L.pad + L.star + L.gap + price.textWidth / 2, 0);
    c.addChild(star, price);
    return c;
  }
  choose(on: boolean, animate: boolean): void {
    if (on === this.picked && animate) {
      // tapped again: the tickets jump
      gsap.killTweensOf([this.stackIn.scale, this.stackIn]);
      gsap.fromTo(this.stackIn.scale, { x: P.pick.from, y: P.pick.from }, { ...K.rest, duration: P.pick.duration, ease: ease.pop });
      gsap.fromTo(this.stackIn, { rotation: P.pick.turn * D2R }, { rotation: 0, duration: P.pick.duration, ease: ease.pop });
      return;
    }
    this.picked = on;
    // a new pick ends whatever the last one was still doing (two picks in a row left the cards between two states)
    gsap.killTweensOf([this.lift, this.jel, this.jel.scale, this.halo, this.ok.scale, this.stackIn.scale, this.stackIn]);
    this.jel.scale.set(K.rest.x, K.rest.y);
    this.stackIn.scale.set(K.rest.x, K.rest.y);
    this.stackIn.rotation = 0;
    const O = P.on;
    if (!animate) {
      this.lift.y = on ? -O.lift : 0;
      this.jel.alpha = on ? 1 : 0;
      this.halo.alpha = on ? O.glowAlpha : 0;
      this.ok.scale.set(on ? K.rest.x : 0, on ? K.rest.y : 0);
      return;
    }
    if (on) {
      // picked: the green glass opens from the middle at once, the card hops up, then the tick lands
      gsap.to(this.jel, { alpha: 1, duration: O.inT, ease: ease.out });
      gsap.fromTo(this.jel.scale, { x: O.from, y: O.from }, { ...K.rest, duration: O.duration, ease: ease.pop });
      gsap.to(this.lift, { y: -O.lift, duration: O.duration, ease: ease.pop });
      gsap.to(this.halo, { alpha: O.glowAlpha, duration: O.duration, ease: ease.out });
      gsap.to(this.ok.scale, { ...K.rest, duration: P.ok.duration, delay: O.inT, ease: ease.pop });
      gsap.fromTo(this.stackIn.scale, { x: P.pick.from, y: P.pick.from }, { ...K.rest, duration: P.pick.duration, ease: ease.pop });
    } else {
      // left: it settles quickly, before the new one has opened (two cards half green at once looked muddy)
      gsap.to(this.jel, { alpha: 0, duration: O.outT, ease: ease.out });
      gsap.to(this.lift, { y: 0, duration: O.duration, ease: ease.out });
      gsap.to(this.halo, { alpha: 0, duration: O.outT, ease: ease.out });
      gsap.to(this.ok.scale, { x: 0, y: 0, duration: O.outT, ease: ease.in });
    }
  }
  tick(t: number): void {
    const w = this.picked ? 0.5 - 0.5 * Math.cos((t / P.stack.bobPeriod) * Math.PI * 2) : 0;
    this.stack.y = P.stackY - P.stack.bob * w;
    this.stack.rotation = -P.stack.bobTurn * w * D2R;
  }
}


export async function openShop(): Promise<void> {
  const list: Pack[] = packs();
  const ms = methods();
  const s = await Sheet.open({ title: tk("shop.title"), tone: "legend", home: true });
  const cx = s.bw / 2, cw = s.inner;
  let pick = Math.min(1, list.length - 1);
  let y = s.top;

  const nt = note(tk("shop.note"), cw);
  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  y += nt.height + Math.max(s.gap, SH.note.gap);

  const colW = (cw - SH.gap * (SH.cols - 1)) / SH.cols;
  const cards = list.map((p, i) => {
    const c = new PackCard(p, colW);
    c.position.set(B + (i % SH.cols) * (colW + SH.gap), y + Math.floor(i / SH.cols) * (P.h + SH.gap));
    c.on("pointertap", () => {
      haptic("press");
      choose(i);
    });
    s.content.addChild(c);
    return c;
  });
  const rows = Math.ceil(list.length / SH.cols);
  y += rows * P.h + (rows - 1) * SH.gap + s.gap;

  const wantStars = ms.includes("stars"), wantCrypto = ms.includes("cryptobot") || DEMO;
  let cta: LampButton | null = null;
  let cap: Container | null = null;
  let running = false;
  const run = async (method: "stars" | "cryptobot"): Promise<void> => {
    if (running) return;
    running = true;
    s.busy(true);
    const p = list[pick];
    const was = getWallet().tries;
    try {
      const r = await buyTries(p.count, method);
      if (!r.url) {
        toast(tk("shop.paid")); // demo: the wallet already changed
        s.close();
      } else if (method === "stars") {
        // no number in the toast: the server may not have counted the payment yet
        if (await pay(r.url, () => getWallet().tries !== was, tk("shop.paid"))) s.close();
      } else {
        // CryptoBot: paid out of sight; the numbers are re-read when the player returns
        if (/^https:\/\/t\.me\//.test(r.url) && tg?.openTelegramLink) tg.openTelegramLink(r.url);
        else window.open(r.url, "_blank", "noopener");
        toast(tk("shop.cryptoLater"));
        const back = (): void => {
          if (document.visibilityState === "visible") {
            document.removeEventListener("visibilitychange", back);
            void refresh().catch(() => undefined);
          }
        };
        document.addEventListener("visibilitychange", back);
        s.close();
      }
    } catch (e) {
      refuse(e, s);
    } finally {
      running = false;
      s.busy(false);
    }
  };

  const slot = y;
  if (wantStars) {
    // no price tag under it (owner 2026-12-16: «125 звёзд убери»): the chosen pack's card says its price
    cta = lamp(tk("sheets.starsBtn"), SH.cta.w, { size: SH.cta.size, fit: SH.cta.fit, onTap: () => void run("stars") });
    const top = y + SH.cta.top;
    cta.position.set(cx, top + cta.h / 2);
    s.content.addChild(cta);
    y = top + cta.h + SH.cta.bottom + s.gap;
  }
  if (wantCrypto) {
    const C = SH.crypto;
    cap = new Container({ label: "payCrypto" });
    const frame = pill(C.w, C.h, "cap");
    const word = text(tk("sheets.cryptoCap"), "btnViolet", C.size, { fit: C.fit });
    word.position.set(C.w / 2, C.h / 2);
    cap.addChild(frame, word);
    cap.pivot.set(C.w / 2, C.h / 2);
    cap.position.set(cx, y + C.h / 2);
    pressable(cap, () => void run("cryptobot"), { scale: C.press, hit: { x: 0, y: 0, w: C.w, h: C.h } });
    s.content.addChild(cap);
    y += C.h;
  }
  if (!wantStars && !wantCrypto) {
    const none = note(tk("shop.none"), cw);
    none.position.set(cx, y + none.height / 2);
    s.content.addChild(none);
    y += none.height;
  }

  s.errorSlot(slot, [cta, cap].filter((c): c is Container => !!c));

  function choose(i: number): void {
    pick = i;
    cards.forEach((c, j) => c.choose(j === i, true));
  }
  cards.forEach((c, j) => c.choose(j === pick, false));
  s.tick((t) => {
    cards.forEach((c) => c.tick(t));
    cta?.update(t);
  });
  s.present(y + B);
  return s.done;
}
