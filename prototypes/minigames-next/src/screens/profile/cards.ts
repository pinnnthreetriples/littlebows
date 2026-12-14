// The parts of the profile page (old profile.html): the player card, the stars card, the three tiles, a history row
// and the empty state. Each builder returns its container and the per-frame motion of its parts.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { cta, palette } from "../../design/tokens";
import { profileLook } from "../../design/parts/profile";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { label, pic, pressable, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import type { LampButton } from "../../ui/pixi/lampButton";
import { lamp } from "../sheets/parts";

const L = profileLook.layout, M = profileLook.motion, F = profileLook.fx;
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

// ---- the player card ---------------------------------------------------------------------------------------------
// The avatar in the frame of the game's round buttons (as on the home), the photo or the initial on its glass; the name
// and, when Telegram gives one, the @username under it (owner 2026-12-14: no stray stars, no «твой кошелёк»).
export interface Me extends Part { name: Sticker; setName(n: string, handle?: string): void; setPhoto(url?: string): void }
export function meCard(): Me {
  const A = L.me.av, N = L.me.name;
  const root = new Container({ label: "me" }), anims: Anim[] = [];
  const av = new Container({ label: "avatar" });
  av.position.set(A.x, L.me.h / 2);
  const frame = pic("cx_base", A.size);
  const letter = new Sticker({ text: "?", style: "gold", tone: { size: A.letter, sw: A.sw, depth: A.depth } });
  const photo = new Container({ label: "photo" });
  av.addChild(frame, letter, photo);
  const name = new Sticker({ text: " ", style: "name", tone: { size: N.size, sw: N.sw, depth: N.depth }, fit: L.col - N.x - N.right, anchor: 0 });
  const handle = label(" ", "small", "violet1", { size: N.handle });
  pins.set(name, N.x);
  handle.x = N.x;
  root.addChild(av, name, handle);
  return {
    root, anims, name,
    setName(n, h) {
      put(name, n);
      letter.text = (n || "?").trim().charAt(0).toUpperCase() || "?";
      handle.text = h ? "@" + h : " ";
      handle.visible = !!h;
      // with a handle the two lines share the card's middle; alone the name stands on it
      name.y = h ? L.me.h / 2 - N.pair : L.me.h / 2;
      handle.y = L.me.h / 2 + N.pair;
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
  };
}

// ---- the stars card ----------------------------------------------------------------------------------------------
// One centred column (owner 2026-12-14): the caption, the balance (the star in its glow and the number side by side),
// the design system's green lamp button «ПОПОЛНИТЬ», and the price of a spin under it.
export interface Main extends Part {
  num: Sticker; numHolder: Container; caption: Sticker; btn: LampButton; priceText: Label; priceNum: Sticker; priceStar: Sprite;
  placePrice(): void; placeBalance(): void;
}
export function mainCard(onTopup: () => void): Main {
  const C = L.main, mid = L.col / 2;
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  const caption = cap(" ", { ...C.cap });
  caption.position.set(mid, C.cap.y);
  const coin = new Container({ label: "coin" });
  const gl = new Sprite(glow());
  gl.anchor.set(0.5);
  gl.tint = palette[F.glowTint];
  const star = pic("rb_star", C.coin.star);
  coin.addChild(gl, star);
  anims.push(beat(star), (t) => {
    const B = M.breathe, u = unit(t, B.period);
    gl.scale.set((C.coin.glow / gl.texture.width) * (B.from + (B.to - B.from) * u));
    gl.alpha = C.coin.glowAlpha * (B.a0 + (B.a1 - B.a0) * u);
  });
  const g = glint(C.coin.glint, C.coin.g.x, C.coin.g.y, 0);
  coin.addChild(g.s);
  anims.push(g.anim);
  const numHolder = new Container({ label: "number" });
  const num = new Sticker({ text: "0", style: "gold", tone: { size: C.num.size, sw: C.num.sw, depth: C.num.depth }, fit: C.num.fit, anchor: 0 });
  numHolder.addChild(num);
  pins.set(num, 0);
  // the star and the number as one group on the card's middle
  const placeBalance = (): void => {
    const w = C.coin.star + C.coin.gap + num.textWidth, x0 = mid - w / 2;
    coin.position.set(x0 + C.coin.star / 2, C.row);
    numHolder.position.set(x0 + C.coin.star + C.coin.gap, C.row);
  };
  const cw = cta[C.btn.cta];
  const btn = lamp(" ", cw.w, { size: cw.size, fit: cw.fit, onTap: onTopup });
  btn.position.set(mid, C.btn.y + btn.h / 2);
  anims.push((t) => btn.update(t));
  // «1 вращение = 25 ★»
  const priceText = label(" ", "small", "violet1", { size: C.price.text });
  const priceNum = new Sticker({ text: "0", style: "gold", tone: { size: C.price.size, sw: C.price.sw, depth: C.price.depth }, anchor: 0 });
  const priceStar = pic("rb_star", C.price.icon);
  anims.push(sparkle(priceStar));
  const priceY = C.btn.y + btn.h + C.price.gapY;
  root.addChild(caption, coin, numHolder, btn, priceText, priceNum, priceStar);
  const placePrice = (): void => {
    const G = C.price.gap, w = priceText.textWidth + G + priceNum.textWidth + G + C.price.icon;
    let x = mid - w / 2;
    priceText.position.set(x, priceY);
    x += priceText.textWidth + G;
    pin(priceNum, x);
    priceNum.y = priceY;
    x += priceNum.textWidth + G;
    priceStar.position.set(x + C.price.icon / 2, priceY);
  };
  return { root, anims, num, numHolder, caption, btn, priceText, priceNum, priceStar, placePrice, placeBalance };
}

// ---- the three tiles (попытки / ключи / выиграно) ----------------------------------------------------------------
export interface Tile extends Part { num: Sticker; cap: Sticker; setW(w: number): void }
export function tile(kind: "tries" | "keys" | "won"): Tile {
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
  const c = cap(" ", { ...T.label });
  root.addChild(holder, num, c);
  return {
    root, anims, num, cap: c,
    setW(w) {
      holder.position.set(w / 2, T.iconY);
      num.position.set(w / 2, T.numY);
      c.position.set(w / 2, T.labelY);
    },
  };
}

// ---- a history row -----------------------------------------------------------------------------------------------
const KIND_ART: Record<string, ArtName> = { topup: "rb_star", spin: "tk_body", win: "st_coin" };
export function historyRow(kind: string, title: string, date: string, plus: boolean, amount: string, w: number, k: number): Part {
  const R = L.hist.row;
  const root = new Container({ label: "row" }), anims: Anim[] = [];
  const bg = new Graphics()
    .roundRect(0, 0, w, L.hist.list.rowH, R.r).fill({ color: palette[R.fill], alpha: R.fillA })
    .roundRect(R.strokeW / 2, R.strokeW / 2, w - R.strokeW, L.hist.list.rowH - R.strokeW, R.r - R.strokeW / 2).stroke({ color: palette[R.stroke], alpha: R.strokeA, width: R.strokeW });
  const ic = pic(KIND_ART[kind] ?? "st_coin", R.icon.size);
  const iconY = L.hist.list.rowH / 2;
  ic.position.set(R.icon.x, iconY);
  anims.push((t) => (ic.y = iconY - M.bob.dy * unit(t, M.bob.period, R.icon.bobDelay * k)));
  const tt = label(title, "bodyStrong", "white", { size: R.title.size });
  tt.position.set(R.title.x, R.title.y);
  const dd = label(date, "small", "violet1", { size: R.date.size });
  dd.alpha = R.date.a;
  dd.position.set(R.date.x, R.date.y);
  const am = label(amount, "balance", plus ? "green1" : "red1", { size: R.amt.size, align: "right", shadow: "violet13" });
  am.position.set(w - R.amt.right, iconY);
  const st = pic("rb_star", R.amt.star);
  st.position.set(w - R.amt.starX, iconY);
  anims.push(sparkle(st, 0));
  root.addChild(bg, ic, tt, dd, am, st);
  return { root, anims };
}

// ---- the empty list ----------------------------------------------------------------------------------------------
export function emptyState(title: string, text: string, w: number): Part {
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
  const tx = label(text, "small", "violet1", { size: E.text, align: "center", wrap: E.wrap });
  tx.position.set(w / 2, E.textY);
  root.addChild(box, lid, moth, tt, tx);
  return { root, anims };
}

/** the white "‹" of the back button (old .bk) */
/** The owner's gold gear (opens the wheels' editor): the gold round button with an orange gear cut out of it. */
export function gearButton(onTap: () => void): Container {
  const B = L.back, G = L.gear, c = new Container({ label: "gear" });
  const base = pic("bt_on", G.size);
  const g = new Graphics(), k = G.glyph / 100, h = G.glyph / 2, pts: number[] = [];
  for (let i = 0; i < G.teeth.length; i += 2) pts.push(G.teeth[i] * k - h, G.teeth[i + 1] * k - h);
  g.poly(pts).fill({ color: palette.orange8 }).circle(0, 0, G.glyph * G.hole).cut();
  c.addChild(base, g);
  c.position.set(G.x, B.y);
  pressable(c, onTap, { hit: { x: -B.hit / 2, y: -B.hit / 2, w: B.hit, h: B.hit } });
  return c;
}

export function backButton(onTap: () => void): Container {
  const B = L.back;
  const c = new Container({ label: "back" });
  const base = pic("cx_base", B.size);
  const g = new Graphics();
  B.chev.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke({ color: palette.white, width: B.chev.w, cap: "round", join: "round" });
  c.addChild(base, g);
  c.position.set(B.x, B.y);
  pressable(c, onTap, { hit: { x: -B.hit / 2, y: -B.hit / 2, w: B.hit, h: B.hit } });
  return c;
}
