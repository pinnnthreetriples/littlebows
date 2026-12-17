// The drawings of «Сапёр» as tables: which picture is which layer, where it lies on its master drawing (px of the drawing, not
// of the file in art/) and what it turns around. The scene (games/sapper/) knows the layers by these tables only: new
// drawings are new files in art/ and new numbers here, the code stays. The somersault takes any number of views.
import type { ArtName } from "../art";

/** a layer: its picture, its box [x, y, w, h] on the drawing, the point it turns around (without one: its middle) and what it
 *  is to the motion (a part without a name stays with the whole) */
export interface Layer { art: ArtName; at: readonly number[]; pivot?: readonly number[]; part?: LayerPart }
export type LayerPart = "top" | "band" | "trim" | "trimTop" | "ruby" | "flag" | "crown" | "tip";
/** a drawn view of the hat in the air: shown from this share of the flight; `mid`: the hat's middle on the drawing (shares
 *  of its size), `span`: how big the hat is drawn (the root of its area) — the views follow one path at one size by these two */
export interface View { art: ArtName; from: number; size: readonly number[]; mid: readonly number[]; span: number }

export const sapperArt = {
  /** stage px in one px of the hats' drawing: the hat is 102 px wide on the 390 px stage */
  k: 0.0876,
  /** the hat standing on its brim, back to front */
  up: {
    size: [1164, 1019], mid: [0.4845, 0.5254], span: 918.7,
    layers: [
      { art: "sp_u_brim_back", at: [72, 222, 997, 628] },
      { art: "sp_u_crown", at: [210, 223, 768, 626] },
      { art: "sp_u_top", at: [180, 3, 812, 318], part: "top" },
      { art: "sp_u_band", at: [256, 478, 675, 369], part: "band" },
      { art: "sp_u_brim_front", at: [46, 583, 1108, 432] },
      { art: "sp_u_gold", at: [3, 179, 1158, 837] },
      { art: "sp_u_f1", at: [187, 538, 91, 114], pivot: [258, 578], part: "flag" },
      { art: "sp_u_f2", at: [203, 566, 87, 142], pivot: [270, 606], part: "flag" },
      { art: "sp_u_f3", at: [269, 606, 89, 146], pivot: [316, 644], part: "flag" },
      { art: "sp_u_f4", at: [347, 643, 95, 155], pivot: [394, 678], part: "flag" },
      { art: "sp_u_f5", at: [621, 671, 111, 156], pivot: [676, 698], part: "flag" },
      { art: "sp_u_f6", at: [722, 643, 110, 155], pivot: [776, 675], part: "flag" },
      { art: "sp_u_f7", at: [824, 600, 89, 155], pivot: [860, 640], part: "flag" },
      { art: "sp_u_f8", at: [895, 566, 89, 136], pivot: [906, 610], part: "flag" },
      { art: "sp_u_trim", at: [253, 528, 656, 182], part: "trim" },
      { art: "sp_u_ruby", at: [428, 561, 209, 260], part: "ruby" },
    ],
  },
  /** the somersault's drawn views, in order; from `downFrom` of the flight on it is the overturned hat */
  flip: {
    downFrom: 0.64,
    views: [
      { art: "sp_flip1", from: 0.08, size: [1090, 1071], mid: [0.5649, 0.5258], span: 869.7 },
      { art: "sp_flip2", from: 0.18, size: [1074, 1129], mid: [0.531, 0.4962], span: 890.6 },
      { art: "sp_flip3", from: 0.28, size: [1146, 1222], mid: [0.4999, 0.5091], span: 969.7 },
      { art: "sp_flip4", from: 0.4, size: [1074, 1166], mid: [0.5375, 0.4834], span: 894.7 },
      { art: "sp_flip5", from: 0.52, size: [1066, 1126], mid: [0.536, 0.469], span: 886.4 },
    ],
  },
  /** the overturned hat, back to front: the prize comes up between the first `behind` layers and the rest; `mouth`: the
   *  middle of its opening */
  down: {
    size: [1198, 1123], mid: [0.4987, 0.4507], span: 954.2, behind: 3, mouth: [602, 301],
    layers: [
      { art: "sp_d_interior", at: [202, 110, 801, 351] },
      { art: "sp_d_felt_back", at: [40, 17, 1119, 295] },
      { art: "sp_d_gold_back", at: [4, 3, 1191, 300] },
      { art: "sp_d_crown", at: [243, 590, 713, 530], part: "crown" },
      { art: "sp_d_rim", at: [250, 929, 690, 188] },
      { art: "sp_d_band", at: [226, 558, 742, 437], part: "band" },
      { art: "sp_d_f1", at: [257, 630, 71, 124], pivot: [292, 667], part: "flag" },
      { art: "sp_d_f2", at: [315, 665, 98, 144], pivot: [363, 703], part: "flag" },
      { art: "sp_d_f3", at: [402, 702, 109, 144], pivot: [456, 726], part: "flag" },
      { art: "sp_d_f4", at: [675, 699, 113, 146], pivot: [731, 731], part: "flag" },
      { art: "sp_d_f5", at: [775, 669, 104, 140], pivot: [826, 702], part: "flag" },
      { art: "sp_d_f6", at: [868, 627, 68, 127], pivot: [900, 666], part: "flag" },
      { art: "sp_d_trim_top", at: [231, 579, 728, 75], part: "trimTop" },
      { art: "sp_d_trim_low", at: [234, 603, 711, 147], part: "trim" },
      { art: "sp_d_ruby", at: [502, 613, 189, 242], part: "ruby" },
      { art: "sp_d_felt_front", at: [3, 299, 1192, 371] },
      { art: "sp_d_gold_front", at: [5, 299, 1188, 371] },
    ],
    /** the soot over the whole hat after the blast */
    soot: "sp_d_soot",
  },
  podium: { art: "sp_podium", size: [1198, 819] },
  /** the bomb: `w` stage px wide; the fuse burns along `path` (from its root to its tip), its links go in the order of `links` */
  bomb: {
    size: [419, 532], w: 46,
    layers: [
      { art: "sp_bomb_body", at: [13, 87, 395, 445] },
      { art: "sp_bomb_belt", at: [0, 235, 419, 228] },
      { art: "sp_bomb_ruby", at: [122, 253, 178, 190] },
      { art: "sp_bomb_collar", at: [135, 87, 167, 93] },
      { art: "sp_bomb_fuse4", at: [163, 58, 109, 55] },
      { art: "sp_bomb_fuse3", at: [210, 9, 72, 73] },
      { art: "sp_bomb_fuse2", at: [264, 0, 75, 57] },
      { art: "sp_bomb_fuse1", at: [312, 8, 73, 65] },
    ],
    path: [[212, 104], [215, 78], [228, 50], [252, 28], [285, 16], [315, 17], [340, 32], [358, 52], [374, 46]],
    links: ["sp_bomb_fuse1", "sp_bomb_fuse2", "sp_bomb_fuse3", "sp_bomb_fuse4"],
    flame: { art: "sp_bomb_flame", w: 18 },
  },
  /** the wand, its grip `grip` px down the drawing (it turns around it), the star's middle `star` px down */
  wand: {
    k: 0.17, size: [124, 650], grip: 572, star: 41,
    layers: [
      { art: "sp_wand_base", at: [0, 512, 124, 138] },
      { art: "sp_wand_shaft", at: [0, 190, 124, 330] },
      { art: "sp_wand_tip", at: [0, 0, 124, 198], pivot: [62, 198], part: "tip" },
    ],
  },
  smoke: ["sp_smoke1", "sp_smoke2", "sp_smoke3", "sp_smoke4", "sp_smoke5"],
} as const satisfies {
  k: number; up: Drawing; flip: { downFrom: number; views: readonly View[] }; down: Drawing & { behind: number; mouth: readonly number[]; soot: ArtName };
  podium: { art: ArtName; size: readonly number[] };
  bomb: { size: readonly number[]; w: number; layers: readonly Layer[]; path: readonly (readonly number[])[]; links: readonly ArtName[]; flame: { art: ArtName; w: number } };
  wand: { k: number; size: readonly number[]; grip: number; star: number; layers: readonly Layer[] };
  smoke: readonly ArtName[];
};
interface Drawing { size: readonly number[]; mid: readonly number[]; span: number; layers: readonly Layer[] }
