// The parts of the staking screen: the vault (the heap of star coins in its light, income rising from it, the rolling
// counter, «ЗАБРАТЬ» and «+», the two numbers under it) and the profile's card that leads to the screen. Each builder returns its container and its per-frame motion; the numbers come in by their setters.
import { Container, Sprite } from "pixi.js";
import { settings } from "../../core/quality";
import type { ArtName } from "../../design/art";
import { stakingLook } from "../../design/parts/staking";
import { palette } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { glow, rays } from "../../fx/textures";
import { isRtl, num, numParts, t as tr } from "../../services/i18n";
import { plate } from "../../ui/pixi/frames";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { Odometer } from "../../ui/pixi/odometer";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { smallButton, tickSmall, type SmallButton } from "../sheets/parts";

const L = stakingLook.layout, M = stakingLook.motion;
/** a day in hours, an hour in minutes; the speed is told in tenths of a star below ten a day */
const HOURS = 24, MINUTES = 60, SPEED_WHOLE = 10, SPEED_TENTHS = 10; // not-look: units of time and of the speed's rounding
const TAU = Math.PI * 2;

export type Anim = (t: number, now: number) => void;
export interface Part { root: Container; anims: Anim[] }

const unit = (t: number, period: number, delay = 0): number => 0.5 + 0.5 * Math.sin(((t + delay) / period) * TAU);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** the speed «+14 ★ в сутки»: a tenth of a star while it is small, whole stars from ten a day */
const speedWord = (perDay: number): string => tr("stake.speed", { n: num(perDay >= SPEED_WHOLE ? Math.floor(perDay) : Math.floor(perDay * SPEED_TENTHS) / SPEED_TENTHS) });

/** the income as its two parts: whole stars and `digits` of a star */
export const incomeParts = (v: number, digits: number): { whole: string; frac: string } => {
  const p = numParts(v, digits);
  return { whole: "+" + p.whole, frac: p.frac };
};

// ---- the vault ---------------------------------------------------------------------------------------------------
export interface Vault extends Part {
  /** where the balance's stars fly from (the button's middle, in the vault's space) */
  readonly from: { x: number; y: number };
  setW(w: number): void;
  /** the balance's number in its pocket (the claimed stars fly to its star; the screen counts it up) */
  readonly bal: Price;
  /** the balance's number changed its width: its pocket fits it again */
  fitBal(): void;
  /** the dripping income (rolls the counter), the stars staked and the stars a day they bring */
  show(income: number, staked: number, perDay: number, roll: boolean): void;
  /** the words of the current language */
  texts(): void;
}
export function vault(onClaim: () => void, onAdd: () => void): Vault {
  const V = L.vault, root = new Container({ label: "vault" }), anims: Anim[] = [];
  let W = 0;
  // the light: the fan of rays turning slowly and the warm glow under the coins
  const fan = new Sprite(rays("stake", V.rays.tint, V.rays.alpha));
  fan.anchor.set(0.5);
  fan.width = fan.height = V.rays.size;
  fan.blendMode = "add";
  const halo = new Sprite(glow());
  halo.anchor.set(0.5);
  halo.tint = palette[V.glow.tint];
  halo.alpha = V.glow.alpha;
  halo.width = V.glow.w;
  halo.height = V.glow.h;
  halo.blendMode = "add";
  // the heap and its crown star; the income rising from it
  const heap = new Container({ label: "heap" });
  const coins = pic("st_heap", V.heap.w);
  const crown = pic("rb_star", V.crown.w);
  crown.y = -V.crown.y;
  heap.addChild(coins, crown);
  const rise = new Container({ label: "drip" });
  const D = V.drip, n = Math.max(1, Math.round(D.n * settings().particles));
  const drops = Array.from({ length: n }, (_, i) => {
    const s = pic(D.arts[i % D.arts.length] as ArtName, D.size[1]);
    s.alpha = 0;
    rise.addChild(s);
    // each drop starts at its own moment of its own life, so they never rise together
    return { s, born: NaN, life: 1, x: 0, k: 1, sway: 0 };
  });
  const respawn = (d: (typeof drops)[number], t: number): void => {
    d.born = t;
    d.life = lerp(M.drip.life[0], M.drip.life[1], Math.random());
    d.x = (Math.random() * 2 - 1) * D.spread;
    d.k = lerp(D.size[0], D.size[1], Math.random()) / D.size[1];
    d.sway = Math.random() * TAU;
  };
  anims.push((t) => {
    fan.rotation = (t / M.rays.turn) * TAU;
    heap.y = V.heap.y - M.heap.dy * unit(t, M.heap.period);
    const C = M.crown, u = unit(t, C.period);
    crown.scale.set((V.crown.w / crown.texture.width) * lerp(C.from, C.to, u));
    crown.rotation = C.deg * D2R * Math.sin((t / C.period) * TAU);
    for (const d of drops) {
      // the first frame scatters them over their lives, so they never rise together
      if (Number.isNaN(d.born)) {
        respawn(d, t);
        d.born = t - Math.random() * d.life;
      }
      let a = (t - d.born) / d.life;
      if (a >= 1) {
        respawn(d, t);
        a = 0;
      }
      d.s.position.set(d.x + D.drift * Math.sin(d.sway + a * TAU), D.y - D.rise * a);
      d.s.scale.set((D.size[1] / d.s.texture.width) * d.k * (1 - a * M.drip.fadeIn));
      d.s.alpha = a < M.drip.fadeIn ? a / M.drip.fadeIn : a > 1 - M.drip.fadeOut ? (1 - a) / M.drip.fadeOut : 1;
    }
  });
  // the numbers: the counter, the speed under it
  const speed = new StarLine(" ", "hot", { align: 0.5 });
  const odo = new Odometer("big", "num");
  const star = pic("rb_star", V.odo.star);
  anims.push((t) => star.scale.set((V.odo.star / star.texture.width) * lerp(M.crown.from, M.crown.to, unit(t, M.crown.period, M.crown.period / 2))));
  // the two pockets: on the balance, staked
  const S = V.stats;
  const pockets = Array.from({ length: 2 }, () => {
    const c = new Container({ label: "pocket" }), cp = label(" ", "cap", { align: "center" }), n = new Price("0", "numS");
    c.addChild(cp, n);
    return { c, cap: cp, n, bg: null as Sprite | null };
  });
  const [pBal, pStaked] = pockets;
  let pw = 0;
  /** a pocket's caption and number shrink to its inside when they are wider (a narrow screen, a long word) */
  const fit = (p: (typeof pockets)[number]): void => {
    const room = pw - 2 * S.fit;
    p.cap.scale.set(Math.min(1, room / Math.max(1, p.cap.textWidth)));
    p.n.scale.set(Math.min(1, room / Math.max(1, p.n.textWidth)));
  };
  root.addChild(fan, halo, heap, rise, speed, odo, star, ...pockets.map((p) => p.c));
  // «ЗАБРАТЬ n ★»: made again when its words change (a grey capsule «звезда через 4 ч» while less than one dripped)
  let btn: SmallButton | null = null, btnKey = "";
  const from = { x: 0, y: V.btn.y + V.btn.h / 2 };
  /** `whole`: the whole stars to take; PUT: nothing staked and nothing to take, the button puts stars in;
   *  `wait`: the words of the grey capsule (when the next whole star drips) */
  const PUT = -2;
  const makeBtn = (whole: number, wait = ""): void => {
    const key = `${whole}|${wait}`;
    if (key === btnKey && btn) return;
    btnKey = key;
    btn?.destroy({ children: true });
    const on = whole >= 1, choose = whole === PUT;
    const word = choose ? tr("stake.putStars") : on ? tr("stake.claim", { n: num(whole) }) : wait || tr("stake.take");
    // with something staked, «+» beside it puts more stars in; the pair stands on the middle
    plus.visible = !choose;
    const bw = choose ? V.btn.w : Math.min(V.btn.w, W - 2 * V.pad - V.plus.gap - V.plus.w);
    btn = smallButton(word, { kind: on || choose ? "jelly" : "cap", h: V.btn.h, w: bw, fit: bw - 2 * V.plus.word, after: on ? { art: "rb_star", w: V.btn.star } : undefined, sheen: on || choose });
    btn.alpha = on || choose ? 1 : V.btn.offAlpha;
    const x0 = (W - bw - (choose ? 0 : V.plus.gap + V.plus.w)) / 2;
    btn.position.set(isRtl() && !choose ? x0 + V.plus.w + V.plus.gap : x0, V.btn.y);
    plus.position.set(isRtl() ? x0 : x0 + bw + V.plus.gap, V.btn.y);
    from.x = btn.x + bw / 2;
    if (on || choose) pressable(btn, choose ? onAdd : onClaim);
    root.addChild(btn);
  };
  const plus = smallButton(" ", { kind: "jelly", w: V.plus.w, h: V.btn.h, sheen: false });
  // the sign big on its middle (a button's own word is too small for one sign)
  const sign = new Sticker({ text: "+", role: "big" });
  sign.position.set(V.plus.w / 2, V.btn.h / 2 + V.plus.dy);
  plus.addChild(sign);
  pressable(plus, onAdd);
  root.addChild(plus);
  let idle = false;
  anims.push((_, now) => {
    if (btn) tickSmall(btn, now);
    tickSmall(plus, now);
  });
  const place = (): void => {
    fan.position.set(W / 2, V.rays.y);
    halo.position.set(W / 2, V.glow.y);
    heap.x = rise.x = W / 2;
    rise.y = V.heap.y;
    speed.position.set(W / 2, V.speed.y);

    const n = pockets.length, w = Math.floor((W - 2 * V.pad - (n - 1) * S.gap) / n);
    if (w !== pw) {
      pw = w;
      for (const p of pockets) {
        p.bg?.destroy();
        p.bg = plate(w, S.h, { r: S.r, fill: S.fill, alpha: S.alpha, rim: S.rim, rimAlpha: S.rimAlpha, rimW: S.rimW });
        p.c.addChildAt(p.bg, 0);
        p.cap.position.set(w / 2, S.capY);
        p.n.position.set(w / 2, S.numY);
        fit(p);
      }
    }
    pockets.forEach((p, i) => p.c.position.set(V.pad + (isRtl() ? n - 1 - i : i) * (w + S.gap), S.y));
  };
  let last = { whole: "", frac: "" }, lastIncome = 0, lastRate = 0, shownStats = "";
  /** the grey capsule's words: when the next whole star drips at this speed */
  const waitWord = (income: number, perDay: number): string => {
    if (perDay <= 0) return "";
    const h = ((Math.ceil(income) - income || 1) / perDay) * HOURS;
    return tr("stake.nextStar", { t: h >= 1 ? tr("stake.inH", { n: Math.ceil(h) }) : tr("stake.inM", { n: Math.max(1, Math.ceil(h * MINUTES)) }) });
  };
  const placeOdo = (): void => {
    const w = odo.span + V.odo.gap + V.odo.star;
    odo.position.set(W / 2 - w / 2 + odo.span / 2, V.odo.y);
    star.position.set(W / 2 + w / 2 - V.odo.star / 2, V.odo.y);
  };
  return {
    root, anims, from, bal: pBal.n,
    fitBal: () => fit(pBal),
    setW(w) {
      W = w;
      place();
      placeOdo();
      btnKey = "";
      makeBtn(idle ? PUT : Math.floor(lastIncome), waitWord(lastIncome, lastRate));
    },
    texts() {
      speed.text = idle ? tr("stake.dripOff") : speedWord(lastRate);
      pBal.cap.text = tr("stake.balance");
      pStaked.cap.text = tr("stake.staked");
      pockets.forEach(fit);
      btnKey = "";
    },
    show(income, staked, perDay, roll) {
      const p = incomeParts(income, M.digits);
      if (p.whole !== last.whole || p.frac !== last.frac) {
        const was = odo.span;
        odo.show(p.whole, p.frac, roll);
        if (odo.span !== was) placeOdo();
        last = p;
      }
      lastIncome = income;
      // nothing staked and nothing left to take: the vault invites to a plan instead of showing a dead counter
      const nowIdle = staked === 0 && income < 1;
      if (nowIdle !== idle || perDay !== lastRate) {
        idle = nowIdle;
        lastRate = perDay;
        speed.text = idle ? tr("stake.dripOff") : speedWord(perDay);
      }
      makeBtn(idle ? PUT : Math.floor(income), waitWord(income, perDay));
      const a = num(staked);
      if (a !== shownStats) {
        shownStats = a;
        pStaked.n.text = a;
        fit(pStaked);
      }
    },
  };
}

// ---- the profile's card ------------------------------------------------------------------------------------------
export interface StakeCard extends Part { setW(w: number): void; texts(): void; show(staked: number, income: number, perDay: number): void }
export function stakeCard(onTap: () => void): StakeCard {
  const C = L.card, root = new Container({ label: "stakeCard" }), anims: Anim[] = [];
  let W = 0;
  const heap = pic("st_heap", C.heap.w);
  const title = new Sticker({ text: " ", role: "head", anchor: 0 });
  const sub = new StarLine(" ", "text", { align: 0 });
  const odo = new Odometer("numS", "numS");
  const star = pic("rb_star", C.inc.star);
  const arrow = pic("bt_next", C.arrow.size);
  // whole stars to take: a warm light pulses behind the counter
  const R = M.ready, light = new Sprite(glow());
  light.anchor.set(0.5);
  light.width = R.w;
  light.height = R.h;
  light.tint = palette[R.tint];
  light.blendMode = "add";
  light.visible = false;
  root.addChild(light, heap, title, sub, odo, star, arrow);
  pressable(root, onTap);
  anims.push((t) => {
    if (light.visible) light.alpha = R.alpha * lerp(1 / 2, 1, unit(t, R.period));
    heap.y = C.heap.y - M.heap.dy * unit(t, M.heap.period);
    const k = unit(t, M.nudge.period);
    arrow.x = (isRtl() ? C.arrow.right : W - C.arrow.right) + (isRtl() ? -1 : 1) * M.nudge.dx * k;
  });
  let staked = 0;
  const placeOdo = (): void => {
    const x0 = isRtl() ? W - C.inc.x : C.inc.x, dir = isRtl() ? -1 : 1;
    odo.position.set(x0 + (dir * odo.span) / 2, C.inc.y);
    star.position.set(x0 + dir * (odo.span + C.inc.gap + C.inc.star / 2), C.inc.y);
    light.position.set(x0 + (dir * odo.span) / 2, C.inc.y);
  };
  let rate = -1;
  const subText = (): string => (staked ? speedWord(rate) : tr("stake.cardEmpty"));
  return {
    root, anims,
    setW(w) {
      W = w;
      const rtl = isRtl(), sx = (x: number): number => (rtl ? w - x : x);
      heap.position.set(sx(C.heap.x), C.heap.y);
      title.position.set(sx(C.title.x), C.title.y);
      sub.position.set(sx(C.sub.x), C.sub.y);
      arrow.position.set(rtl ? C.arrow.right : w - C.arrow.right, C.arrow.y);
      arrow.scale.x = Math.abs(arrow.scale.x) * (rtl ? -1 : 1);
      placeOdo();
    },
    texts() {
      title.text = tr("stake.title");
      sub.text = subText();
    },
    show(s, income, perDay) {
      if (s !== staked || speedWord(perDay) !== speedWord(rate)) {
        staked = s;
        rate = perDay;
        sub.text = subText();
      }
      light.visible = income >= 1;
      const p = incomeParts(income, M.digits), was = odo.span;
      odo.show(p.whole, p.frac);
      if (odo.span !== was) placeOdo();
    },
  };
}
