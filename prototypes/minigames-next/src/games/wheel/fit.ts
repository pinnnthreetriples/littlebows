// Where a wheel stands in its game and how big it is: waiting for the player, and with the camera in while it turns. One sum for every
// wheel, from the part of the window it has: under the screen's rows the upright phone's stage (`WheelStage`), beside a panel the whole
// height of the game. Pure functions (tests/unit/home-fit.test.ts); the scene only moves the wheel between the two places.
import { stageIn, type Layout, type Rect } from "../../core/layout";
import { wheelLook } from "../../design/parts/wheel";

const B = wheelLook.beside;

/** The wheel's outline in its own units: the rim's radius, how far the pointer's crown stands over the rim and the stand's foot under it. */
export interface WheelShape { rim: number; crown: number; foot: number }
/** The stage the wheel is drawn for on an upright phone: its size, the wheel's middle on it (`x`, `y0` waiting, `y1` with the camera in)
 *  and its scale (`k0`, `k1`); `edge`: the least room between the waiting rim and the screen's sides */
export interface WheelStage { w: number; h: number; x: number; y0: number; y1: number; k0: number; k1: number; edge?: number }
/** the wheel's middle on the screen and its scale */
export interface Stand { x: number; y: number; k: number }
export interface WheelFit {
  /** waiting (z = 0), and with the camera in (z = 1) */
  idle: Stand;
  near: Stand;
  /** the size of what goes with the wheel (its light, the shake, the room round it a finger may miss by): 1 on a 390 px wide phone */
  u: number;
}

/** `game`: the part of the window the game has (core/layout.ts `areas`). */
export function wheelFit(l: Layout, game: Rect, W: WheelShape, S: WheelStage): WheelFit {
  if (l.arrange === "stack") {
    const { x, y, s } = stageIn(l.zone, S.w, S.h), side = S.edge === undefined ? Infinity : (l.zone.w / 2 - S.edge) / W.rim;
    const at = (py: number, k: number): Stand => ({ x: x + S.x * s, y: y + py * s, k });
    return { idle: at(S.y0, Math.min(S.k0 * s, side)), near: at(S.y1, S.k1 * s), u: s };
  }
  // whole between the game's top and bottom with its pointer; in a low window the stand's foot goes under the window's edge, and the
  // wheel gets that room
  const foot = W.foot * (l.heightClass === "low" ? B.footLow : 1), up = W.rim + W.crown;
  const k = Math.min(game.w / 2 / W.rim, game.h / (up + W.rim + foot)), idle: Stand = { x: game.x + game.w / 2, y: game.y + up * k, k };
  // the camera comes in under the same top line: the wheel's lower part goes under the window's edge as on a phone, its outer side may go
  // past the window's side, and the rim never comes to the panel
  const span = l.rtl ? l.width - game.x : game.x + game.w;
  const r = Math.max(k * W.rim, Math.min(B.near.tall * l.zone.h, B.near.wide * span)), near = r / W.rim;
  const x = l.rtl ? Math.max(idle.x, game.x + r) : Math.min(idle.x, game.x + game.w - r);
  return { idle, near: { x, y: game.y + up * near, k: near }, u: k / S.k0 };
}

/** The part of the window the turbo's salute has (px of the screen): the cannons stand in its bottom corners, the plaque hangs over the
 *  wheel's axis `mid`. */
export interface Show { x: number; w: number; h: number; mid: number }
/** Beside a panel the show ends where the game does; else it has the window. */
export function showFit(l: Layout, game: Rect, f: WheelFit): Show {
  if (l.arrange === "stack") return wholeShow(l);
  return { x: l.rtl ? game.x : 0, w: l.rtl ? l.width - game.x : game.x + game.w, h: l.height, mid: f.near.x };
}
/** the whole window, the wheel in its middle */
export const wholeShow = (l: Layout): Show => ({ x: 0, w: l.width, h: l.height, mid: l.width / 2 });
