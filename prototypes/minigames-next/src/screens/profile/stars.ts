// «ЗВЁЗДЫ» in the profile (owner 2026-12-19, the casino's rule): one card that shows at once how many stars can be played,
// how many of them can be taken out and how many work in the staking. Nothing is boxed inside the card: the groups stand
// apart by air alone. Three layouts to choose from (design/parts/profile.ts `stars`; `&sv=a|b|c` in the demo). Numbers
// count up or down to a new value.
import gsap from "gsap";
import { Container, Rectangle, type Sprite } from "pixi.js";
import { profileLook } from "../../design/parts/profile";
import { ease } from "../../design/tokens";
import { DAY, getWithdraw, type Wallet } from "../../services/game";
import { num, numParts, t as tr, time } from "../../services/i18n";
import type { Totals } from "../../services/staking";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { Odometer } from "../../ui/pixi/odometer";
import { StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { smallButton, tickSmall, type SmallButton } from "../sheets/parts";
import type { Anim, Part } from "./cards";

const S = profileLook.layout.stars, M = profileLook.motion;
const TAU = Math.PI * 2;
const unit = (t: number, period: number): number => 0.5 + 0.5 * Math.sin((t / period) * TAU);
/** whole days left (a part of a day counts as a day) */
const daysOf = (left: number): number => Math.ceil(left / DAY);

export type StarsVariant = "a" | "b" | "c";

/** A number that counts to a new value (up or down) instead of jumping. */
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

/** The drawn star and a gold number after it. Origin: its start, the middle of its letters; `w` its width now. */
interface Amount { c: Container; star: Sprite; w: number; set(text: string): void }
function amount(role: "big" | "num" | "numS", star: number, zoom = 1): Amount {
  const c = new Container({ label: "amount" });
  const st = pic("rb_star", star), n = new Sticker({ text: "0", role, zoom, anchor: 0 });
  st.x = star / 2;
  n.x = star + S.gap;
  c.addChild(st, n);
  const a: Amount = {
    c, star: st, w: 0,
    set(text) {
      n.text = text;
      a.w = star + S.gap + n.textWidth;
    },
  };
  a.set("0");
  return a;
}

/** what «к выводу» says and offers now: its line, whether it has a button (`go`: the stars can be taken out now) */
interface OutLook { line: string; btn: boolean; go: boolean; off: boolean }
function outLook(out: number): OutLook {
  const w = getWithdraw();
  if (out <= 0) return { line: tr("stars.outEmpty"), btn: false, go: false, off: true };
  if (w.state === "run") return { line: w.left < DAY ? tr("stars.wdClock", { t: time(w.left) }) : tr("stars.wdIn", { n: daysOf(w.left) }), btn: true, go: false, off: false };
  if (w.state !== "ready") return { line: tr("stars.wdNone"), btn: true, go: false, off: false };
  return out >= w.min ? { line: tr("stars.wdOpen"), btn: true, go: true, off: false } : { line: tr("stars.wdShort", { n: num(w.min - out) }), btn: true, go: false, off: false };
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

/** an unseen zone that is pressed as a whole (a row that leads on) */
function zone(fn: () => void): Container {
  const c = new Container({ label: "zone" });
  pressable(c, fn, { scale: 1 });
  return c;
}

export interface StarsBlock extends Part {
  /** the block's height now (the staking's rows come only while staking is on) */
  readonly h: number;
  setW(w: number): void;
  texts(): void;
  /** the wallet and the staking (null: staking is off); `roll`: the numbers count to the new values */
  show(w: Wallet, s: Totals | null, roll: boolean): void;
}
export interface StarsActions { topup(): void; withdraw(): void; staking(): void; claim(): void }

export function starsBlock(on: StarsActions, v: StarsVariant): StarsBlock {
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  const two = v === "b", rows = v === "c";
  let W = 0, extra = 0, last: { w: Wallet; s: Totals | null } | null = null;
  // ---- the stars to play (b: the playing account alone) and the ones that can be taken out
  const capMain = label(" ", "text", { align: v === "a" ? "left" : "center" }), capOut = label(" ", "text", { align: two ? "center" : "left" });
  const main = amount("big", S.star.main, two ? 1 : S.zoom), outN = amount(two ? "big" : "num", two ? S.star.main : S.star.out);
  const sub = new StarLine(" ", "line", { align: 0.5 });
  const sa = new StarLine(" ", "line", { align: two ? 0.5 : 0 }), sb = new StarLine(" ", "line", { align: 0.5 });
  sub.visible = two;
  sb.visible = false;
  const outZone = zone(on.withdraw), outArrow = pic("bt_next", S.arrow.size);
  outZone.visible = outArrow.visible = rows;
  root.addChild(outZone, capMain, main.c, sub, capOut, outN.c, sa, sb, outArrow);
  // ---- the staking: staked ›, the dripping income and «ЗАБРАТЬ»
  const stakeZone = zone(on.staking);
  const capStake = label(" ", "text"), stakeN = amount("numS", S.star.row), arrow = pic("bt_next", S.arrow.size);
  const capInc = label(" ", "text"), incStar = pic("rb_star", S.star.row), odo = new Odometer("numS", "numS");
  const stakeParts = [stakeZone, capStake, stakeN.c, arrow, capInc, incStar, odo];
  root.addChild(...stakeParts);
  let topup: SmallButton | null = null, outBtn: SmallButton | null = null, claim: SmallButton | null = null;
  let topupKey = "", outKey = "", claimKey = "";
  const star0 = main.star.scale.x;
  anims.push((t, now) => {
    for (const b of [topup, outBtn, claim]) if (b) tickSmall(b, now);
    main.star.scale.set(star0 * (M.twinkle.from + (M.twinkle.to - M.twinkle.from) * unit(t, M.twinkle.period)));
  });

  /** a button made again only when its look changes */
  const make = (b: SmallButton, fn: () => void): SmallButton => {
    pressable(b, fn);
    root.addChild(b);
    return b;
  };
  const place = (): void => {
    if (!W || !last) return;
    const { w, s } = last, x0 = S.pad, x1 = W - S.pad, iw = x1 - x0, cx = W / 2;
    const o = outLook(w.out), A = S.a, B = S.b, C = S.c;
    // ---- «ПОПОЛНИТЬ»
    const tw = two ? Math.floor((iw - B.gap) / 2) : rows ? Math.min(C.btnW, iw) : 0, th = two ? B.btnH : rows ? C.btnH : S.btn.topup;
    // a: beside the number while both fit (with less room around its word on a narrow card), else under it, as wide as the card
    const room = iw - main.w - S.gap, under = v === "a" && room < S.btn.narrow, tight = v === "a" && !under && room < S.btn.wide;
    const tk = `${tw}|${th}|${under ? iw : tight}|${tr("profile.topup")}`;
    if (tk !== topupKey) {
      topupKey = tk;
      topup?.destroy({ children: true });
      topup = make(smallButton(tr("profile.topup"), { kind: "jelly", h: th, tight, ...(under ? { w: iw } : tw ? { w: tw, fit: tw - 2 * S.btn.side } : tight ? {} : { minW: S.btn.minW }) }), on.topup);
    }
    extra = under ? th + S.gap : 0;
    // ---- «ВЫВЕСТИ» (a, b): violet while the window is not open, green when the stars can be taken out
    const ok = rows || !o.btn ? "" : `${tw}|${o.go}|${tr("profile.withdraw")}`;
    if (ok !== outKey) {
      outKey = ok;
      outBtn?.destroy({ children: true });
      outBtn = ok ? make(smallButton(tr("profile.withdraw"), { kind: o.go ? "jelly" : "cap", h: two ? B.btnH : S.btn.out, sheen: o.go, ...(tw ? { w: tw, fit: tw - 2 * S.btn.side } : { minW: S.btn.minW }) }), on.withdraw) : null;
    }
    for (const c of [capOut, outN.c]) c.alpha = o.off ? S.off : 1;
    const Y0 = v === "a" ? A : two ? B : C, Y = { stake: Y0.stake + extra, income: Y0.income + extra };
    if (v === "a") {
      capMain.position.set(x0, A.cap1);
      main.c.position.set(x0, A.main);
      if (under) topup!.position.set(x0, A.main + S.star.main / 2 + S.gap);
      else topup!.position.set(x1 - topup!.w, A.main - topup!.h / 2);
      capOut.position.set(x0, A.cap2 + extra);
      outN.c.position.set(x0, A.out + extra);
      outBtn?.position.set(x1 - outBtn.w, A.out + extra - outBtn.h / 2);
      sa.text = o.line;
      sa.position.set(x0, A.status + extra);
    } else if (two) {
      const c1 = x0 + tw / 2, c2 = x1 - tw / 2;
      capMain.position.set(c1, B.cap);
      main.c.position.set(c1 - main.w / 2, B.num);
      sub.position.set(c1, B.status);
      capOut.position.set(c2, B.cap);
      outN.c.position.set(c2 - outN.w / 2, B.num);
      const n = lines(sa, sb, o.line, tw);
      sa.position.set(c2, B.status - (n === 2 ? B.lineH / 2 : 0));
      sb.position.set(c2, B.status + B.lineH / 2);
      topup!.position.set(x0, B.btn);
      outBtn?.position.set(x1 - tw, B.btn);
    } else {
      capMain.position.set(cx, C.cap);
      main.c.position.set(cx - main.w / 2, C.main);
      topup!.position.set(cx - topup!.w / 2, C.btn);
      capOut.position.set(x0, C.out);
      outArrow.position.set(x1 - S.arrow.size / 2, C.out);
      outN.c.position.set(x1 - S.arrow.size - S.gap - outN.w, C.out);
      sa.text = o.line;
      sa.position.set(x0, C.status);
      outZone.hitArea = new Rectangle(x0, C.out - S.hit, iw, C.status - C.out + 2 * S.hit);
    }
    // ---- the staking
    for (const c of stakeParts) c.visible = !!s;
    const whole = s ? Math.floor(s.income) : 0, ck = s && whole >= 1 && !rows ? tr("stake.take") : "";
    if (ck !== claimKey) {
      claimKey = ck;
      claim?.destroy({ children: true });
      claim = ck ? make(smallButton(ck, { kind: "gold", h: S.btn.claim, tight: true }), on.claim) : null;
    }
    if (!s) return;
    const idle = s.staked <= 0 && s.income < 1;
    capStake.text = idle ? tr("stars.staking") : tr("stars.staked");
    capInc.text = idle ? tr("stars.stakeNone") : tr("stars.income");
    stakeN.c.visible = incStar.visible = odo.visible = !idle;
    stakeN.set(num(s.staked));
    const p = numParts(s.income, S.digits);
    odo.show(p.whole, p.frac);
    capStake.position.set(x0, Y.stake);
    capInc.position.set(x0, Y.income);
    arrow.position.set(x1 - S.arrow.size / 2, Y.stake);
    if (rows) {
      // the values stand at the end of their rows
      stakeN.c.position.set(x1 - S.arrow.size - S.gap - stakeN.w, Y.stake);
      odo.position.set(x1 - odo.span / 2, Y.income);
      incStar.position.set(x1 - odo.span - S.word / 2 - S.star.row / 2, Y.income);
    } else {
      stakeN.c.position.set(x0 + capStake.textWidth + S.word, Y.stake);
      incStar.position.set(x0 + capInc.textWidth + S.word + S.star.row / 2, Y.income);
      odo.position.set(incStar.x + S.star.row / 2 + S.word / 2 + odo.span / 2, Y.income);
    }
    claim?.position.set(x1 - claim.w, Y.income - claim.h / 2);
    stakeZone.hitArea = new Rectangle(x0, Y.stake - S.hit, iw, Y.income - Y.stake + 2 * S.hit);
  };
  const set = (a: Amount) => (n: number): void => {
    a.set(num(n));
    place();
  };
  const cMain = counter(set(main)), cOut = counter(set(outN));

  return {
    root, anims,
    get h() {
      const Y = v === "a" ? S.a : two ? S.b : S.c;
      return (last?.s ? Y.h : Y.h0) + extra;
    },
    setW(w) {
      W = w;
      place();
    },
    texts() {
      capMain.text = tr(two ? "stars.play" : "stars.forPlay");
      capOut.text = tr(v === "a" ? "stars.ofOut" : "stars.out");
      sub.text = tr("stars.playSub");
      topupKey = outKey = claimKey = "";
      place();
    },
    show(w, s, roll) {
      last = { w, s };
      cMain.to(two ? w.play : w.stars, roll);
      cOut.to(w.out, roll);
      place();
    },
  };
}
