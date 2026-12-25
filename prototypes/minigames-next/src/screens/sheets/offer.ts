// «ЛИЧНАЯ СКИДКА» (old shell/v3.html #offerSheet, home.js, home/sheets.css): turning rays, a swinging price tag with the
// percent, the timer capsule (stopwatch and countdown; no flame: owner 2026-12-17), the note and the green «КУПИТЬ ВИДЕО»
// lamp button with the percent on its corner. The button closes the game and opens the bot on its regular videos, where the
// discount applies by itself (owner 2026-12-23); the demo has no bot and says so. The percent and the time are the player's own discount
// (services/game.ts `getOffer`, the same the home's plate shows).
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { D2R } from "../../fx/curves";
import { getOffer, offerLeft } from "../../services/game";
import { time } from "../../services/i18n";
import { toChat } from "../../services/session";
import { DEMO } from "../../services/api";
import { DigitClock } from "../../ui/pixi/clock";
import { notice } from "../../ui/notice";
import { capsule } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { Sticker } from "../../ui/pixi/sticker";
import { Sheet } from "./base";
import { tk } from "./flows";
import { note, roundRays, taggedLamp } from "./parts";
import { glintMark } from "../../ui/pixi/glint";

const K = sheetsLook, O = sheetsLateLook.offer, B = K.layout.border;

/** Opens the sheet of the player's discount; nothing without one. */
export async function openOffer(): Promise<void> {
  const o = getOffer();
  if (!o) return;
  const s = await Sheet.open({ title: tk("offer.title"), tone: "legend", home: true });
  const cx = s.bw / 2, cw = s.inner;
  let y = s.top;
  const ticks: ((t: number) => void)[] = [];

  // the note and the button are laid out first: on a short screen the picture block gives up the height they need (on
  // 320 × 480 the ribbon's word was cut off at the top)
  const nt = note(tk("offer.note"), cw);
  const cta = taggedLamp(tk("offer.cta"), Math.min(O.cta.w, cw), {
    short: tk("offer.cta.short"),
    tag: `\u2212${o.pct}%`,
    onTap: () => {
      if (DEMO) notice("soon", tk("offer.soon"));
      else toChat(o.url);
      s.close();
    },
  });
  const rest = s.top + s.gap * 3 + O.cap.h + nt.height + cta.above + O.cta.top + cta.h + O.cta.bottom + B;
  const k = Math.max(K.tag.offMin, Math.min(1, (s.maxH - rest) / O.off.h));

  // the picture block: rays, the tag on its string with its glints
  const off = new Container({ label: "off" });
  off.position.set(cx * (1 - k), y);
  off.scale.set(k);
  const rays = new Sprite(roundRays("winrays"));
  rays.anchor.set(0.5);
  rays.blendMode = "add";
  rays.alpha = O.off.haloAlpha;
  rays.width = rays.height = O.off.halo;
  rays.position.set(cx, O.off.h / 2);
  ticks.push((t) => (rays.rotation = (t / O.off.spin) * Math.PI * 2));
  const T = O.tag;
  const tag = new Container({ label: "tag" });
  const pivot = T.h * T.pivotY;
  const body = pic("pt_tag", T.w, 0.5, 0);
  body.y = -pivot;
  const ring = pic("pt_ring", T.ring.w);
  ring.position.set(T.ring.x + T.ring.w / 2 - T.w / 2, T.ring.y + T.ring.w / 2 - pivot);
  const pct = new Sticker({ text: `\u2212${o.pct}%`, role: "num", fit: T.pct.fit });
  pct.position.set(0, T.pct.y - pivot);
  tag.addChild(body, ring, pct);
  for (const g of O.glints) {
    const m = glintMark(g.size, g.lag);
    m.position.set(T.w * g.x, T.h * g.y - pivot);
    tag.addChild(m);
    ticks.push((t) => m.tick(t));
  }
  tag.position.set(cx, O.off.h - T.h + pivot);
  ticks.push((t) => {
    tag.rotation = T.swing * D2R * Math.sin((t / T.period) * Math.PI * 2);
    pct.scale.set(T.pct.base + T.pct.amp * Math.sin((t / T.pct.period) * Math.PI * 2));
  });
  off.addChild(rays, tag);
  s.content.addChild(off);
  y += O.off.h * k + s.gap;

  // the timer: stopwatch and the countdown
  const C = O.cap, W = C.watch;
  // the characters in cells of fixed widths: a second ticking over moves nothing
  const clock = new DigitClock("num");
  clock.text = time(offerLeft(o));
  const content = W.size + C.gap + C.time.minW;
  const capW = content + C.h - C.pad * 2;
  const bar = new Container({ label: "timer" });
  bar.addChild(capsule(capW, C.h));
  const x0 = (capW - content) / 2;
  const watch = new Stopwatch(W);
  watch.position.set(x0 + W.size / 2, C.h / 2);
  clock.position.set(x0 + W.size + C.gap + C.time.minW / 2, C.h / 2);
  bar.addChild(watch, clock);
  bar.position.set(cx - capW / 2, y);
  s.content.addChild(bar);
  ticks.push((t) => watch.tick(t));
  y += C.h + s.gap;

  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  y += nt.height + s.gap;

  const top = y + cta.above + O.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + O.cta.bottom;
  ticks.push((t) => {
    cta.update(t);
    cta.tag.tick(t);
  });

  // the countdown runs while the sheet is open, to the discount's end: then there is nothing to sell with it
  ticks.push(() => {
    const left = offerLeft(o);
    clock.text = time(left);
    if (left > 0 || s.isClosed) return;
    s.close();
    notice("alert", tk("offer.over"));
  });
  s.tick((t) => ticks.forEach((f) => f(t)));
  s.present(y + B);
  return s.done;
}
