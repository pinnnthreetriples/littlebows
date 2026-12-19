// «ЗВЁЗДЫ» in the profile (owner 2026-12-19, the casino's rule): one block that shows at once how many stars can be played,
// how many can be taken out and how many work in the staking. On top the total (play + out, the staked ones not counted),
// under it two pockets side by side — «ИГРОВОЙ» with the green «+» (top up), «К ВЫВОДУ» with the line of the withdrawal's
// window and «ВЫВЕСТИ» — and the staking's strip: staked · the speed, the dripping income, «ЗАБРАТЬ n ★» or «›». While
// everything is zero the strip's place holds the big «ПОПОЛНИТЬ». Numbers count up or down to a new value.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { profileLook } from "../../design/parts/profile";
import { stakingLook } from "../../design/parts/staking";
import { ease, palette } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { DAY, getWithdraw, type Wallet } from "../../services/game";
import { isRtl, num, t as tr, time } from "../../services/i18n";
import type { Totals } from "../../services/staking";
import { plate } from "../../ui/pixi/frames";
import { label, pic, pressable, type Label } from "../../ui/pixi/kit";
import { Odometer } from "../../ui/pixi/odometer";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { smallButton, tickSmall, type SmallButton } from "../sheets/parts";
import { incomeParts } from "../staking/parts";
import type { Anim, Part } from "./cards";

const S = profileLook.layout.stars, P = S.pocket, ST = S.strip, M = profileLook.motion, SK = stakingLook;
const TAU = Math.PI * 2;
const unit = (t: number, period: number): number => 0.5 + 0.5 * Math.sin((t / period) * TAU);
/** whole days left (a part of a day counts as a day) */
const daysOf = (left: number): number => Math.ceil(left / DAY);
/** the speed «+14 ★ в сутки»: a tenth of a star while it is small, whole stars from ten a day */
const SPEED_WHOLE = 10, TENTHS = 10; // not-look: the speed's rounding
const speedWord = (perDay: number): string => tr("stars.speed", { n: num(perDay >= SPEED_WHOLE ? Math.floor(perDay) : Math.floor(perDay * TENTHS) / TENTHS) });
const HOURS = 24, MINUTES = 60; // not-look: units of time

/** A number that counts to a new value (up or down) instead of jumping; `bump` swells its holder once it moves. */
function counter(set: (v: number) => void): { to(v: number, roll: boolean): void } {
  const o = { v: NaN };
  let last = NaN, target = NaN;
  return {
    to(v, roll) {
      if (v === target) return;
      target = v;
      gsap.killTweensOf(o);
      if (!roll || Number.isNaN(o.v)) {
        o.v = last = v;
        set(v);
        return;
      }
      gsap.to(o, {
        v, duration: M.count.duration, ease: ease.out,
        onUpdate: () => {
          const r = Math.round(o.v);
          if (r !== last) set((last = r));
        },
      });
    },
  };
}

/** what «К ВЫВОДУ» says and offers now: its line, the window's share gone by (null: no bar), its button (null: none) */
interface OutLook { line: string; bar: number | null; btn: { text: string; go: boolean } | null; off: boolean }
function outLook(out: number): OutLook {
  const w = getWithdraw();
  if (out <= 0) return { line: tr("stars.outEmpty"), bar: null, btn: null, off: true };
  const plain = { text: tr("profile.withdraw"), go: false };
  if (w.state === "run") {
    const line = w.left < DAY ? tr("stars.wdClock", { t: time(w.left) }) : tr("stars.wdIn", { n: daysOf(w.left) });
    return { line, bar: Math.min(1, Math.max(0, 1 - w.left / (w.days * DAY))), btn: plain, off: false };
  }
  if (w.state === "ready") {
    return out >= w.min
      ? { line: tr("stars.wdOpen"), bar: null, btn: { text: tr("stars.wdGo", { n: num(out) }), go: true }, off: false }
      : { line: tr("stars.wdShort", { n: num(w.min - out) }), bar: null, btn: plain, off: false };
  }
  return { line: tr("stars.wdNone"), bar: null, btn: plain, off: false };
}

/** One or two lines of `text` in `room`: the words split where the longer line is the shortest. */
function lines(a: StarLine, b: StarLine, text: string, room: number): number {
  a.text = text;
  b.visible = false;
  if (a.textWidth <= room) return 1;
  const words = text.split(" ");
  let best = { w: Infinity, i: 1 };
  for (let i = 1; i < words.length; i++) {
    a.text = words.slice(0, i).join(" ");
    b.text = words.slice(i).join(" ");
    const w = Math.max(a.textWidth, b.textWidth);
    if (w < best.w) best = { w, i };
  }
  a.text = words.slice(0, best.i).join(" ");
  b.text = words.slice(best.i).join(" ") || " ";
  b.visible = words.length > 1;
  return b.visible ? 2 : 1;
}

interface Pocket {
  c: Container; bg: Sprite | null; cap: Label; n: Price; a: StarLine; b: StarLine; track: Sprite | null; fill: Sprite | null;
  btn: SmallButton | null; key: string; w: number;
}
function pocket(): Pocket {
  const c = new Container({ label: "pocket" });
  const cap = label(" ", "cap", { align: "center" }), n = new Price("0", "numS");
  const a = new StarLine(" ", "line", { align: 0.5 }), b = new StarLine(" ", "line", { align: 0.5 });
  c.addChild(cap, n, a, b);
  return { c, bg: null, cap, n, a, b, track: null, fill: null, btn: null, key: "", w: 0 };
}

export interface StarsBlock extends Part {
  /** the block's height now (the strip comes and goes) */
  readonly h: number;
  setW(w: number): void;
  texts(): void;
  /** the wallet and the staking (null: staking is off); `roll`: the numbers count to the new values */
  show(w: Wallet, s: Totals | null, roll: boolean): void;
}
export interface StarsActions { topup(): void; withdraw(): void; staking(): void; claim(): void; put(): void }

export function starsBlock(on: StarsActions): StarsBlock {
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  let W = 0;
  // ---- the total
  const total = new Container({ label: "total" });
  const star = pic("rb_star", S.total.star);
  const big = new Sticker({ text: "0", role: "big", fit: S.total.fit, anchor: 0 });
  total.addChild(star, big);
  const cap = new Sticker({ text: " ", role: "line" });
  root.addChild(total, cap);
  const setTotal = (v: number): void => {
    big.text = num(v);
    const w = S.total.star + S.total.gap + big.textWidth;
    star.position.set(-w / 2 + S.total.star / 2, 0);
    big.position.set(-w / 2 + S.total.star + S.total.gap, 0);
  };
  anims.push((t) => star.scale.set((S.total.star / star.texture.width) * (M.twinkle.from + (M.twinkle.to - M.twinkle.from) * unit(t, M.twinkle.period))));
  // ---- the pockets
  const play = pocket(), out = pocket();
  root.addChild(play.c, out.c);
  const fitP = (p: Pocket): void => {
    const room = p.w - 2 * P.fit;
    p.cap.scale.set(Math.min(1, room / Math.max(1, p.cap.textWidth)));
    p.n.scale.set(Math.min(1, room / Math.max(1, p.n.textWidth)));
  };
  const setNum = (p: Pocket) => (v: number): void => {
    p.n.text = num(v);
    fitP(p);
  };
  const cTotal = counter(setTotal), cPlay = counter(setNum(play)), cOut = counter(setNum(out));
  /** the pocket's lines (one or two, on the middle of the room between the number and the button) and its bar */
  const placeLines = (p: Pocket, text: string, bar: number | null): void => {
    const n = lines(p.a, p.b, text, p.w - 2 * P.fit);
    const [z0, z1] = P.zone, tall = n * P.lineH + (bar === null ? 0 : P.bar.gap + P.bar.h);
    const y0 = (z0 + z1) / 2 - tall / 2;
    p.a.position.set(p.w / 2, y0 + P.lineH / 2);
    p.b.position.set(p.w / 2, y0 + P.lineH + P.lineH / 2);
    p.track?.destroy();
    p.fill?.destroy();
    p.track = p.fill = null;
    if (bar === null) return;
    const bw = p.w - 2 * P.btn.side;
    p.track = plate(bw, P.bar.h, { fill: P.bar.track, alpha: P.bar.trackA, r: P.bar.h / 2 });
    p.fill = plate(Math.max(P.bar.h, bw * bar), P.bar.h, { fill: P.bar.fill, alpha: 1, r: P.bar.h / 2 });
    p.track.position.set(P.btn.side, y0 + n * P.lineH + P.bar.gap);
    p.fill.position.copyFrom(p.track.position);
    p.c.addChild(p.track, p.fill);
  };
  const button = (p: Pocket, text: string, kind: "jelly" | "cap", after: boolean, fn: () => void, sign = false): void => {
    const bw = p.w - 2 * P.btn.side;
    p.btn = smallButton(sign ? " " : text, { kind, h: P.btn.h, w: bw, fit: bw - 2 * P.btn.side, after: after ? { art: "rb_star", w: P.btn.star } : undefined, sheen: kind === "jelly" });
    if (sign) {
      const s = new Sticker({ text: "+", role: "big" });
      s.position.set(bw / 2, P.btn.h / 2 + P.btn.sign);
      p.btn.addChild(s);
    }
    p.btn.position.set(P.btn.side, P.btn.y);
    pressable(p.btn, fn);
    p.c.addChild(p.btn);
  };
  // ---- the staking's strip, or «ПОПОЛНИТЬ» big in its place while everything is zero
  const strip = new Container({ label: "strip" });
  const face = new Container({ label: "stripFace" });
  const heap = pic("st_heap", ST.heap.w);
  const top = new StarLine(" ", "line", { align: 0 });
  const odo = new Odometer("numS", "numS");
  const incStar = pic("rb_star", ST.text.star);
  const arrow = pic("bt_next", ST.arrow.size);
  face.addChild(heap, top, odo, incStar, arrow);
  strip.addChild(face);
  pressable(face, () => on.staking());
  root.addChild(strip);
  const R = S.ready, light = new Sprite(glow());
  light.anchor.set(0.5);
  light.blendMode = "add";
  light.tint = palette[R.tint];
  light.visible = false;
  strip.addChild(light);
  let stripBg: Sprite | null = null, stripBtn: SmallButton | null = null, stripKey = "", big0: SmallButton | null = null;
  anims.push((t, now) => {
    if (light.visible) light.alpha = R.lo + (R.hi - R.lo) * unit(t, R.period);
    for (const p of [play, out]) if (p.btn) tickSmall(p.btn, now);
    if (stripBtn) tickSmall(stripBtn, now);
    if (big0) tickSmall(big0, now);
    heap.y = ST.h / 2 - SK.motion.heap.dy * unit(t, SK.motion.heap.period);
    const k = unit(t, SK.motion.nudge.period);
    arrow.x = (isRtl() ? ST.arrow.right : W - 2 * S.pad - ST.arrow.right) + (isRtl() ? -1 : 1) * SK.motion.nudge.dx * k;
  });

  let last: { w: Wallet; s: Totals | null } | null = null, zero = false, h: number = S.h;
  const sx = (x: number, w: number): number => (isRtl() ? w - x : x);
  /** the pale capsule's line under the income: when the next star drips */
  const waitLine = (s: Totals): string => {
    if (s.perDay <= 0 || s.income >= 1) return "";
    const hh = ((Math.ceil(s.income) - s.income || 1) / s.perDay) * HOURS;
    return tr("stake.nextStar", { t: hh >= 1 ? tr("stake.inH", { n: Math.ceil(hh) }) : tr("stake.inM", { n: Math.max(1, Math.ceil(hh * MINUTES)) }) });
  };

  /** the strip's button: «ЗАБРАТЬ n ★» green, a pale «ЗАБРАТЬ» with when the next star comes, «ВЛОЖИТЬ», or none («›») */
  const stripButton = (s: Totals, w: Wallet): void => {
    const sw = W - 2 * S.pad, whole = Math.floor(s.income);
    const wait = s.perDay > 0 && whole < 1 ? Math.max(0, ((Math.ceil(s.income) - s.income || 1) / s.perDay) * HOURS) : -1;
    const kind = whole >= 1 ? `c${whole}` : s.staked > 0 ? `w${wait >= 1 ? Math.ceil(wait) : -Math.ceil(wait * MINUTES)}` : w.stars > 0 ? "put" : "none";
    if (kind === stripKey) return;
    stripKey = kind;
    stripBtn?.destroy({ children: true });
    stripBtn = null;
    arrow.visible = kind === "none";
    if (kind === "none") return;
    const word = whole >= 1 ? tr("stake.claim", { n: num(whole) }) : kind === "put" ? tr("stars.put") : waitLine(s) || tr("stake.take");
    const go = whole >= 1 || kind === "put";
    stripBtn = smallButton(word, { kind: go ? "jelly" : "cap", h: ST.btn.h, tight: true, after: whole >= 1 ? { art: "rb_star", w: ST.btn.star } : undefined, sheen: go });
    stripBtn.alpha = go ? 1 : ST.btn.off;
    stripBtn.position.set(isRtl() ? ST.btn.right : sw - ST.btn.right - stripBtn.w, (ST.h - ST.btn.h) / 2);
    if (go) pressable(stripBtn, whole >= 1 ? on.claim : on.put);
    else pressable(stripBtn, on.staking);
    light.visible = whole >= 1;
    light.position.set(stripBtn.x + stripBtn.w / 2, ST.h / 2);
    light.width = stripBtn.w * R.w;
    light.height = ST.btn.h * R.h;
    strip.addChild(stripBtn);
  };
  let stripW = 0;
  const placeStrip = (s: Totals | null, w: Wallet): void => {
    const sw = W - 2 * S.pad;
    strip.position.set(S.pad, ST.y);
    if (stripW !== sw) {
      stripW = sw;
      stripBg?.destroy();
      stripBg = plate(sw, ST.h, { r: ST.r, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW });
      face.addChildAt(stripBg, 0);
    }
    face.visible = !zero && !!s;
    light.visible = light.visible && face.visible;
    if (!zero || big0?.w !== sw) {
      big0?.destroy({ children: true });
      big0 = null;
    }
    if (zero) {
      stripBtn?.destroy({ children: true });
      stripBtn = null;
      stripKey = "";
      if (big0) return;
      big0 = smallButton(tr("profile.topup"), { kind: "jelly", h: S.topup.h, w: sw });
      big0.y = (ST.h - S.topup.h) / 2;
      pressable(big0, on.topup);
      strip.addChild(big0);
      return;
    }
    if (!s) return;
    stripButton(s, w);
    const rtl = isRtl(), narrow = sw < ST.narrow, tx = narrow ? ST.text.x0 : ST.text.x;
    heap.visible = !narrow;
    heap.x = sx(ST.heap.x, sw);
    top.position.set(sx(tx, sw), ST.text.top);
    const p = incomeParts(s.income, SK.motion.digits);
    odo.show(p.whole, p.frac);
    const ox = sx(tx, sw), dir = rtl ? -1 : 1;
    odo.position.set(ox + (dir * odo.span) / 2, ST.text.inc);
    incStar.position.set(ox + dir * (odo.span + ST.text.gap + ST.text.star / 2), ST.text.inc);
    // the line fits what is left before the button
    const end = stripBtn ? (rtl ? sw - stripBtn.x - stripBtn.w : stripBtn.x) : sw - ST.arrow.right - ST.arrow.size;
    const room = end - tx - ST.btn.right;
    top.text = s.staked > 0 ? tr("stars.stakeLine", { s: num(s.staked), speed: speedWord(s.perDay) }) : tr("stars.stakeNone");
    const k = Math.min(1, room / Math.max(1, top.textWidth));
    top.scale.x = k;
  };

  const layout = (): void => {
    if (!W || !last) return;
    const { w, s } = last;
    const pw = Math.floor((W - 2 * S.pad - P.gap) / 2);
    for (const p of [play, out]) {
      if (p.w !== pw) {
        p.w = pw;
        p.bg?.destroy();
        p.bg = plate(pw, P.h, { r: P.r, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW });
        p.c.addChildAt(p.bg, 0);
        p.cap.position.set(pw / 2, P.capY);
        p.n.position.set(pw / 2, P.numY);
        p.key = "";
        fitP(p);
      }
    }
    // «ИГРОВОЙ» on the start side
    const [first, second] = isRtl() ? [out, play] : [play, out];
    first.c.position.set(S.pad, P.y);
    second.c.position.set(S.pad + pw + P.gap, P.y);
    // «ИГРОВОЙ»: its line and «+»
    const pk = `${pw}|${tr("stars.playSub")}`;
    if (play.key !== pk) {
      play.key = pk;
      play.btn?.destroy({ children: true });
      placeLines(play, tr("stars.playSub"), null);
      button(play, "+", "jelly", false, on.topup, true);
    }
    // «К ВЫВОДУ»: its line, bar and button by the window's state
    const o = outLook(w.out), ok = `${pw}|${o.line}|${o.bar === null ? "" : Math.round(o.bar * P.bar.steps)}|${o.btn?.text}|${o.btn?.go}`;
    if (out.key !== ok) {
      out.key = ok;
      out.btn?.destroy({ children: true });
      out.btn = null;
      placeLines(out, o.line, o.bar);
      if (o.btn) button(out, o.btn.text, o.btn.go ? "jelly" : "cap", o.btn.go, on.withdraw);
      for (const c of [out.cap, out.n]) c.alpha = o.off ? P.off : 1;
    }
    placeStrip(s, w);
  };

  return {
    root, anims,
    get h() {
      return h;
    },
    setW(w) {
      W = w;
      total.position.set(W / 2, S.total.y);
      cap.position.set(W / 2, S.cap.y);
      cap.setFit(W - 2 * S.pad);
      play.w = out.w = 0;
      stripKey = "";
      layout();
    },
    texts() {
      cap.text = tr("stars.total");
      play.cap.text = tr("stars.play");
      out.cap.text = tr("stars.out");
      play.key = out.key = stripKey = "";
      fitP(play);
      fitP(out);
      layout();
    },
    show(w, s, roll) {
      zero = w.stars <= 0 && (!s || (s.staked <= 0 && s.income < 1));
      const was = last;
      last = { w, s };
      h = zero || s ? S.h : ST.y;
      cTotal.to(w.stars, roll);
      cPlay.to(w.play, roll);
      cOut.to(w.out, roll);
      if (!was || was.w !== w || roll) layout();
      else placeStrip(s, w);
    },
  };
}
