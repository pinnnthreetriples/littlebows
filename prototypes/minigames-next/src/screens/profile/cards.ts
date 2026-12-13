// The parts of the profile page (old profile.html): the player card, the stars card, the three tiles, a history row
// and the empty state. Each builder returns its container and the per-frame motion of its parts.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { hex, palette, rgba } from "../../design/tokens";
import { profileLook } from "../../design/parts/profile";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { atlasPiece } from "../../ui/pixi/atlas";
import { jelly, Sheen } from "../../ui/pixi/frames";
import { label, pic, pressable, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";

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

let ringTex: Texture | null = null;
let discTex: Texture | null = null;
const ring = (): Texture =>
  (ringTex ??= atlasPiece(L.me.av.size, L.me.av.size, (c) => {
    const R = L.me.av.size / 2;
    const g = c.createConicGradient(-Math.PI / 2, R, R);
    F.ringStops.forEach((n, i) => g.addColorStop(i / (F.ringStops.length - 1), hex(n)));
    c.fillStyle = g;
    c.beginPath();
    c.arc(R, R, R, 0, TAU);
    c.fill();
  }));
const disc = (): Texture => {
  const d = L.me.av.size - 2 * L.me.av.inset;
  return (discTex ??= atlasPiece(d, d, (c) => {
    const g = c.createLinearGradient(0, 0, d, d);
    g.addColorStop(0, hex(F.disc.from));
    g.addColorStop(1, hex(F.disc.to));
    c.fillStyle = g;
    c.beginPath();
    c.arc(d / 2, d / 2, d / 2, 0, TAU);
    c.fill();
    c.strokeStyle = rgba("violet13", L.me.av.rimA);
    c.lineWidth = L.me.av.rim;
    c.beginPath();
    c.arc(d / 2, d / 2, d / 2 - L.me.av.rim / 2, 0, TAU);
    c.stroke();
  }));
};

// ---- the player card ---------------------------------------------------------------------------------------------
export interface Me extends Part { name: Sticker; wallet: Sticker; setName(n: string): void; setPhoto(url?: string): void }
export function meCard(): Me {
  const A = L.me.av;
  const root = new Container({ label: "me" }), anims: Anim[] = [];
  const av = new Container({ label: "avatar" });
  av.position.set(A.x, A.y);
  const rg = new Sprite(ring());
  rg.anchor.set(0.5);
  const dc = new Sprite(disc());
  dc.anchor.set(0.5);
  const letter = new Sticker({ text: "?", style: "gold", tone: { size: A.letter, sw: 4, depth: 2 } });
  const photo = new Container({ label: "photo" });
  av.addChild(rg, dc, letter, photo);
  anims.push((t) => (rg.rotation = (t / M.ring) * TAU));
  for (const p of [A.g1, A.g2]) {
    const g = glint(A.glint, p.x, p.y, p.delay);
    av.addChild(g.s);
    anims.push(g.anim);
  }
  const name = new Sticker({ text: " ", style: "name", tone: { size: L.me.name.size, sw: L.me.name.sw, depth: L.me.name.depth }, fit: L.me.name.fit, anchor: 0 });
  name.y = L.me.name.y;
  pins.set(name, L.me.name.x);
  const wallet = cap(" ", { ...L.me.wallet }, 0);
  wallet.y = L.me.wallet.y;
  pins.set(wallet, L.me.wallet.x);
  root.addChild(av, name, wallet);
  for (const d of L.me.deco.stars) {
    const s = pic("rb_star", d.w);
    s.position.set(d.x, L.me.deco.y + d.dy);
    root.addChild(s);
    anims.push(beat(s, d.delay));
  }
  return {
    root, anims, name, wallet,
    setName(n) {
      put(name, n);
      letter.text = (n || "?").trim().charAt(0).toUpperCase() || "?";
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
          const d = A.size - 2 * A.inset;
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
export interface Main extends Part {
  num: Sticker; numHolder: Container; caption: Sticker; btnWord: Sticker; btn: Container; priceText: Label; priceNum: Sticker; priceStar: Sprite;
  placePrice(): void;
}
export function mainCard(onTopup: () => void): Main {
  const C = L.main;
  const root = new Container({ label: "stars" }), anims: Anim[] = [];
  const coin = new Container({ label: "coin" });
  coin.position.set(C.coin.x, C.coin.y);
  const gl = new Sprite(glow());
  gl.anchor.set(0.5);
  gl.tint = palette[F.glowTint];
  gl.width = gl.height = C.coin.glow;
  const star = pic("rb_star", C.coin.star);
  coin.addChild(gl, star);
  anims.push(beat(star), (t) => {
    const B = M.breathe, u = unit(t, B.period);
    gl.scale.set((C.coin.glow / gl.texture.width) * (B.from + (B.to - B.from) * u));
    gl.alpha = C.coin.glowAlpha * (B.a0 + (B.a1 - B.a0) * u);
  });
  for (const g of C.coin.g) {
    const gg = glint(C.coin.glint, g.x, g.y, g.delay);
    coin.addChild(gg.s);
    anims.push(gg.anim);
  }
  const caption = cap(" ", { ...C.cap }, 0);
  caption.y = C.cap.y;
  pins.set(caption, C.cap.x);
  const numHolder = new Container({ label: "number" });
  numHolder.position.set(C.num.x, C.num.y);
  const num = new Sticker({ text: "0", style: "gold", tone: { size: C.num.size, sw: C.num.sw, depth: C.num.depth }, fit: C.num.fit, anchor: 0 });
  numHolder.addChild(num);
  pins.set(num, 0);
  // the gold top-up button (old .jel.gold)
  const btn = new Container({ label: "topup" });
  btn.position.set(C.btn.x, C.btn.y);
  const fr = jelly(C.btn.w, C.btn.h, "gold");
  fr.position.set(-C.btn.w / 2, -C.btn.h / 2);
  const sh = new Sheen(C.btn.w, C.btn.h, C.btn.sheen.period, C.btn.sheen.delay, C.btn.sheen.alpha);
  sh.position.set(-C.btn.w / 2, -C.btn.h / 2);
  const btnWord = new Sticker({ text: " ", style: "btnGreen", tone: { size: C.btn.size, sw: C.btn.sw, depth: C.btn.depth }, fit: C.btn.fit });
  const clip = new Graphics().roundRect(-C.btn.w / 2, -C.btn.h / 2, C.btn.w, C.btn.h, C.btn.h / 2).fill(palette.white);
  sh.mask = clip;
  btn.addChild(fr, sh, clip, btnWord);
  anims.push((_t, now) => sh.tick(now));
  pressable(btn, onTopup, { hit: { x: -C.btn.w / 2, y: -C.btn.h / 2, w: C.btn.w, h: C.btn.h } });
  // "1 вращение = 25 ★"
  const priceText = label(" ", "small", "violet1", { size: C.price.text });
  const priceNum = new Sticker({ text: "0", style: "gold", tone: { size: C.price.size, sw: C.price.sw, depth: C.price.depth }, anchor: 0 });
  const priceStar = pic("rb_star", C.price.icon);
  anims.push(sparkle(priceStar));
  const price = new Container({ label: "price" });
  price.addChild(priceText, priceNum, priceStar);
  root.addChild(coin, caption, numHolder, btn, price);
  const placePrice = (): void => {
    const G = C.price.gap, w = priceText.textWidth + G + priceNum.textWidth + G + C.price.icon;
    let x = C.btn.x - w / 2;
    priceText.position.set(x, C.price.y);
    x += priceText.textWidth + G;
    pin(priceNum, x);
    priceNum.y = C.price.y;
    x += priceNum.textWidth + G;
    priceStar.position.set(x + C.price.icon / 2, C.price.y);
  };
  price.position.set(0, 0);
  return { root, anims, num, numHolder, caption, btnWord, btn, priceText, priceNum, priceStar, placePrice };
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
