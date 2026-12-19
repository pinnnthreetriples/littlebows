// The parts of the staking screen: the vault (the heap of star coins in its light, income rising from it, the rolling
// counter and «ЗАБРАТЬ», the two numbers under it), a plan's card, a stake's row, and the profile's card that leads to the
// screen. Each builder returns its container and its per-frame motion; the numbers come in by their setters.
import { Container, Sprite } from "pixi.js";
import { settings } from "../../core/quality";
import type { ArtName } from "../../design/art";
import { stakingLook } from "../../design/parts/staking";
import { palette } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { glow, rays } from "../../fx/textures";
import { daysLeft, doneOf, incomeOf, progressOf, type Plan, type Position } from "../../services/staking";
import { dayMonth, isRtl, num, numParts, t as tr } from "../../services/i18n";
import { plate } from "../../ui/pixi/frames";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { Odometer } from "../../ui/pixi/odometer";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { Bar, smallButton, tickSmall, type SmallButton } from "../sheets/parts";

const L = stakingLook.layout, M = stakingLook.motion;
/** a day in hours, an hour in minutes; the speed is told in tenths of a star below ten a day */
const HOURS = 24, MINUTES = 60, SPEED_WHOLE = 10, SPEED_TENTHS = 10; // not-look: units of time and of the speed's rounding
const TAU = Math.PI * 2;

export type Anim = (t: number, now: number) => void;
export interface Part { root: Container; anims: Anim[] }

const unit = (t: number, period: number, delay = 0): number => 0.5 + 0.5 * Math.sin(((t + delay) / period) * TAU);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** the padlock of a fixed term: shackle, body and keyhole (shares of the body's width), its middle on the origin */
export function padlock(w: number): Container {
  const S = L.lockShape, root = new Container({ label: "lock" }), inner = new Container();
  const shackle = pic("lk_shackle", w * S.shackle, 0.5, 0), body = pic("lk_body", w, 0.5, 0), hole = pic("lk_hole", w * S.hole, 0.5, 0);
  shackle.y = w * S.shackleTop;
  hole.y = w * S.holeTop;
  inner.addChild(shackle, body, hole);
  const b = inner.getLocalBounds();
  inner.y = -(b.minY + b.maxY) / 2;
  root.addChild(inner);
  return root;
}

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
export function vault(onClaim: () => void, onChoose: () => void, onAdd: () => void): Vault {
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
  /** `whole`: the whole stars to take; CHOOSE: nothing staked and nothing to take, the button leads to the plans;
   *  `wait`: the words of the grey capsule (when the next whole star drips) */
  const CHOOSE = -2;
  const makeBtn = (whole: number, wait = ""): void => {
    const key = `${whole}|${wait}`;
    if (key === btnKey && btn) return;
    btnKey = key;
    btn?.destroy({ children: true });
    const on = whole >= 1, choose = whole === CHOOSE;
    const word = choose ? tr("stake.choose") : on ? tr("stake.claim", { n: num(whole) }) : wait || tr("stake.take");
    // with something staked, «+» beside it puts more stars in; the pair stands on the middle
    plus.visible = !choose;
    const bw = choose ? V.btn.w : Math.min(V.btn.w, W - 2 * V.pad - V.plus.gap - V.plus.w);
    btn = smallButton(word, { kind: on ? "jelly" : choose ? "gold" : "cap", h: V.btn.h, w: bw, fit: bw - 2 * V.plus.word, after: on ? { art: "rb_star", w: V.btn.star } : undefined, sheen: on || choose });
    btn.alpha = on || choose ? 1 : V.btn.offAlpha;
    const x0 = (W - bw - (choose ? 0 : V.plus.gap + V.plus.w)) / 2;
    btn.position.set(isRtl() && !choose ? x0 + V.plus.w + V.plus.gap : x0, V.btn.y);
    plus.position.set(isRtl() ? x0 : x0 + bw + V.plus.gap, V.btn.y);
    from.x = btn.x + bw / 2;
    if (on || choose) pressable(btn, choose ? onChoose : onClaim);
    root.addChild(btn);
  };
  const plus = smallButton(" ", { kind: "gold", w: V.plus.w, h: V.btn.h, sheen: false });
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
      makeBtn(idle ? CHOOSE : Math.floor(lastIncome), waitWord(lastIncome, lastRate));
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
      makeBtn(idle ? CHOOSE : Math.floor(income), waitWord(income, perDay));
      const a = num(staked);
      if (a !== shownStats) {
        shownStats = a;
        pStaked.n.text = a;
        fit(pStaked);
      }
    },
  };
}

// ---- a plan's card -----------------------------------------------------------------------------------------------
export interface PlanCard extends Part { setW(w: number): void; texts(): void }
/** A plan in short (owner 2026-12-19): its picture, name and one line of when the stars can be taken; the numbers are in
 *  its sheet. Nothing on it moves: below the vault the eye stays on the dripping income. */
export function planCard(plan: Plan, onTap: () => void): PlanCard {
  const P = L.plan, root = new Container({ label: `plan-${plan.id}` }), anims: Anim[] = [];
  let W = 0;
  const locked = plan.id === "lock";
  const icon = locked ? padlock(P.lock.w) : pic("st_coin", P.coin.w);
  const title = new Sticker({ text: " ", role: "head" });
  const term = label(" ", "line", { align: "center" });
  root.addChild(icon, title, term);
  let btn: SmallButton | null = null;
  let tag: SmallButton | null = null;
  pressable(root, onTap);
  /** the button and the tag, made again only for a new width or language (made again on every layout they blinked) */
  const build = (): void => {
    term.scale.set(Math.min(1, (W - 2 * P.btn.pad) / Math.max(1, term.textWidth)));
    btn?.destroy({ children: true });
    tag?.destroy({ children: true });
    btn = smallButton(tr("stake.put"), { kind: plan.best ? "jelly" : "cap", h: P.btn.h, w: W - 2 * P.btn.pad, fit: W - 2 * (P.btn.pad + P.btn.word), sheen: false });
    btn.position.set(P.btn.pad, P.btn.y);
    root.addChild(btn);
    tag = null;
    if (plan.best) {
      tag = smallButton(tr("stake.best"), { kind: "pink", h: P.tag.h, tight: true, sheen: false });
      tag.pivot.set(tag.w / 2, tag.h / 2);
      tag.rotation = (isRtl() ? -P.tag.deg : P.tag.deg) * D2R;
      tag.position.set(isRtl() ? tag.w / 2 - P.tag.x : W + P.tag.x - tag.w / 2, P.tag.y);
      root.addChild(tag);
    }
  };
  return {
    root, anims,
    setW(w) {
      if (w === W && btn) return;
      W = w;
      icon.position.set(w / 2, P.icon.y);
      title.position.set(w / 2, P.title.y);
      title.setFit(w - 2 * P.btn.pad);
      term.position.set(w / 2, P.term.y);
      build();
    },
    texts() {
      title.text = tr(locked ? "stake.lock" : "stake.flex");
      term.text = tr(locked ? "stake.lockOnly" : "stake.outAnyTime");
      if (W) build();
    },
  };
}

// ---- a stake's row -----------------------------------------------------------------------------------------------
export interface StakeRow extends Part {
  readonly pos: Position;
  /** the dripping income and the days left, read again (the words change only when their digits do) */
  update(now: number): void;
}
/** One stake on a plain grid (owner 2026-12-19: «нормально, по правилам UI/UX»). Two columns over two lines on top: the
 *  picture, the amount (the row's main number) and under it the term; on the end the dripping income and under it
 *  «доход». Under them, across the whole row, what the stake is doing: the term's bar with the days left and the day the
 *  stars come back; the flexible one's «ВЫВЕСТИ НА СЧЁТ»; a term that is over its green «ЗАБРАТЬ». */
export function stakeRow(pos: Position, w: number, onAct: (p: Position) => void): StakeRow {
  const R = L.mine.row, root = new Container({ label: "stake" }), anims: Anim[] = [];
  const locked = pos.days > 0, over = doneOf(pos), rtl = isRtl();
  const sx = (x: number): number => (rtl ? w - x : x), inner = w - 2 * R.pad;
  // a term that is over glows gold (the screen puts it first and draws it again the moment its term ends)
  root.addChild(plate(w, R.h, { r: R.r, fill: R.fill, alpha: R.fillA, rim: R.stroke, rimAlpha: over ? R.done.rimA : R.strokeA, rimW: over ? R.done.rimW : R.strokeW }));
  const icon = locked ? padlock(R.icon.lock) : pic("st_coin", R.icon.coin);
  icon.position.set(sx(R.pad + R.icon.box / 2), R.top);
  // the left column: the amount, the term under it
  const tx = R.pad + R.icon.box + R.icon.gap;
  const amount = new StarLine(`${num(pos.amount)} ★`, "row", { align: rtl ? 1 : 0 });
  amount.position.set(sx(tx), R.line1);
  const kind = label(locked ? tr("stake.forDays", { n: pos.days }) : tr("stake.flexRow"), "line", { align: rtl ? "right" : "left" });
  kind.position.set(sx(tx), R.line2);
  // the right column: the income, «доход» under it
  const inc = new StarLine(" ", "good", { align: rtl ? 0 : 1 });
  inc.position.set(sx(w - R.pad), R.line1);
  const incCap = label(tr("stake.income"), "line", { align: rtl ? "left" : "right" });
  incCap.position.set(sx(w - R.pad), R.line2);
  root.addChild(icon, amount, kind, inc, incCap);
  // the lower line across the row
  let bar: Bar | null = null, left: ReturnType<typeof label> | null = null;
  if (over || !locked) {
    const take = over;
    const b = smallButton(take ? tr("stake.takeAll", { n: num(pos.amount) }) : tr("stake.outAll"), { kind: take ? "jelly" : "cap", w: inner, h: R.act.h, after: take ? { art: "rb_star", w: R.act.star } : undefined, sheen: false });
    b.position.set(R.pad, R.low);
    pressable(b, () => onAct(pos));
    root.addChild(b);
    anims.push((_, now) => tickSmall(b, now));
  } else {
    bar = new Bar(inner / R.bar.scale);
    bar.scale.set(R.bar.scale);
    bar.position.set(R.pad, R.low);
    if (rtl) {
      bar.scale.x = -R.bar.scale;
      bar.x = w - R.pad;
    }
    left = label(" ", "line", { align: rtl ? "right" : "left" });
    left.position.set(sx(R.pad), R.low + R.bar.text);
    const back = label(tr("stake.backOn", { date: dayMonth(new Date(pos.end ?? Date.now())) }), "line", { align: rtl ? "left" : "right" });
    back.position.set(sx(w - R.pad), R.low + R.bar.text);
    root.addChild(bar, left, back);
  }
  let grown = -1, days = -1;
  return {
    root, anims, pos,
    update(now) {
      const p = incomeParts(incomeOf(pos, now), M.rowDigits);
      inc.text = `${p.whole}${p.frac} ★`;
      if (!bar || !left) return;
      const g = progressOf(pos, now);
      if (grown < 0) bar.jump(g);
      else if (Math.abs(g - grown) > M.barStep) bar.grow(g);
      if (grown < 0 || Math.abs(g - grown) > M.barStep) grown = g;
      const n = daysLeft(pos, now);
      if (n !== days) left.text = tr("stake.leftN", { n: (days = n) });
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
