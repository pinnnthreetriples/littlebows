// The catalogue: every visible THING built from tokens and pictures. One prize record is used by the wheel sector,
// the win window, the deck, the history and the editor; one sticker style by every title that wears it.
import type { ArtName } from "./art";
import type { ColorName, TypeRole } from "./tokens";

/** "Sticker" text (the old ds/text.js recipe): extruded outline + gradient face + top light + soft shadow. */
export interface StickerStyle {
  size: number; fill: ColorName[]; stroke: ColorName; sw: number; depth: number; under: ColorName; track: number;
  /** a button's word: a tight shadow in place of the soft one (uiLook.sticker.dressed) */
  crisp?: boolean;
}
export const sticker = {
  gold: { size: 46, fill: ["gold1", "gold5", "gold9", "orange5"], stroke: "orange7", sw: 5, depth: 5, under: "violet14", track: 0 },
  btnGreen: { size: 22, fill: ["yellow3", "gold5", "gold9"], stroke: "gold11", sw: 3.5, depth: 3, under: "green10", track: 0.5 },
  /** the turbo button's red lacquer glass and the big ТУРБО! on its plaque (carnival salute) */
  btnRed: { size: 22, fill: ["cream1", "gold4", "gold9"], stroke: "red11", sw: 3.5, depth: 3, under: "ink2", track: 0.5 },
  turbo: { size: 60, fill: ["cream1", "gold4", "gold9", "orange5"], stroke: "red11", sw: 6, depth: 6, under: "ink2", track: 1 },
  /** the night turbo of the secret room: the button's word and the plaque's ТУРБО! (star gold on sapphire) */
  btnNight: { size: 22, fill: ["white", "cyan1", "night1"], stroke: "night4", sw: 3.5, depth: 3, under: "night5", track: 0.5 },
  turboNight: { size: 60, fill: ["cream1", "gold4", "gold9", "orange5"], stroke: "night4", sw: 6, depth: 6, under: "night5", track: 1 },
  btnViolet: { size: 20, fill: ["white", "violet1", "violet2"], stroke: "violet14", sw: 3.5, depth: 3, under: "ink5", track: 0.5 },
  hint: { size: 21, fill: ["white", "gold3", "gold6"], stroke: "orange8", sw: 4, depth: 3, under: "violet16", track: 0.5 },
  name: { size: 21, fill: ["white", "violet1", "violet2"], stroke: "violet14", sw: 4, depth: 2, under: "ink5", track: 0.3 },
  price: { size: 23, fill: ["gold1", "gold5", "gold9", "orange5"], stroke: "orange7", sw: 3.5, depth: 3, under: "violet14", track: 0 },
  title: { size: 26, fill: ["white", "gold1", "gold3"], stroke: "red11", sw: 5, depth: 3, under: "ink4", track: 1.2 },
  num: { size: 54, fill: ["yellow2", "gold5", "gold9"], stroke: "orange7", sw: 5, depth: 0, under: "violet16", track: 0 },
} as const satisfies Record<string, StickerStyle>;
export type StickerName = keyof typeof sticker;

/** Ribbon cloth tones: band/tails pictures and the title's stroke and extrusion colours. */
export const ribbonTone = {
  legend: { band: "rb_band", tailL: "rb_tail_l", tailR: "rb_tail_r", stroke: "red11", under: "ink4" },
  common: { band: "rb_band_common", tailL: "rb_tail_l_common", tailR: "rb_tail_r_common", stroke: "pink3", under: "ink4" },
  rare: { band: "rb_band_rare", tailL: "rb_tail_l_rare", tailR: "rb_tail_r_rare", stroke: "blue2", under: "blue3" },
  epic: { band: "rb_band_epic", tailL: "rb_tail_l_epic", tailR: "rb_tail_r_epic", stroke: "violet14", under: "ink5" },
  empty: { band: "rb_band_empty", tailL: "rb_tail_l_empty", tailR: "rb_tail_r_empty", stroke: "violet12", under: "ink3" },
} as const satisfies Record<string, { band: ArtName; tailL: ArtName; tailR: ArtName; stroke: ColorName; under: ColorName }>;
export type RibbonTone = keyof typeof ribbonTone;

/** Wheel sector glass, in the order the old wheel gave them. */
export const sectorArt: ArtName[] = ["sector_pink", "sector_cyan", "sector_amber", "sector_violet", "sector_green", "sector_blue"];
/** Colour per slot: the first six in order, then every second, never two equal neighbours (old colorsFor). */
export function sectorColors(n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(k < 6 ? k : ((k - 6) * 2) % 6);
  if (n > 6 && out[n - 1] === out[0]) {
    for (let c = 0; c < 6; c++) if (c !== out[n - 2] && c !== out[0]) { out[n - 1] = c; break; }
  }
  return out;
}

/** Prize rigs (layered, animated prize pictures). The number is the old rig index. */
export type Rig = "clapper" | "ticketFan" | "tag" | "emptyBox" | "stack" | "ticket" | "tagBig" | "chest" | "starTicket" | "star" | "stars3" | "heap" | "jackpot";
export const rigScale: Record<Rig, number> = {
  clapper: 1.24, ticketFan: 1.16, tag: 1.2, emptyBox: 0.98, stack: 1.18, ticket: 1.22, tagBig: 1.24, chest: 0.98,
  starTicket: 1.22, star: 1.1, stars3: 1.08, heap: 1.02, jackpot: 1.12,
};

export type PrizeKind = "video" | "ticket" | "discount" | "empty" | "stars" | "chest";
/** One prize, as the server describes it, made into everything the game shows about it. */
/** `priceStars`: the videos' price in the shop in stars (the server's `price_stars`, 0 or missing: none); `priceCents` the
 *  same in dollars, shown only without a star price. */
export interface Prize { kind: PrizeKind; n: number; rarity: 0 | 1 | 2 | 3; name?: string; priceCents?: number; priceStars?: number }
export function prizeOf(p: { videos?: number; tries?: number; discount?: number; stars?: number; rarity?: number; name?: string; price_cents?: number; price_stars?: number }): Prize {
  const r = (x?: number) => Math.max(0, Math.min(3, x ?? 0)) as 0 | 1 | 2 | 3;
  if (p.videos) {
    const v = p.videos;
    return { kind: "video", n: v, rarity: v >= 10 ? 3 : v >= 5 ? 2 : v >= 2 ? 1 : 0, name: p.name, priceCents: p.price_cents, priceStars: p.price_stars || undefined };
  }
  if (p.tries) return { kind: "ticket", n: p.tries, rarity: p.rarity !== undefined ? r(p.rarity) : p.tries >= 3 ? 1 : 0 };
  if (p.discount) return { kind: "discount", n: p.discount, rarity: p.discount >= 50 ? 2 : 1 };
  if (p.stars) return { kind: "stars", n: p.stars, rarity: p.stars >= 100 ? 3 : p.stars >= 50 ? 2 : p.stars >= 10 ? 1 : 0 };
  return { kind: "empty", n: 0, rarity: 0 };
}
export function rigOf(p: Prize): Rig {
  switch (p.kind) {
    case "video": return p.n >= 10 ? "chest" : p.n >= 5 ? "stack" : "clapper";
    case "ticket": return p.n >= 3 ? "ticketFan" : "ticket";
    case "discount": return p.n >= 50 ? "tagBig" : "tag";
    case "stars": return p.n >= 100 ? "jackpot" : p.n >= 50 ? "heap" : p.n >= 10 ? "stars3" : "star";
    case "chest": return "chest";
    default: return "emptyBox";
  }
}
/** The number on the sector ("×3", "20%", "100"); none for an empty one. */
export function sectorLabel(p: Prize): { main: string; unit: string; unitFirst: boolean } | null {
  switch (p.kind) {
    case "video": case "ticket": case "chest": return { main: String(p.n), unit: "×", unitFirst: true };
    case "discount": return { main: String(p.n), unit: "%", unitFirst: false };
    case "stars": return { main: String(p.n), unit: "", unitFirst: false };
    default: return null;
  }
}
/** Win window tone by rarity; misses are "empty", discounts are always "legend" (red), as before. */
export function toneOf(p: Prize): RibbonTone {
  if (p.kind === "empty") return "empty";
  if (p.kind === "discount") return "legend";
  return (["common", "rare", "epic", "legend"] as const)[p.rarity];
}
/** Picture for lists (ticker, history, editor). */
export function iconOf(p: Prize): ArtName {
  switch (p.kind) {
    case "video": return p.n >= 10 ? "ic_vchest" : p.n >= 2 ? "ic_vstack" : "ic_video";
    case "ticket": return "ic_ticket";
    case "discount": return "ic_discount";
    case "stars": return "rb_star";
    default: return "ic_empty";
  }
}

/** Win show grades (old ds/shows.js GRADE) by rarity. */
export const grade = [
  { charge: 0, rays: 0.5, raysS: 0.6, flash: 0, rings: 1, coins: 8, confetti: 0, rain: 0, count: 0.45, shake: 0, salvo: 0, hold: 0 },
  { charge: 0, rays: 0.8, raysS: 0.86, flash: 0.2, rings: 1, coins: 22, confetti: 14, rain: 0, count: 0.9, shake: 3, salvo: 0, hold: 0.15 },
  { charge: 0.6, rays: 1, raysS: 1, flash: 0.34, rings: 2, coins: 38, confetti: 32, rain: 14, count: 1.5, shake: 5, salvo: 1, hold: 0.6 },
  { charge: 1.9, rays: 1, raysS: 1.2, flash: 0.75, rings: 4, coins: 80, confetti: 70, rain: 50, count: 2.6, shake: 12, salvo: 5, hold: 2 },
] as const;
export const raysArt: Record<RibbonTone, ArtName> = {
  legend: "winrays", common: "winrays", rare: "rays_rare", epic: "rays_epic", empty: "rays_common",
};

/** DOM text roles used by the Pixi labels that are not stickers. */
export const label: Record<string, { role: TypeRole; color: ColorName }> = {
  ticker: { role: "small", color: "violet1" },
  tickerPrize: { role: "small", color: "gold6" },
  caption: { role: "caption", color: "gold3" },
};
