// THE GAME CARDS of the home, «Барабаны» and «Сапёр»: their pictures, the dimmed look of a game still to come, their places. While «Барабаны» have
// no card (closed to the player, or its picture has not come) «Сапёр» has the whole row.
import gsap from "gsap";
import { Container, type RenderLayer, Sprite } from "pixi.js";
import { acquire, addLazyBundles, tex } from "../core/assets";
import { homeLook as H } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { palette, rgba } from "../design/tokens";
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
/** The picture of the reels' card is asked for only where they are open, and the start of the game does not wait for it: until it is here, and when it
 *  does not come, «Сапёр» stands alone. */
let tile: Promise<boolean> | null = null, tileHere = false;
const reelsCard = (): boolean => tileHere && reelsOpen();
async function fetchTile(): Promise<boolean> {
  try {
    await addLazyBundles();
    // «quiet»: a card is no reason to start the page over, let alone to stop the game
    await acquire("reelsTile", "app", undefined, false, "quiet");
    return (tileHere = true);
  } catch {
    // the next look at the cards asks for it again
    tile = null;
    return false;
  }
}
/** `then`: once it has come. Asked for once a page, and again only after it failed. Resolves with whether it is here. */
export function bringTile(then?: () => void): Promise<boolean> {
  if (tileHere) return Promise.resolve(true);
  if (!reelsOpen()) return Promise.resolve(false);
  tile ??= fetchTile();
  if (then) void tile.then((come) => come && then());
  return tile;
}
/** what the cards were built for: another answer, and they are built anew */
export const cardsFor = (): string => [reelsCard(), reelsCard() && reelsPreview(), sapperOpen()].join();
type CardArt = "mines_sq" | "reels_sq";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked for the card's size
// (instead of a mask and a translucent band on top every frame). One for each art: the cards built anew take the same one.
// Across the whole row a square picture cut to the tile's width would be a strip with nothing whole in it: there it is drawn smaller, by the height it
// shows, and its own edges go on to the sides.
/** the card laid out now has the row to itself */
let alone = false;
const arts = new Map<CardArt, SizedPic>();
const paintArt = (art: CardArt) => (c: CanvasRenderingContext2D, w: number, h: number): void => {
  c.beginPath();
  c.roundRect(0, 0, w, h, H.card.radius);
  c.clip();
  const src = tex(art);
  const L = H.card.alone, cover = Math.max((w + H.card.bleed) / src.width, (h + H.card.bleed) / src.height);
  const s = alone ? Math.min(cover, h / (src.height * L.share)) : cover;
  const pw = src.width * s, phh = src.height * s, x = w / 2 - pw / 2;
  const y = alone ? -phh * L.top : (h + H.card.bleed) * H.card.focusY - H.card.shiftY - phh * H.card.focusY;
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
interface Card { fr: ReturnType<typeof panel>; pic0: Sprite; art: SizedPic; nm: Sticker; soon: Container; answer: CardAnswer | null }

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
    (c as Container & { p?: Card }).p = { fr, pic0, art: cardArt(art), nm, soon, answer };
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
  if (reelsCard()) games.addChild(mk("reels_sq", tr("home.reels"), 0, open.reels, reelsPreview() ? PREVIEW : ""));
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
