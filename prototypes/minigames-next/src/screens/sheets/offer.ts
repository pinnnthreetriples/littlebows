// «ЛИЧНАЯ СКИДКА» (old shell/v3.html #offerSheet, home.js, home/sheets.css): turning rays, a swinging price tag with the
// percent, the timer capsule (stopwatch, countdown, flame), the note and the green «КУПИТЬ ВИДЕО» lamp button. The button
// is the placeholder it was: a toast and the sheet closes. The percent and the time are the player's own discount
// (services/game.ts `getOffer`, the same the home's plate shows).
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { getOffer, offerLeft } from "../../services/game";
import { time } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { toast } from "../../ui/dom/toast";
import { capsule } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";
import { Sheet } from "./base";
import { tk } from "./flows";
import { glintMark, note, picH, roundRays, taggedLamp, text } from "./parts";

const K = sheetsLook, O = K.offer, B = K.layout.border;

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
    size: O.cta.size,
    fit: O.cta.fit,
    short: tk("offer.cta.short"),
    tag: `\u2212${o.pct}%`,
    onTap: () => {
      toast(tk("offer.soon"));
      s.close();
    },
  });
  const rest = s.top + s.gap * 3 + O.cap.h + nt.height + O.cta.top + cta.h + O.cta.bottom + K.tag.hang + B;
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
  const pct = text(`\u2212${o.pct}%`, "gold", T.pct.size, { fit: T.pct.fit, sw: T.pct.sw, depth: T.pct.depth });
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

  // the timer: stopwatch, the countdown, a flickering flame
  const C = O.cap, W = C.watch;
  // the characters in cells of fixed widths: a second ticking over moves nothing
  const clock = new DigitClock("gold", { size: C.time.size, sw: C.time.sw, depth: C.time.depth });
  clock.text = time(offerLeft(o));
  const fl = picH("sw_flame", C.flame);
  const content = W.size + C.gap + C.time.minW + C.gap + fl.width;
  const capW = content + C.h - C.pad * 2;
  const bar = new Container({ label: "timer" });
  bar.addChild(capsule(capW, C.h));
  const x0 = (capW - content) / 2;
  const watch = new Container({ label: "watch" });
  const wc = pic("sw_case", W.size);
  const wb = pic("sw_btn", W.btn);
  wb.position.set(0, W.btnY);
  const wh = pic("sw_hand", W.hand, 0.5, W.handAnchor);
  wh.position.set(0, W.handY);
  watch.addChild(wb, wc, wh);
  watch.position.set(x0 + W.size / 2, C.h / 2);
  clock.position.set(x0 + W.size + C.gap + C.time.minW / 2, C.h / 2);
  fl.anchor.set(0.5, W.flameAnchor);
  fl.position.set(x0 + content - fl.width / 2, C.h / 2 + C.flame * (W.flameAnchor - 0.5));
  bar.addChild(watch, clock, fl);
  bar.position.set(cx - capW / 2, y);
  s.content.addChild(bar);
  const fk = fl.scale.x;
  ticks.push((t) => {
    wh.rotation = (Math.floor((t % 1) * W.steps) / W.steps) * Math.PI * 2;
    wb.y = W.btnY + (t % 1 < W.hopFrac ? W.hop : 0);
    const f = 0.5 - 0.5 * Math.cos((t / C.flicker.period) * Math.PI);
    fl.scale.set(fk * (C.flicker.lo + (C.flicker.hi - C.flicker.lo) * (1 - f)), fk * (C.flicker.hi - (C.flicker.hi - C.flicker.lo) * (1 - f)));
    fl.rotation = C.flicker.turn * D2R * (f * 2 - 1);
  });
  y += C.h + s.gap;

  nt.position.set(cx, y + nt.height / 2);
  s.content.addChild(nt);
  y += nt.height + s.gap;

  const top = y + O.cta.top;
  cta.position.set(cx, top + cta.h / 2);
  s.content.addChild(cta);
  y = top + cta.h + O.cta.bottom + K.tag.hang;
  ticks.push((t) => cta.update(t));

  // the countdown runs while the sheet is open, to the discount's end
  ticks.push(() => (clock.text = time(offerLeft(o))));
  s.tick((t) => ticks.forEach((f) => f(t)));
  s.present(y + B);
  return s.done;
}
