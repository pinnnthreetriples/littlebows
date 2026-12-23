// What a day in a row gives: the gifts, their pictures and names, and where each of them lands. The window (streak.ts) and the flight
// (streakFlight.ts) both draw them.
import { Container, type Point } from "pixi.js";
import type { ArtName } from "../../design/art";
import { streakLook } from "../../design/parts/streak";
import { D2R } from "../../fx/curves";
import { pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./flows";
import { DAYS } from "./streakWeek";

const Y = streakLook;

/** What a day in a row gives. `n`: tries, keys, percent or stars */
export type GiftKind = "try" | "key" | "coupon" | "stars";
export interface Gift { kind: GiftKind; n: number }
const ROUND: readonly Gift[] = [
  { kind: "stars", n: 10 }, { kind: "stars", n: 15 }, { kind: "try", n: 1 }, { kind: "coupon", n: 25 }, { kind: "try", n: 1 }, { kind: "stars", n: 25 }, { kind: "key", n: 1 }, // not-look: the server's rule (streak.py ROUND)
];
/** the gift of the day `d` (from 1) */
export const giftOn = (d: number): Gift => ROUND[(d - 1) % DAYS];
const PICS = { try: "ic_ticket", key: "nt_key", coupon: "ic_coupon", stars: "rb_star" } as const satisfies Record<GiftKind, ArtName>;
/** the same pictures for the hero and the flight: the icons turn to mush so close to the eyes */
const LARGE = { try: "sk_ticket", key: "sk_key", coupon: "sk_coupon", stars: "sk_star" } as const satisfies Record<GiftKind, ArtName>;
export function giftPic(g: Gift, w: number): Container {
  const small = w < Y.icon, L = Y.gift[g.kind], p = !small && g.kind === "coupon" ? coupon(g.n, w * L.k) : pic((small ? PICS : LARGE)[g.kind], w * L.k);
  p.rotation = L.tilt * D2R;
  return p;
}
/** The coupon: the voucher with its bow, the percent in big letters on it. */
function coupon(n: number, w: number): Container {
  const C = Y.coupon, node = new Container({ label: "coupon" });
  const pct = new Sticker({ text: `\u2212${n}%`, role: "win", fit: C.pct.fit, bake: C.pct.bake });
  pct.position.set(C.pct.x, C.pct.y);
  node.addChild(pic("sk_coupon", C.w), pct);
  node.scale.set(w / C.w);
  return node;
}
export const giftName = (g: Gift): string => tk(`streak.gift.${g.kind}`, { n: g.n });
/** Where a gift lands: its place on the screen (the tries, the stars, the room's tab, the discount's plate), and what happens there. */
export interface Landing { at: (g: Gift) => Point; landed: (g: Gift) => void }
