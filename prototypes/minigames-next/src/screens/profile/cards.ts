// The parts of the profile page (old profile.html): the player card, the stars card, the three tiles, a history row
// and the empty state. Each builder returns its container and the per-frame motion of its parts.
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { palette } from "../../design/tokens";
import { atlasPiece } from "../../ui/pixi/atlas";
import { plate } from "../../ui/pixi/frames";
import { profileLook } from "../../design/parts/profile";
import { lineOf } from "../../design/type-set";
import { uiLook } from "../../design/parts/ui";
import { D2R } from "../../fx/curves";
import { label, pic, pressable, type Label } from "../../ui/pixi/kit";
import { StarLine } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";

const L = profileLook.layout, M = profileLook.motion;
const TAU = Math.PI * 2;
const photoCache = new WeakMap<ImageBitmap, Texture>();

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
export function glint(w: number, x: number, y: number, delay: number): { s: Sprite; anim: Anim } {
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

// ---- the player ------------------------------------------------------------------------------------------------
// The avatar in the frame of the game's round buttons (as on the home; the photo or the initial on its glass), the name and
// the @username under it. The stars stand in their own block under it (profile/stars.ts).
export interface PlayerCard extends Part {
  name: Label;
  setName(n: string, handle?: string): void;
  /** the player's Telegram photo on the avatar's glass (none: the initial stays) */
  setPhoto(img: ImageBitmap | null): void;
  /** the card's width: the column of the screen's grid */
  setW(w: number): void;
}
export function playerCard(): PlayerCard {
  const C = L.player, A = C.av, N = C.name, pad = C.pad;
  const root = new Container({ label: "player" }), anims: Anim[] = [];
  const av = new Container({ label: "avatar" });
  const frame = pic("cx_base", A.size);
  const letter = new Sticker({ text: "?", role: "big" });
  const photo = new Container({ label: "photo" });
  av.addChild(frame, letter, photo);
  const name = label(" ", "name", { align: "center" });
  const handle = label(" ", "line", { align: "center" });
  root.addChild(av, name, handle);
  return {
    root, anims, name,
    setName(n, h) {
      name.text = n;
      letter.text = (n || "?").trim().charAt(0).toUpperCase() || "?";
      handle.text = h ? "@" + h : " ";
      handle.visible = !!h;
      // with a handle the two lines share their place; alone the name stands on it
      name.y = h ? N.y - N.pair : N.y;
      handle.y = N.y + N.pair;
    },
    setPhoto(img) {
      photo.removeChildren().forEach((c) => c.destroy());
      letter.visible = !img;
      if (!img) return;
      const d = Math.round(A.size * A.glass);
      // baked into a round piece once (same as home's avatar: no stencil mask on iOS Metal)
      let tex = photoCache.get(img);
      if (!tex) {
        tex = atlasPiece(d, d, (c) => {
          const k = d / Math.min(img.width, img.height), w = img.width * k, h = img.height * k;
          c.beginPath();
          c.arc(d / 2, d / 2, d / 2, 0, Math.PI * 2);
          c.clip();
          c.drawImage(img, (d - w) / 2, (d - h) / 2, w, h);
        });
        photoCache.set(img, tex);
      }
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      photo.addChild(sp);
    },
    setW(w) {
      av.position.set(w / 2, A.y);
      name.x = handle.x = w / 2;
      name.setFit(w - 2 * pad);
    },
  };
}

// ---- the three tiles (попытки / ключи / выиграно) ----------------------------------------------------------------
export interface Tile extends Part { num: Sticker; cap: StarLine; setW(w: number): void; say(text: string, short: string): void }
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
  const num = new Sticker({ text: "0", role: "num", fit: T.num.fit });
  const c = new StarLine(" ", "cap", { align: 0.5 });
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
/** the row's picture by the ledger's kind: stars topped up, spent on a spin or on the newbie's chests, won in the room and in «Барабаны»; the wheel's wins */
const KIND_ART: Record<string, ArtName> = {
  topup: "rb_star", spin: "tk_body", tries: "ic_ticket", win: "st_coin", reelwin: "st_coin", won_video: "ic_video", won_tries: "ic_ticket", bought_tries: "ic_ticket", won_key: "nt_key", won_discount: "ic_discount", chests: "ic_vchest", streak: "rb_star", withdraw: "rb_star", wd_back: "rb_star", refund: "rb_star",
};
/** `after`: the small picture after the amount (a star for stars; null: the amount says it all, e.g. a percent) */
export function historyRow(kind: string, title: string, date: string, plus: boolean, amount: string, w: number, k: number, after: ArtName | null = "rb_star"): Part & { h: number } {
  const R = L.hist.row, amtX = w - (after ? R.amt.right : R.amt.starX - R.amt.star / 2);
  const root = new Container({ label: "row" }), anims: Anim[] = [];
  const am = label(amount, plus ? "good" : "text", { align: "right" });
  // a title too long to stand before the sum (a narrow screen) goes on under itself, and its row is that much taller
  const room = amtX - am.textWidth - R.title.gap - R.title.x;
  let tt = label(title, "row"), more = 0;
  if (tt.textWidth > room) {
    const line = tt.height;
    tt.destroy({ children: true });
    tt = label(title, "row", { wrap: room });
    more = tt.height - line;
    tt.scale.set(Math.min(1, room / tt.textWidth)); // one long word
  }
  const h = L.hist.list.rowH + more;
  const bg = plate(w, h, { r: R.r, fill: R.fill, alpha: R.fillA, rim: R.stroke, rimAlpha: R.strokeA, rimW: R.strokeW });
  const ic = pic(KIND_ART[kind] ?? "st_coin", R.icon.size);
  const iconY = h / 2;
  ic.position.set(R.icon.x, iconY);
  anims.push((t) => (ic.y = iconY - M.bob.dy * unit(t, M.bob.period, R.icon.bobDelay * k)));
  tt.position.set(R.title.x, R.title.y + more / 2);
  const dd = label(date, "line");
  dd.position.set(R.date.x, R.date.y + more);
  am.position.set(amtX, iconY);
  root.addChild(bg, ic, tt, dd, am);
  if (after) {
    // every unit (a star, a ticket, a video) fills the same square and holds still: the column of sums stays even
    const st = pic(after, R.amt.star);
    if (st.height > R.amt.star) st.scale.set((st.scale.x * R.amt.star) / st.height);
    st.position.set(w - R.amt.starX, iconY);
    root.addChild(st);
  }
  return { root, anims, h };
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
  const tt = new Sticker({ text: title, role: "head", fit: w });
  tt.position.set(w / 2, E.titleY);
  const tx = label(text, "text", { align: "center", wrap: Math.min(E.wrap, w) });
  // the first line stands at textY, the next ones under it
  tx.position.set(w / 2, E.textY + (tx.height - lineOf(tx.fontPx)) / 2);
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
