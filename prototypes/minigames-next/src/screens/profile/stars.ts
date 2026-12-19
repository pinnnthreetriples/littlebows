// «ЗВЁЗДЫ» in the profile (owner 2026-12-19, the casino's rule): one card with one hero, one button and two ways on.
// The hero: the big star in its turning light and the number of stars that can be played; under it «ПОПОЛНИТЬ», the
// card's only button. Then two gold chips of the wallet's look, each with its word under it and a sign on its corner:
// the chest of the wins (the stars that can be taken out; the stopwatch with the days left while the withdrawal window
// counts, the clock on its last day, the check once they can go) and the heap (the stars staked; its income dripping,
// «+0,412», green once there is a whole star to take). A tap on a chip opens its window, where the rest is said.
// Numbers count up or down to a new value.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import { profileLook } from "../../design/parts/profile";
import { ease, palette } from "../../design/tokens";
import { glow, rays } from "../../fx/textures";
import { DAY, getWithdraw, type Wallet } from "../../services/game";
import { num, numParts, t as tr, time } from "../../services/i18n";
import type { Totals } from "../../services/staking";
import { ValueChip } from "../../ui/pixi/chip";
import { plate } from "../../ui/pixi/frames";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { smallButton, tickSmall, type SmallButton } from "../sheets/parts";
import { glint, type Anim, type Part } from "./cards";

const S = profileLook.layout.stars, M = profileLook.motion;
const TAU = Math.PI * 2;
const unit = (t: number, period: number): number => 0.5 + 0.5 * Math.sin((t / period) * TAU);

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

/** the sign on a chip's top end corner: nothing; the stopwatch with the days (or, on the last day, the clock) until the
 *  stars can be taken out; the check (they can go now); the staking's income, pale while under a whole star and green
 *  once there is one to take */
type Sign = { kind: "none" | "ok" } | { kind: "wait" | "drip" | "take"; text: string; room?: string };
/** A way on: the gold chip (its picture and the number), the sign on its corner and its word under it. Origin: the chip's
 *  middle. `icon(w)`: the picture, `w` wide. */
interface Way { root: Container; set(n: number): void; look(w: number, sign: Sign): void; say(text: string): void; tick(t: number): void }
function way(icon: (w: number) => Container, tap: () => void): Way {
  const C = S.chips, P = S.pill, root = new Container({ label: "way" }), cap = new StarLine(" ", "cap", { align: 0.5 }), mark = new Container({ label: "sign" });
  cap.y = C.capY - C.y - C.h / 2;
  root.addChild(cap, mark);
  pressable(root, tap, { scale: C.press });
  let chip: ValueChip | null = null, width = 0, shown = "", value = "0", watch: Stopwatch | null = null, breathes = false;
  const pillW = (text: string, lead: number): number => {
    const l = label(text, "cap"), w = Math.ceil(l.textWidth) + 2 * P.pad + lead;
    l.destroy();
    return w;
  };
  return {
    root,
    set(n) {
      value = num(n);
      if (chip) chip.text = value;
    },
    look(w, sign) {
      if (w !== width) {
        width = w;
        shown = "";
        chip?.destroy({ children: true });
        // a narrow chip: a smaller picture, so the number keeps its room
        const iw = w < C.narrow ? C.iconS : C.icon;
        chip = new ValueChip({ h: C.h, minW: w, maxW: w, role: "num", lead: icon(iw), leadW: iw });
        chip.text = value;
        chip.position.set(-w / 2, -C.h / 2);
        root.addChildAt(chip, 0);
        root.hitArea = new Rectangle(-w / 2, -C.h / 2, w, cap.y + C.h);
      }
      const key = sign.kind + ("text" in sign ? sign.text : "");
      if (key === shown) return;
      shown = key;
      mark.removeChildren().forEach((c) => c.destroy({ children: true }));
      watch = null;
      breathes = sign.kind === "ok" || sign.kind === "take";
      mark.scale.set(1);
      let tw: number = S.sign.size;
      if (sign.kind === "ok") mark.addChild(pic("ui_check", S.sign.size));
      else if ("text" in sign) {
        // a pill: the stopwatch stands over its start end; its width is the widest text's (`room`), so a ticking clock does not shift
        const lead = sign.kind === "wait" ? P.watch : 0, look = sign.kind === "take" ? P.take : P.calm;
        tw = pillW(sign.room ?? sign.text, lead);
        const bg = plate(tw, P.h, { fill: look.fill, alpha: look.alpha, rim: look.rim, rimW: P.rimW }), l = label(sign.text, "cap", { align: "center" });
        bg.position.set(-tw / 2, -P.h / 2);
        l.x = lead / 2;
        mark.addChild(bg, l);
        if (sign.kind === "wait") {
          watch = new Stopwatch(S.watch);
          watch.x = -tw / 2 + P.watchX;
          mark.addChild(watch);
        }
      }
      mark.position.set(width / 2 - Math.max(S.sign.in, tw / 2 - S.sign.out), -C.h / 2 + S.sign.down);
    },
    say(text) {
      cap.text = text;
    },
    tick(t) {
      watch?.tick(t);
      if (breathes) mark.scale.set(S.sign.from + (S.sign.to - S.sign.from) * unit(t, M.twinkle.period));
    },
  };
}

export interface StarsBlock extends Part {
  setW(w: number): void;
  texts(): void;
  /** the wallet and the staking (null: staking is off); `roll`: the numbers count to the new values */
  show(w: Wallet, s: Totals | null, roll: boolean): void;
}
export interface StarsActions { topup(): void; withdraw(): void; staking(): void }

export function starsBlock(on: StarsActions, staking: boolean): StarsBlock {
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  const H = S.hero, C = S.chips, P = S.pill;
  let W = 0, last: { w: Wallet; s: Totals | null } | null = null;
  // ---- the hero: the star in its light, the number
  const fan = new Sprite(rays("profileStars", H.rays.tint, H.rays.alpha));
  fan.anchor.set(0.5);
  fan.width = fan.height = H.rays.size;
  fan.blendMode = "add";
  const halo = new Sprite(glow());
  halo.anchor.set(0.5);
  halo.tint = palette[H.glow.tint];
  halo.alpha = H.glow.alpha;
  halo.width = H.glow.w;
  halo.height = H.glow.h;
  halo.blendMode = "add";
  const star = pic("rb_star", H.star), star0 = star.scale.x;
  const hero = new Container({ label: "hero" });
  hero.y = H.y;
  hero.addChild(fan, halo, star);
  for (const [x, y, w, delay] of H.glints) {
    const g = glint(w, x, y, delay);
    hero.addChild(g.s);
    anims.push(g.anim);
  }
  const total = new Sticker({ text: "0", role: "win" });
  total.y = S.num.y;
  root.addChild(hero, total);
  // ---- «ПОПОЛНИТЬ»
  let btn: SmallButton | null = null, btnKey = "";
  // ---- the ways on
  // the chest of the wins: a star looks out of the open box (the box's front is drawn over it)
  const chest = (w: number): Container => {
    const c = new Container({ label: "chest" }), st = pic("rb_star", w * C.bstar);
    st.y = -w * C.bstarUp;
    c.addChild(pic("ch_box", w), st, pic("ch_front", w));
    return c;
  };
  const out = way(chest, on.withdraw), stake = staking ? way((w) => pic("st_heap", w), on.staking) : null;
  root.addChild(out.root);
  if (stake) root.addChild(stake.root);
  anims.push((t, now) => {
    fan.rotation = (t / H.rays.turn) * TAU;
    star.scale.set(star0 * (M.beat.from + (M.beat.to - M.beat.from) * unit(t, M.beat.period)));
    if (btn) tickSmall(btn, now);
    out.tick(t);
    stake?.tick(t);
  });

  const place = (): void => {
    if (!W || !last) return;
    const { w, s } = last, iw = W - 2 * S.pad, cw = Math.floor((iw - C.gap) / 2), cy = C.y + C.h / 2;
    hero.x = total.x = W / 2;
    total.setFit(W - 2 * S.num.side);
    const bw = Math.min(S.btn.w, iw), bk = `${bw}|${tr("profile.topup")}`;
    if (bk !== btnKey) {
      btnKey = bk;
      btn?.destroy({ children: true });
      btn = smallButton(tr("profile.topup"), { kind: "jelly", role: "btnS", h: S.btn.h, w: bw, sheen: true });
      pressable(btn, on.topup);
      root.addChild(btn);
    }
    btn!.position.set((W - bw) / 2, S.btn.y);
    // the withdrawal window: counting (the days left; on the last day the clock), open with enough stars to take (the check)
    const wd = getWithdraw();
    out.look(cw, wd.state === "run" ? (wd.left < DAY ? { kind: "wait", text: time(wd.left), room: time(0) } : { kind: "wait", text: tr("wd.days", { n: Math.ceil(wd.left / DAY) }) })
      : wd.state === "ready" && w.out >= wd.min ? { kind: "ok" } : { kind: "none" });
    out.root.position.set(stake ? S.pad + cw / 2 : W / 2, cy);
    if (!stake) return;
    // the income drips on the chip: pale under a whole star, green once there is one to take
    const p = s && (s.staked > 0 || s.income > 0) ? numParts(s.income, P.digits) : null;
    stake.look(cw, p ? { kind: s!.income >= 1 ? "take" : "drip", text: `+${p.whole}${p.frac}` } : { kind: "none" });
    stake.root.position.set(W - S.pad - cw / 2, cy);
  };
  const cTotal = counter((v) => (total.text = num(v))), cOut = counter(out.set), cStake = counter((v) => stake?.set(v));

  return {
    root, anims,
    setW(w) {
      W = w;
      place();
    },
    texts() {
      out.say(tr("stars.out"));
      stake?.say(tr("stars.staking"));
      place();
    },
    show(w, s, roll) {
      last = { w, s };
      cTotal.to(w.stars, roll);
      cOut.to(w.out, roll);
      if (s) cStake.to(s.staked, roll);
      place();
    },
  };
}
