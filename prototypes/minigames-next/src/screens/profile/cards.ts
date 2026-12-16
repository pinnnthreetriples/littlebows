// The parts of the profile page (old profile.html): the player card, the stars card, the three tiles, a history row
// and the empty state. Each builder returns its container and the per-frame motion of its parts.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { palette } from "../../design/tokens";
import { profileLook } from "../../design/parts/profile";
import { uiLook } from "../../design/parts/ui";
import { D2R } from "../../fx/curves";
import { label, legibleSize, pic, pressable, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { smallButton, type SmallButton } from "../sheets/parts";

const L = profileLook.layout, M = profileLook.motion;
const TAU = Math.PI * 2;

export type Anim = (t: number, now: number) => void;
export interface Part { root: Container; anims: Anim[] }

const wave = (t: number, period: number, delay = 0): number => Math.sin(((t + delay) / period) * TAU);
const unit = (t: number, period: number, delay = 0): number => 0.5 + 0.5 * wave(t, period, delay);

/** a picture that beats: turns and swells (old `beat`) */
function beat(s: Sprite, delay = 0): Anim {
  const k = s.scale.x;
  return (t) => {
    const B = M.beat;
    s.rotation = B.deg * D2R * wave(t, B.period, delay);
    s.scale.set(k * (B.from + (B.to - B.from) * unit(t, B.period, delay)));
  };
}
/** a light glint that pulses (old `sparkle`) */
function glint(w: number, x: number, y: number, delay: number): { s: Sprite; anim: Anim } {
  const s = pic("fx_glint", w);
  s.blendMode = "add";
  s.position.set(x, y);
  const k = s.scale.x;
  return {
    s,
    anim: (t) => {
      const S = M.sparkle, u = unit(t, S.period, delay);
      s.alpha = u;
      s.scale.set(k * (S.from + (S.to - S.from) * u));
      s.rotation = u * Math.PI;
    },
  };
}
function sparkle(s: Sprite, delay = 0): Anim {
  const k = s.scale.x;
  return (t) => {
    const S = M.twinkle;
    s.scale.set(k * (S.from + (S.to - S.from) * unit(t, S.period, delay)));
  };
}
const bob = (c: Container, base: number, period: number, dy: number, delay = 0): Anim => (t) => {
  c.y = base - dy * unit(t, period, delay);
};

const pins = new WeakMap<Sticker, number>();
/** a left-anchored sticker whose letters (not its padding) start at x */
export function pin(s: Sticker, x: number): void {
  pins.set(s, x);
  const w = s.parts[0]?.width ?? 0;
  s.x = x - (w - s.textWidth) / 2;
}
/** sets the text of a pinned sticker and keeps its letters where they were */
export function put(s: Sticker, text: string): void {
  s.text = text;
  const x = pins.get(s);
  if (x !== undefined) pin(s, x);
}

/** the caption under names and numbers: small sticker text in capitals */
export function cap(text: string, o: { size: number; sw: number; depth: number; fit: number }, anchor = 0.5): Sticker {
  return new Sticker({ text: text.toUpperCase(), style: "name", tone: { size: o.size, sw: o.sw, depth: o.depth }, fit: o.fit, anchor });
}

// ---- the wallet ------------------------------------------------------------------------------------------------
// One card (owner 2026-12-14): on top the player (the avatar in the frame of the game's round buttons, as on the home;
// the photo or the initial on its glass; the name and the @username), a thin gold line, under it the balance (caption,
// the star and the number) on the start side and the quiet «ПОПОЛНИТЬ» capsule on the other.
export interface WalletCard extends Part {
  name: Sticker; num: Sticker; numHolder: Container; caption: Sticker;
  setName(n: string, handle?: string): void; setPhoto(url?: string): void; setTopup(text: string): void;
}
/** `scale`: the page's scale on the screen (under 1 on a window narrower than the 390 design: the small lines grow back to
 *  legible.px) */
export function walletCard(onTopup: () => void, scale = 1): WalletCard {
  const C = L.wallet, A = C.av, N = C.name, pad = C.pad, mid = C.split / 2;
  const root = new Container({ label: "wallet" }), anims: Anim[] = [];
  // the player
  const av = new Container({ label: "avatar" });
  av.position.set(pad + A.size / 2, mid);
  const frame = pic("cx_base", A.size);
  const letter = new Sticker({ text: "?", style: "gold", tone: { size: A.letter, sw: A.sw, depth: A.depth } });
  const photo = new Container({ label: "photo" });
  av.addChild(frame, letter, photo);
  const nameX = pad + A.size + N.gap;
  const name = new Sticker({ text: " ", style: "name", tone: { size: N.size, sw: N.sw, depth: N.depth }, fit: L.col - nameX - pad, anchor: 0 });
  const handle = label(" ", "small", "violet1", { size: legibleSize(N.handle, scale) });
  pins.set(name, nameX);
  handle.x = nameX;
  // the line between the player and the balance
  const line = new Graphics().moveTo(pad, C.split).lineTo(L.col - pad, C.split).stroke({ color: palette[C.line.color], width: C.line.w, alpha: C.line.alpha });
  // the balance
  const caption = cap(" ", { ...C.cap, size: legibleSize(C.cap.size, scale), fit: L.col - 2 * pad }, 0);
  caption.y = C.cap.y;
  pins.set(caption, pad);
  const star = pic("rb_star", C.star.size);
  star.position.set(pad + C.star.size / 2, C.row);
  anims.push(sparkle(star));
  const numHolder = new Container({ label: "number" });
  numHolder.position.set(pad + C.star.size + C.star.gap, C.row);
  const num = new Sticker({ text: "0", style: "gold", tone: { size: C.num.size, sw: C.num.sw, depth: C.num.depth }, fit: C.num.fit, anchor: 0 });
  numHolder.addChild(num);
  pins.set(num, 0);
  root.addChild(av, name, handle, line, caption, star, numHolder);
  // «ПОПОЛНИТЬ»: the capsule of «ПОКАЗАТЬ ЕЩЁ», on the other side of the balance (made again for a language)
  let btn: SmallButton | null = null;
  return {
    root, anims, name, num, numHolder, caption,
    setName(n, h) {
      put(name, n);
      letter.text = (n || "?").trim().charAt(0).toUpperCase() || "?";
      handle.text = h ? "@" + h : " ";
      handle.visible = !!h;
      // with a handle the two lines share the middle of the top part; alone the name stands on it
      name.y = h ? mid - N.pair : mid;
      handle.y = mid + N.pair;
    },
    setPhoto(url) {
      photo.removeChildren().forEach((c) => c.destroy());
      letter.visible = true;
      if (!url) return;
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const sp = new Sprite(Texture.from(img));
          const d = A.size * A.glass;
          sp.anchor.set(0.5);
          sp.scale.set(d / Math.min(sp.texture.width, sp.texture.height));
          const m = new Graphics().circle(0, 0, d / 2).fill(palette.white);
          photo.addChild(sp, m);
          sp.mask = m;
          letter.visible = false;
        } catch {
          /* a picture the page may not read: the letter stays */
        }
      };
      img.src = url;
    },
    setTopup(text) {
      btn?.destroy({ children: true });
      btn = smallButton(text, { kind: "cap", style: "gold", size: legibleSize(C.btn.size, scale), h: C.btn.h, minW: C.btn.minW });
      btn.position.set(L.col - pad - btn.w, C.row - btn.h / 2);
      // the number never runs under the button: it shrinks to the room left of it
      num.setFit(btn.x - C.star.gap - numHolder.x);
      pressable(btn, onTopup);
      root.addChild(btn);
    },
  };
}

// ---- the three tiles (попытки / ключи / выиграно) ----------------------------------------------------------------
export interface Tile extends Part { num: Sticker; cap: Label; setW(w: number): void; say(text: string, short: string): void }
export function tile(kind: "tries" | "keys" | "won", scale = 1): Tile {
  const T = L.mini;
  const root = new Container({ label: kind }), anims: Anim[] = [];
  const holder = new Container({ label: "icon" });
  const icon = new Container({ label: "bobber" });
  holder.addChild(icon);
  const art = (n: ArtName, w: number, x: number, y: number): Sprite => {
    const s = pic(n, w);
    s.position.set(x, y);
    return s;
  };
  if (kind === "tries") {
    const tk = art("tk_body", T.ticket.w, T.ticket.x, T.ticket.y);
    const st = art("fx_star", T.tstar.w, T.tstar.x, T.tstar.y);
    icon.addChild(tk, st);
    anims.push(sparkle(st, 0), bob(icon, 0, M.bob.period, M.bob.dy));
  } else if (kind === "keys") {
    const k = art("nt_key", T.key.w, T.key.x, T.key.y), g = art("nt_key_gem", T.key.w, T.key.x, T.key.y);
    const gl = glint(T.kglint.w, T.kglint.x, T.kglint.y, T.kglint.delay);
    icon.addChild(k, g, gl.s);
    anims.push(gl.anim, bob(icon, 0, M.float.period, M.float.dy));
  } else {
    const c = art("st_coin", T.coin.w, T.coin.x, T.coin.y), s = art("rb_star", T.cstar.w, T.cstar.x, T.cstar.y);
    const gl = glint(T.cglint.w, T.cglint.x, T.cglint.y, T.cglint.delay);
    icon.addChild(c, s, gl.s);
    anims.push(beat(s, M.beat.period * M.coinStarPhase), gl.anim, bob(icon, 0, M.float.period, M.float.dy));
  }
  const num = new Sticker({ text: "0", style: "gold", tone: { size: T.num.size, sw: T.num.sw, depth: T.num.depth }, fit: T.num.fit });
  // the caption in the text face: the wide display letters of «ВЫИГРАНО ★» stood on the tile's gold frame
  const c = label(" ", "bodyStrong", T.label.color, { upper: true, align: "center", shadow: T.label.shadow, size: legibleSize(T.label.size, scale) });
  root.addChild(holder, num, c);
  let width = Infinity;
  return {
    root, anims, num, cap: c,
    /** the caption, or its short wording where the tile has no room for the full one */
    say(text, short) {
      c.text = text;
      if (c.textWidth > width - 2 * T.label.side) c.text = short;
    },
    setW(w) {
      width = w;
      holder.position.set(w / 2, T.iconY);
      num.position.set(w / 2, T.numY);
      c.position.set(w / 2, T.labelY);
    },
  };
}

// ---- a history row -----------------------------------------------------------------------------------------------
/** the row's picture by the ledger's kind: stars topped up, spent on a spin or on the newbie's chests, won in the room; the wheel's wins */
const KIND_ART: Record<string, ArtName> = {
  topup: "rb_star", spin: "tk_body", win: "st_coin", won_video: "ic_video", won_tries: "ic_ticket", won_key: "nt_key", won_discount: "ic_discount", chests: "ic_vchest",
};
/** `after`: the small picture after the amount (a star for stars; null: the amount says it all, e.g. a percent) */
export function historyRow(kind: string, title: string, date: string, plus: boolean, amount: string, w: number, k: number, scale = 1, after: ArtName | null = "rb_star"): Part {
  const R = L.hist.row;
  const root = new Container({ label: "row" }), anims: Anim[] = [];
  const bg = new Graphics()
    .roundRect(0, 0, w, L.hist.list.rowH, R.r).fill({ color: palette[R.fill], alpha: R.fillA })
    .roundRect(R.strokeW / 2, R.strokeW / 2, w - R.strokeW, L.hist.list.rowH - R.strokeW, R.r - R.strokeW / 2).stroke({ color: palette[R.stroke], alpha: R.strokeA, width: R.strokeW });
  const ic = pic(KIND_ART[kind] ?? "st_coin", R.icon.size);
  const iconY = L.hist.list.rowH / 2;
  ic.position.set(R.icon.x, iconY);
  anims.push((t) => (ic.y = iconY - M.bob.dy * unit(t, M.bob.period, R.icon.bobDelay * k)));
  const tt = label(title, "bodyStrong", "white", { size: legibleSize(R.title.size, scale) });
  tt.position.set(R.title.x, R.title.y);
  const dd = label(date, "small", "violet1", { size: legibleSize(R.date.size, scale) });
  dd.alpha = R.date.a;
  dd.position.set(R.date.x, R.date.y);
  const am = label(amount, "balance", plus ? R.amt.plus : R.amt.minus, { size: R.amt.size, align: "right", shadow: "violet13" });
  am.position.set(w - (after ? R.amt.right : R.amt.starX - R.amt.star / 2), iconY);
  root.addChild(bg, ic, tt, dd, am);
  if (after) {
    const st = pic(after, R.amt.star);
    st.position.set(w - R.amt.starX, iconY);
    anims.push(sparkle(st, 0));
    root.addChild(st);
  }
  return { root, anims };
}

// ---- the empty list ----------------------------------------------------------------------------------------------
export function emptyState(title: string, text: string, w: number, scale = 1): Part {
  const E = L.hist.empty;
  const root = new Container({ label: "empty" }), anims: Anim[] = [];
  const box = pic("eb_box", E.box);
  box.position.set(w / 2, E.boxY);
  const lid = pic("eb_lid", E.lid.w);
  lid.position.set(w / 2, E.boxY + E.lid.y);
  const moth = pic("eb_moth", E.moth.w);
  anims.push(
    (t) => (lid.y = E.boxY + E.lid.y - M.lidDrift.dy * unit(t, M.lidDrift.period)),
    (t) => moth.position.set(w / 2 + E.moth.r * Math.cos((t / M.moth.period) * TAU), E.boxY - E.moth.r * M.moth.bounce + E.moth.r * M.moth.bounce * Math.sin((t / M.moth.period) * TAU)),
  );
  const tt = label(title, "balance", "gold1", { size: E.title, align: "center", shadow: "violet13" });
  tt.position.set(w / 2, E.titleY);
  const tx = label(text, "small", "violet1", { size: legibleSize(E.text, scale), align: "center", wrap: E.wrap });
  tx.position.set(w / 2, E.textY);
  root.addChild(box, lid, moth, tt, tx);
  return { root, anims };
}

/** The owner's gold gear (opens the wheels' editor): the gold round button with an orange gear cut out of it. */
export function gearButton(onTap: () => void): Container {
  const B = L.back, G = L.gear, c = new Container({ label: "gear" });
  const base = pic("bt_on", uiLook.back.size);
  const g = new Graphics(), k = G.glyph / 100, h = G.glyph / 2, pts: number[] = [];
  for (let i = 0; i < G.teeth.length; i += 2) pts.push(G.teeth[i] * k - h, G.teeth[i + 1] * k - h);
  g.poly(pts).fill({ color: palette.orange8 }).circle(0, 0, G.glyph * G.hole).cut();
  c.addChild(base, g);
  c.y = B.y;
  pressable(c, onTap, { hit: { ...uiLook.back.hit } });
  return c;
}
