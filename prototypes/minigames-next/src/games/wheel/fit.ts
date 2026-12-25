// Where the wheel stands in its game and how big it is: waiting for the player, and with the camera in while it turns, from the part of the
// window it has. Under the screen's rows that is the upright phone's stage (`WheelStage`), beside a panel the whole height of the game.
// Pure functions (tests/unit/home-fit.test.ts, home-beside.test.ts); the scene only moves the wheel between the two places. The home's
// wheel stands by them; the secret room still has its own sum (scenes/room.ts).
import { stageIn, type Layout, type Rect } from "../../core/layout";
import { wheelLook } from "../../design/parts/wheel";

const B = wheelLook.beside;

/** The wheel's outline in its own units: the rim's radius, how far the pointer's crown stands over the rim and the stand's foot under it. */
export interface WheelShape { rim: number; crown: number; foot: number }
/** The stage the wheel is drawn for on an upright phone: its size, the wheel's middle on it (`x`, `y0` waiting, `y1` with the camera in)
 *  and its scale (`k0`, `k1`); `grow`: how much larger still the wheel gets just before it stops (a share of its size) */
export interface WheelStage { w: number; h: number; x: number; y0: number; y1: number; k0: number; k1: number; grow: number }
/** the wheel's middle on the screen and its scale */
export interface Stand { x: number; y: number; k: number }
export interface WheelFit {
  /** waiting (z = 0), and with the camera in (z = 1) */
  idle: Stand;
  near: Stand;
  /** the stand's foot, and what lies at it, is under the window's edge */
  cut: boolean;
  /** the size of what goes with the wheel (its light, the shake, the room round it a finger may miss by): 1 on a 390 px wide phone */
  u: number;
}

/** `game`: the part of the window the game has (core/layout.ts `areas`). */
export function wheelFit(l: Layout, game: Rect, W: WheelShape, S: WheelStage): WheelFit {
  if (l.arrange === "stack") {
    const { x, y, s } = stageIn(l.zone, S.w, S.h);
    const at = (py: number, k: number): Stand => ({ x: x + S.x * s, y: y + py * s, k: k * s });
    return { idle: at(S.y0, S.k0), near: at(S.y1, S.k1), cut: false, u: s };
  }
  // on one axis, waiting and near. Even as large as it grows before it stops the rim never comes to the panel (`gutter` away from the game's
  // part) nor to the safe zone's side (`margin` away)
  const x = game.x + game.w / 2, widest = (game.w / 2 + Math.min(l.margin, l.gutter)) / (1 + S.grow);
  // whole between the game's top and bottom with its pointer; in a low window the stand's foot goes under the window's edge, and the
  // wheel gets that room
  const foot = W.foot * (l.heightClass === "low" ? B.footLow : 1), up = W.rim + W.crown;
  const k = Math.min(Math.min(game.w / 2, widest) / W.rim, game.h / (up + W.rim + foot));
  // the camera comes in under the same top line, as near as the window's sides let it: the wheel's lower part goes under the window's edge
  // as on a phone
  const near = Math.max(k, Math.min(B.nearTall * l.zone.h, widest) / W.rim), at = (size: number): Stand => ({ x, y: game.y + up * size, k: size });
  const idle = at(k);
  return { idle, near: at(near), cut: idle.y + (W.rim + W.foot) * k > l.height, u: k / S.k0 };
}

/** The part of the window the turbo's salute has (px of the screen): the cannons stand in its bottom corners, the plaque hangs over the
 *  wheel's axis `mid`, under the safe `top`. */
export interface Show { x: number; w: number; h: number; mid: number; top: number }
/** Beside a panel the show ends where the game does; else it has the window. */
export function showFit(l: Layout, game: Rect): Show {
  if (l.arrange === "stack") return wholeShow(l);
  return { x: l.rtl ? game.x : 0, w: l.rtl ? l.width - game.x : game.x + game.w, h: l.height, mid: game.x + game.w / 2, top: l.safe.top };
}
/** the whole window, the wheel in its middle */
export const wholeShow = (l: Layout): Show => ({ x: 0, w: l.width, h: l.height, mid: l.width / 2, top: l.safe.top });
