// THE TWO GAME CARDS of the home, «Кости» and «Сапёр»: their pictures, the dimmed look of a game still to come, their places.
import gsap from "gsap";
import { Container, Graphics, type RenderLayer, Sprite } from "pixi.js";
import { acquire, addLazyBundles, tex } from "../core/assets";
import { homeLook as H } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { palette, rgba } from "../design/tokens";
import { reelsOpen, reelsPreview, sapperOpen } from "../services/game";
import { t as tr } from "../services/i18n";
import { notice } from "../ui/notice";
import { atlasPiece } from "../ui/pixi/atlas";
import { capsule, panel } from "../ui/pixi/frames";
import { pressable } from "../ui/pixi/kit";
import { blit } from "../ui/pixi/painter";
import { Sticker } from "../ui/pixi/sticker";
import { CardAnswer } from "./homeAnswer";

/** what moves a part of the home by the clock while the home is on the screen */
export interface HomeAnim { el: Container; fn: (t: number) => void }

/** «Барабаны» is not in the bot's build yet: nothing of it is fetched or shown there */
export const REELS = import.meta.env.MODE !== "bot";
/** the admin's own tag on a game the players do not see yet: Russian, as everything that is for him alone */
const PREVIEW = "видишь только ты";
/** The picture of the reels' card is asked for only where they are open, and the start of the game does not wait for it: until it is here, and when it
 *  does not come, the card of «Кости» stands. */
let tile: Promise<boolean> | null = null, tileHere = false;
const reelsCard = (): boolean => tileHere && reelsOpen();
async function fetchTile(): Promise<boolean> {
  try {
    await addLazyBundles();
    // «quiet»: a card is no reason to start the page over, let alone to stop the game
    await acquire("reelsTile", "app", undefined, false, "quiet");
    return (tileHere = true);
  } catch {
    return false;
  }
}
/** `then`: once it has come. Asked for once a page. */
export function bringTile(then?: () => void): void {
  if (!REELS || tileHere || !reelsOpen()) return;
  tile ??= fetchTile();
  if (then) void tile.then((come) => come && then());
}
/** what the cards were built for: another answer, and they are built anew */
export const cardsFor = (): string => [reelsCard(), reelsCard() && reelsPreview(), sapperOpen()].join();
type CardArt = "dice_sq" | "mines_sq" | "reels_sq";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked once per size
// (instead of a mask and a translucent band on top every frame).
const cardCache = new Map<string, ReturnType<typeof atlasPiece>>();
function cardArt(art: CardArt, w: number, h: number): ReturnType<typeof atlasPiece> {
  const key = `${art}:${Math.round(w)}x${Math.round(h)}`;
  let t = cardCache.get(key);
  if (t) return t;
  t = atlasPiece(w, h, (c) => {
    c.beginPath();
    c.roundRect(0, 0, w, h, H.card.radius);
    c.clip();
    const src = tex(art);
    const s = Math.max((w + H.card.bleed) / src.width, (h + H.card.bleed) / src.height);
    const pw = src.width * s, phh = src.height * s;
    blit(c, art, w / 2 - pw / 2, (h + H.card.bleed) * H.card.focusY - H.card.shiftY - phh * H.card.focusY, pw, phh);
    const g = c.createLinearGradient(0, h - H.card.bandH, 0, h);
    g.addColorStop(0, rgba("ink5", 0));
    g.addColorStop(H.card.bandMidAt, rgba("ink5", H.card.bandMidAlpha));
    g.addColorStop(1, rgba("ink5", H.card.bandEndAlpha));
    c.fillStyle = g;
    c.fillRect(0, h - H.card.bandH, w, H.card.bandH);
  });
  cardCache.set(key, t);
  return t;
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
    const shade = new Graphics();
    const nm = new Sticker({ text: name, role: "head", letters: true, hot: true, layer: glow });
    if (!into) nm.alpha = SN.nameAlpha;
    const soon = new Container({ label: "soon" });
    const st = new Sticker({ text: tag, role: "btnS" });
    const sw = Math.max(SN.minW, Math.ceil(st.textWidth) + uiLook.tag.pad * 2);
    st.position.set(sw / 2, uiLook.tag.h / 2);
    soon.addChild(capsule(sw, uiLook.tag.h), st);
    soon.visible = !!tag;
    c.addChild(fr, pic0, shade, nm, soon);
    const answer = into ? new CardAnswer(c, pic0) : null;
    if (answer) c.addChild(answer.lights);
    (c as Container & { p?: unknown }).p = { fr, pic0, shade, nm, soon, answer };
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
  const first = reelsCard() ? mk("reels_sq", tr("home.reels"), 0, open.reels, reelsPreview() ? PREVIEW : "") : mk("dice_sq", tr("home.dice"), 0);
  games.addChild(first, mk("mines_sq", tr("home.mines"), 1, sapperOpen() ? open.sapper : undefined, undefined, open.waits));
}

/** The cards side by side from (`x`, `y`) of the page, each `gw` × `gh`. */
export function layoutGames(games: Container, x: number, y: number, gw: number, gh: number): void {
  games.children.forEach((c, i) => {
    const card = c as Container & { p: { fr: ReturnType<typeof panel>; pic0: Sprite; shade: Graphics; nm: Sticker; soon: Container; answer: CardAnswer | null } };
    card.position.set(x + i * (gw + H.comp.gap), y);
    const p = card.p;
    p.fr.resize(gw, gh);
    p.pic0.texture = cardArt(p.pic0.label as CardArt, gw - H.card.inset * 2, gh - H.card.inset * 2);
    p.pic0.position.set(H.card.inset, H.card.inset);
    p.shade.clear();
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
