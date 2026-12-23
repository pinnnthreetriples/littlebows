// The player's own discount: the one his next purchase of videos gets, and the page's clock it runs out by.
import type { ServerOffer } from "../api";
import { unitOf } from "../offerUnit";

/** The discount the player's next purchase of videos gets, as the server chose it (game_discount_offer.offer_json): its
 * percent, its end on this page's clock (performance.now() in seconds) and what it is for (`scope`, "video": the regular
 * videos; null when the server did not say). One source for the home's plate and the «ЛИЧНАЯ СКИДКА» sheet. */
export interface Offer { pct: number; end: number; scope: string | null; unit: number | null;
  /** the bot's screen where the videos are bought ("" or none: not known) */
  url?: string }

let offer: Offer | null = null;
export const clock = (): number => performance.now() / 1000;
export const offerOf = (o: ServerOffer | null | undefined): Offer | null =>
  o && o.percent > 0 && o.left > 0 ? { pct: o.percent, end: clock() + o.left, scope: o.scope ?? null, unit: unitOf(o), url: o.videos_url } : null;
/** The discount while it lasts (null: none, or its time ran out). */
export const getOffer = (): Offer | null => (offer && offer.end > clock() ? { ...offer } : null);
export const setOffer = (o: Offer | null): void => void (offer = o);
/** Seconds to `end`, a moment of this page's clock. */
export const couponLeft = (end: number): number => Math.max(0, Math.ceil(end - clock()));
/** Seconds the discount has left (0: none). */
export const offerLeft = (o: Offer): number => Math.max(0, Math.ceil(o.end - clock()));
/** The demo's own copy of the server's rule (services/game_discount.py `best`): the bigger discount, of equal ones the one
 * that ends first. */
export const better = (a: Offer | null, b: Offer): Offer => (!a || b.pct > a.pct || (b.pct === a.pct && b.end < a.end) ? b : a);
