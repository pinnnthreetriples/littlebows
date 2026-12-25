// «ЗВЁЗДЫ» in the profile (owner 2026-12-25: one account, so one number and one button). The ways on under them come only
// when they say something else: the chest while the top-up is open (bought stars are not taken out), the heap with the staking.
// The hero: the big star in its turning light and the number of stars that can be played; under it, while some of
// them are only to play with (bought: never taken out), a quiet line with their number; then the card's only button: «ВЫВОД
// ЗВЁЗД» (how far they are from being taken out), or «ПОПОЛНИТЬ» while the top-up is open. A way on is a gold chip of the wallet's look with its number, its word under it and, on its top
// edge, a tag of what waits there. The chest of the wins: the stars that can be taken out; the days left while the
// withdrawal window counts, the clock on its last day, then «ОТЫГРЫШ» while there are stars still to play, a green «ВЫВЕСТИ» once they can go. The heap: the stars staked;
// its income dripping, «+0,412», green once there is a whole star to take. A tap on a chip opens its window, where the
// rest is said. Numbers count up or down to a new value.
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import { profileLook } from "../../design/parts/profile";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, legible, palette } from "../../design/tokens";
import { BoxedLight } from "../../fx/boxedLight";
import { glow, rays } from "../../fx/textures";
import { DAY, getWithdraw, topupClosed, type Wallet } from "../../services/game";
import { num, numParts, t as tr, time } from "../../services/i18n";
import type { Totals } from "../../services/staking";
import { ValueChip } from "../../ui/pixi/chip";
import { capsule, jelly } from "../../ui/pixi/frames";
import { uiLook } from "../../design/parts/ui";
import { pic, pressable } from "../../ui/pixi/kit";
import { StarLine } from "../../ui/pixi/starLine";
import { measure, Sticker } from "../../ui/pixi/sticker";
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

/** the tag on a chip's top edge: what waits there (`go`: green, something to take now; else the gold tag of the home's
 *  «СКОРО») */
type Note = { text: string; go: boolean } | null;
/** A way on: the gold chip of the wallet's look (its picture and the number), the tag on its top edge by its end and its
 *  word under it. Origin: the chip's middle. `icon(w)`: the picture, `w` wide. */
interface Way { root: Container; set(n: number): void; look(w: number, note: Note): void; say(text: string): void; tick(t: number): void }
function way(icon: (w: number) => Container, tap: () => void): Way {
  const C = S.chips, T = S.tag, root = new Container({ label: "way" }), cap = new StarLine(" ", "cap", { align: 0.5 }), tag = new Container({ label: "tag" });
  const word = new Sticker({ text: " ", role: "btnS" });
  cap.y = C.capY - C.y - C.h / 2;
  tag.visible = false;
  tag.addChild(word);
  root.addChild(cap, tag);
  pressable(root, tap, { scale: C.press });
  let chip: ValueChip | null = null, width = 0, value = "0", bg: Container | null = null, bgKey = "", go = false;
  return {
    root,
    set(n) {
      value = num(n);
      if (chip) chip.text = value;
    },
    look(w, note) {
      if (w !== width) {
        width = w;
        bgKey = "";
        chip?.destroy({ children: true });
        // a narrow chip: a smaller picture, so the number keeps its room
        const iw = w < C.narrow ? C.iconS : C.icon;
        chip = new ValueChip({ h: C.h, minW: w, maxW: w, role: "num", lead: icon(iw), leadW: iw });
        chip.text = value;
        chip.position.set(-w / 2, -C.h / 2);
        root.addChildAt(chip, 0);
        root.hitArea = new Rectangle(-w / 2, -C.h / 2 - T.up - uiLook.tag.h / 2, w, cap.y + C.h + T.up + uiLook.tag.h / 2);
      }
      tag.visible = !!note;
      go = !!note?.go;
      if (!note) return;
      word.text = note.text;
      // the plate is as wide as the text with its widest digits: a ticking number does not move its ends
      // (and never wider than the chip between its ends' insets: a longer word is set smaller)
      const most = width - 2 * T.end;
      word.setFit(most - 2 * uiLook.tag.pad);
      const tw = Math.min(most, Math.max(T.minW, Math.ceil(measure(note.text.replace(/\d/g, "0"), "btnS")) + 2 * uiLook.tag.pad)), key = `${go}${tw}`;
      if (key !== bgKey) {
        bgKey = key;
        bg?.destroy({ children: true });
        bg = go ? jelly(tw, uiLook.tag.h, "green") : capsule(tw, uiLook.tag.h);
        bg.position.set(-tw / 2, -uiLook.tag.h / 2);
        tag.addChildAt(bg, 0);
        tag.position.set(width / 2 - T.end - tw / 2, -C.h / 2 - T.up);
      }
      if (!go) tag.scale.copyFrom(sheetsLook.rest);
    },
    say(text) {
      cap.text = text;
    },
    tick(t) {
      if (!go) return;
      // the breath never takes the word under the smallest text (a word set smaller to fit a narrow chip stands at it)
      const from = Math.max(T.from, legible.px / word.style.size);
      tag.scale.set(from + (T.to - from) * unit(t, M.twinkle.period));
    },
  };
}

export interface StarsBlock extends Part {
  /** the card's height now (taller while the line of the stars to play with stands) */
  readonly h: number;
  setW(w: number): void;
  texts(): void;
  /** the wallet and the staking (null: staking is off); `roll`: the numbers count to the new values */
  show(w: Wallet, s: Totals | null, roll: boolean): void;
}
export interface StarsActions { main(): void; withdraw(): void; staking(): void }

export function starsBlock(on: StarsActions, staking: boolean): StarsBlock {
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  const H = S.hero, C = S.chips;
  let W = 0, last: { w: Wallet; s: Totals | null } | null = null, down = 0;
  // ---- the hero: the star in its light, the number
  const fan = new BoxedLight(rays("profileStars", H.rays.tint, H.rays.alpha), H.rays.size, H.rays.size);
  fan.blendMode = "add";
  const halo = new BoxedLight(glow(), H.glow.w, H.glow.h);
  halo.tint = palette[H.glow.tint];
  halo.alpha = H.glow.alpha;
  halo.blendMode = "add";
  const star = pic("rb_star", H.star), star0 = star.scale.x;
  // the light is wider than the room over the star: it is cut to the card's glass, never over the card above (by its own
  // box, not a mask: fx/boxedLight.ts)
  const light = new Container({ label: "light" });
  light.addChild(fan, halo);
  let cutKey = "";
  const hero = new Container({ label: "hero" });
  hero.y = H.y;
  hero.addChild(light, star);
  for (const [x, y, w, delay] of H.glints) {
    const g = glint(w, x, y, delay);
    hero.addChild(g.s);
    anims.push(g.anim);
  }
  const total = new Sticker({ text: "0", role: "win" });
  total.y = S.num.y;
  // the stars that are only to play with
  const play = new StarLine(" ", "line", { align: 0.5 });
  play.y = S.play.y;
  play.visible = false;
  root.addChild(hero, total, play);
  // ---- the button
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
  anims.push((t) => {
    fan.turn = (t / H.rays.turn) * TAU;
    star.scale.set(star0 * (M.beat.from + (M.beat.to - M.beat.from) * unit(t, M.beat.period)));
    if (btn) tickSmall(btn, t);
    out.tick(t);
    stake?.tick(t);
  });

  /** the card without its chips ends under the button */
  const height = (): number => (stake || !topupClosed() ? S.h : S.bare) + down;
  const place = (): void => {
    if (!W || !last) return;
    const { w, s } = last, iw = W - 2 * S.pad, cw = Math.floor((iw - C.gap) / 2), cy = C.y + C.h / 2 + down, h = height();
    hero.x = total.x = play.x = W / 2;
    const ck = `${W}|${down}|${h}`;
    if (ck !== cutKey) {
      cutKey = ck;
      // the card's glass in the hero's coordinates (its round corners are far from the light, which is faint there)
      const x0 = S.clip.inset - W / 2, y0 = S.clip.inset - H.y, x1 = W / 2 - S.clip.inset, y1 = h - S.clip.inset - H.y;
      fan.fit(x0, y0, x1, y1);
      halo.fit(x0, y0, x1, y1);
    }
    total.setFit(W - 2 * S.num.side);
    const bw = Math.min(S.btn.w, iw), word = tr(topupClosed() ? "wd.title" : "profile.topup"), bk = `${bw}|${word}`;
    if (bk !== btnKey) {
      btnKey = bk;
      btn?.destroy({ children: true });
      btn = smallButton(word, { kind: "jelly", role: "btnS", h: S.btn.h, w: bw, sheen: true });
      pressable(btn, on.main);
      root.addChild(btn);
    }
    btn!.position.set((W - bw) / 2, S.btn.y + down);
    out.root.visible = !topupClosed();
    if (out.root.visible) {
      // the withdrawal window: counting (the days left; on the last day the clock), open with enough stars to take: «ВЫВЕСТИ»
      // (what else is asked is said by the window itself)
      const wd = getWithdraw(), enough = wd.state === "ready" && w.out >= wd.min;
      out.look(cw, wd.state === "run" ? { text: wd.left < DAY ? time(wd.left) : tr("wd.days", { n: Math.ceil(wd.left / DAY) }), go: false }
        : enough && !wd.needDeposit && wd.wagerLeft <= 0 ? { text: tr("wd.go.short"), go: true } : null);
      out.root.position.set(stake ? S.pad + cw / 2 : W / 2, cy);
    }
    if (!stake) return;
    // the income drips on the chip: calm under a whole star, green once there is one to take
    const p = s && (s.staked > 0 || s.income > 0) ? numParts(s.income, C.digits) : null;
    stake.look(cw, p ? { text: `+${p.whole}${p.frac}`, go: s!.income >= 1 } : null);
    stake.root.position.set(out.root.visible ? W - S.pad - cw / 2 : W / 2, cy);
  };
  const cTotal = counter((v) => (total.text = num(v))), cOut = counter(out.set), cStake = counter((v) => stake?.set(v));

  /** the line of the stars to play with: there while there are some */
  const sayPlay = (): void => {
    const n = last?.w.play ?? 0;
    play.visible = n > 0;
    down = n > 0 ? S.play.h : 0;
    if (n > 0) play.text = tr("stars.playOnly", { n: num(n) });
  };

  return {
    root, anims,
    get h() {
      return height();
    },
    setW(w) {
      W = w;
      place();
    },
    texts() {
      sayPlay();
      out.say(tr("stars.out"));
      stake?.say(tr("stars.staking"));
      place();
    },
    show(w, s, roll) {
      last = { w, s };
      sayPlay();
      cTotal.to(w.stars, roll);
      cOut.to(w.out, roll);
      if (s) cStake.to(s.staked, roll);
      place();
    },
  };
}
