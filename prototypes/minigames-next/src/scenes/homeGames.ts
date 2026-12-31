// The home gives «Сапёр» the whole row only when «Барабаны» is closed to this player.
import gsap from "gsap";
import { Container, type RenderLayer, Sprite } from "pixi.js";
import { acquire, tex } from "../core/assets";
import { homeLook as H } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { ease, palette, rgba, time } from "../design/tokens";
import { reelsOpen, reelsPreview, sapperOpen } from "../services/game";
import { t as tr } from "../services/i18n";
import { notice } from "../ui/notice";
import { ATLAS_RES } from "../ui/pixi/atlas";
import { capsule, panel } from "../ui/pixi/frames";
import { pressable } from "../ui/pixi/kit";
import { blit } from "../ui/pixi/painter";
import { SizedPic } from "../ui/pixi/sizedPic";
import { Sticker } from "../ui/pixi/sticker";
import type { HomeFit } from "./homeFit";
import { CardAnswer } from "./homeAnswer";

/** what moves a part of the home by the clock while the home is on the screen */
export interface HomeAnim { el: Container; fn: (t: number) => void }

/** the admin's own tag on a game the players do not see yet: Russian, as everything that is for him alone */
const PREVIEW = "видишь только ты";
/** The local cover is already tappable while the picture loads. */
let tile: Promise<void> | null = null, tileHere = false;
async function fetchTile(): Promise<void> {
  try {
    // «quiet»: a card is no reason to start the page over, let alone to stop the game
    await acquire("reelsTile", "app", undefined, false, "quiet");
    tileHere = true;
  } catch {
    // the next look at the cards asks for it again
    tile = null;
  }
}
/** Asked for once a page, and again only after it failed. */
export const bringTile = (): Promise<void> => tile ??= fetchTile();

export async function syncTile(games: Container): Promise<void> {
  if (!reelsOpen()) return;
  if (!tileHere) await bringTile();
  // The home may have been rebuilt, closed or resized while the request was in flight.
  const card = games.children[0] as (Container & { p: Card }) | undefined;
  if (tileHere && card?.label === "reels_sq" && card.p.pending) reveal(card, card.p);
}
/** what the cards were built for: another answer, and they are built anew */
export const cardsFor = (): string => [reelsOpen(), reelsOpen() && reelsPreview(), sapperOpen()].join();
type CardArt = "mines_sq" | "reels_sq";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked for the card's size
// (instead of a mask and a translucent band on top every frame). One for each art: the cards built anew take the same one.
// Across the whole row a square picture cut to the tile's width would be a strip with nothing whole in it: there it is drawn smaller, by the height it
// shows, and its own edges go on to the sides.
/** the card laid out now has the row to itself */
let alone = false;
const arts = new Map<CardArt, SizedPic>();
const paintArt = (art: CardArt | "pending") => (c: CanvasRenderingContext2D, w: number, h: number): void => {
  c.beginPath();
  c.roundRect(0, 0, w, h, H.card.radius);
  c.clip();
  if (art === "pending") {
    const p = H.card.pending, g = c.createLinearGradient(0, 0, 0, h), size = Math.min(w * p.gap, h * p.icon);
    g.addColorStop(0, rgba(p.top));
    g.addColorStop(1, rgba(p.bottom));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = -1; i <= 1; i++) blit(c, "rb_star", w / 2 + w * p.gap * i - size / 2, h * p.y - size / 2, size, size);
    return;
  }
  const wide = alone && art === "mines_sq";
  const src = tex(art);
  const L = H.card.alone, cover = Math.max((w + H.card.bleed) / src.width, (h + H.card.bleed) / src.height);
  const s = wide ? Math.min(cover, h / (src.height * L.share)) : cover;
  const pw = src.width * s, phh = src.height * s, x = w / 2 - pw / 2;
  const y = wide ? -phh * L.top : (h + H.card.bleed) * H.card.focusY - H.card.shiftY - phh * H.card.focusY;
  if (x > 0) {
    // the edges: the picture drawn so wide that only its first (its last) pixels are in the tile
    blit(c, art, 0, y, pw * L.stretch, phh);
    c.save();
    c.beginPath();
    c.rect(w / 2, 0, w / 2, h);
    c.clip();
    blit(c, art, w - pw * L.stretch, y, pw * L.stretch, phh);
    c.restore();
  }
  blit(c, art, x, y, pw, phh);
  const g = c.createLinearGradient(0, h - H.card.bandH, 0, h);
  g.addColorStop(0, rgba("ink5", 0));
  g.addColorStop(H.card.bandMidAt, rgba("ink5", H.card.bandMidAlpha));
  g.addColorStop(1, rgba("ink5", H.card.bandEndAlpha));
  c.fillStyle = g;
  c.fillRect(0, h - H.card.bandH, w, H.card.bandH);
};
function cardArt(art: CardArt): SizedPic {
  let pic = arts.get(art);
  if (!pic) arts.set(art, (pic = new SizedPic(paintArt(art))));
  return pic;
}
interface Card { pending: boolean; cover?: Sprite; fr: ReturnType<typeof panel>; pic0: Sprite; art: SizedPic; nm: Sticker; soon: Container; answer: CardAnswer | null }

/** Crossfade only the artwork. The title, hit area and entrance keep their current positions. */
function reveal(card: Container, p: Card): void {
  p.pending = false;
  const pic = p.pic0, cover = new Sprite(pic.texture);
  p.cover = cover;
  cover.label = "reelsCover";
  cover.position.copyFrom(pic.position);
  card.addChildAt(cover, card.getChildIndex(pic));
  p.art = cardArt("reels_sq");
  pic.texture = p.art.at(cover.texture.width, cover.texture.height, ATLAS_RES);
  p.answer?.syncPicture();
  // The cover now owns the temporary texture, including when the card is removed mid-fade.
  const fade = gsap.from(pic, { alpha: 0, duration: time.medium2, ease: ease.out, onComplete: () => cover.destroy() });
  cover.once("destroyed", () => {
    p.cover = undefined;
    fade.kill();
    cover.texture.destroy(true);
  });
}

/** What a tap on a tile opens; `free`: nothing else opens now; `waits`: something of the player's waits in «Сапёр» */
type Opens = { free: () => boolean; sapper: () => Promise<void>; reels: () => Promise<void>; waits: () => boolean };
/** A tile of a game still to come is dimmed with a «СКОРО» tag in the corner (a newbie took it for a game to play), and a
 *  tap says so on a plate off the tile. A game that is open to this player is bright and opens. A closed «Сапёр» where something
 *  of the player's waits opens all the same. */
export function buildGames(games: Container, glow: RenderLayer, anims: HomeAnim[], open: Opens): void {
  const GC = H.gameCard, SN = GC.soon;
  for (const c of games.removeChildren()) {
    anims.splice(anims.findIndex((a) => a.el === c), 1);
    (c as Container & { p: { answer: CardAnswer | null } }).p.answer?.stop();
    gsap.killTweensOf(c);
    gsap.killTweensOf(c.scale);
    c.destroy({ children: true });
  }
  const mk = (art: CardArt, name: string, k: number, into?: () => Promise<void>, tag = into ? "" : tr("home.soonTag"), mine?: () => boolean) => {
    const c = new Container({ label: art });
    const fr = panel(GC.w, GC.h, GC.r);
    fr.label = "frame";
    const pic0 = new Sprite();
    pic0.label = art;
    if (!into) pic0.tint = palette[SN.tint];
    const nm = new Sticker({ text: name, role: "head", letters: true, hot: true, layer: glow });
    if (!into) nm.alpha = SN.nameAlpha;
    const soon = new Container({ label: "soon" });
    const st = new Sticker({ text: tag, role: "btnS" });
    const sw = Math.max(SN.minW, Math.ceil(st.textWidth) + uiLook.tag.pad * 2);
    st.position.set(sw / 2, uiLook.tag.h / 2);
    soon.addChild(capsule(sw, uiLook.tag.h), st);
    soon.visible = !!tag;
    c.addChild(fr, pic0, nm, soon);
    const answer = into ? new CardAnswer(c, pic0) : null;
    if (answer) c.addChild(answer.lights);
    const pending = art === "reels_sq" && !tileHere;
    const picture = pending ? new SizedPic(paintArt("pending")) : cardArt(art);
    const parts: Card = { pending, fr, pic0, art: picture, nm, soon, answer };
    (c as Container & { p?: Card }).p = parts;
    if (pending) pic0.once("destroyed", () => {
      if (parts.pending) pic0.texture.destroy(true);
    });
    pressable(c, into ? () => {
      // a second tap while the scene loads opens nothing, and must not put out the answer to the first
      if (!open.free()) return;
      // the tap is answered at once: the game's scene is fetched and built meanwhile
      answer?.start();
      void into().finally(() => answer?.stop());
    } : () => (mine?.() ? void open.sapper() : notice("soon", tr("home.soon"), c.getBounds())), { scale: GC.pressScale });
    anims.push({ el: c, fn: (t) => {
      c.pivot.y = H.games.bob - H.games.bob * Math.cos(((t + k * GC.bobPhase) / 4) * Math.PI * 2);
    } });
    return c;
  };
  // open to this player, or closed again while a prize he won there still waits for his answer
  if (reelsOpen()) games.addChild(mk("reels_sq", tr("home.reels"), 0, open.reels, reelsPreview() ? PREVIEW : ""));
  games.addChild(mk("mines_sq", tr("home.mines"), 1, sapperOpen() ? open.sapper : undefined, undefined, open.waits));
}

/** The cards side by side from (`x`, `y`) of the page, each `w` × `h`, one alone as wide as two; `mirror`: the first one on the right. */
export function layoutGames(games: Container, { x, y, w, h: gh, mirror }: HomeFit["cards"]): void {
  const last = games.children.length - 1;
  alone = !last;
  const gw = alone ? w * 2 + H.comp.cardGap : w;
  games.children.forEach((c, i) => {
    const card = c as Container & { p: Card };
    card.position.set(x + (mirror ? last - i : i) * (gw + H.comp.cardGap), y);
    const p = card.p;
    p.fr.resize(gw, gh);
    p.pic0.texture = p.art.at(gw - H.card.inset * 2, gh - H.card.inset * 2, ATLAS_RES);
    p.pic0.position.set(H.card.inset, H.card.inset);
    p.cover?.setSize(p.pic0.texture.width, p.pic0.texture.height);
    p.nm.setFit(gw - H.comp.nameInset - H.card.inset * 2);
    const inset = H.card.inset + (gh < H.comp.lowH ? H.comp.soonLow : H.gameCard.soon.inset);
    p.nm.position.set(gw / 2, gh - H.comp.nameLift + (gh < H.comp.lowH ? H.comp.nameLow : 0));
    // a long tag is drawn smaller: it does not stick out of its card
    p.soon.scale.set(1); // not-look: its own size
    p.soon.scale.set(Math.min(1, (gw - 2 * inset) / p.soon.width));
    p.soon.position.set(gw - p.soon.width - inset, inset);
    p.answer?.place(gw, gh, card.x, card.y);
  });
}
