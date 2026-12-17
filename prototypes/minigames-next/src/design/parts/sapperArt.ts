// The drawings of «Сапёр» as tables: which picture is which layer, where it lies on its master drawing (px of the drawing, not
// of the file in art/) and what it turns around. The scene (games/sapper/) knows the layers by these tables only: new
// drawings are new files in art/ and new numbers here, the code stays. The somersault takes any number of views.
import type { ArtName } from "../art";
import { fireSheet, flipSheet } from "./sapperSheets";

/** a layer: its picture, its box [x, y, w, h] on the drawing, the point it turns around (without one: its middle) and what it
 *  is to the motion (a part without a name stays with the whole) */
export interface Layer { art: ArtName; at: readonly number[]; pivot?: readonly number[]; part?: LayerPart }
export type LayerPart = "top" | "band" | "trim" | "trimTop" | "ruby" | "flag" | "bent" | "crown" | "tip" | "body" | "stick" | "arrow" | "number" | "cord" | "soot";
/** a frame of a drawn motion: its size and the point of it (shares of the size) that stays on the motion's way */
export interface Frame { art: ArtName; size: readonly number[]; mid: readonly number[] }
/** a drawn view of the hat in the air; `span`: how big the hat is drawn (the root of its area) — by `mid` and `span` the
 *  views follow one path at one size */
export interface View extends Frame { span: number }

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
  /** the somersault's drawn views, in order: any number of them (how fast they go by: sapperLook.flip.turn) */
  flip: flipSheet,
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
    /** after the blast: the soot over the hat, and the bent flags in place of the flags `flags` */
    soot: [
      { art: "sp_d_soot_low", at: [225, 558, 742, 547] },
      { art: "sp_d_soot", at: [11, 19, 1183, 825] },
    ],
    bent: {
      flags: [1, 2, 3, 4],
      layers: [
        { art: "sp_d_bent2", at: [312, 662, 150, 131], pivot: [364, 665] },
        { art: "sp_d_bent3", at: [399, 699, 169, 131], pivot: [456, 702] },
        { art: "sp_d_bent4", at: [678, 696, 183, 133], pivot: [732, 699] },
        { art: "sp_d_bent5", at: [778, 666, 183, 125], pivot: [827, 669] },
      ],
    },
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
  /** the ring of a nest */
  nest: "sp_nest",
  smoke: ["sp_smoke1", "sp_smoke2", "sp_smoke3", "sp_smoke4", "sp_smoke5", "sp_smoke6"],
  /** the blast's fire, frame after frame, and its two rings of light */
  fire: fireSheet, rings: ["sp_ring_thick", "sp_ring_thin"],
  /** the prizes that move by themselves as they come out (games/sapper/figure.ts): drawn as their flat icons, in layers */
  prizes: {
    clap: {
      /** the bar claps shut against the body: there it flashes */
      size: [617, 606], hit: [540, 190],
      layers: [
        { art: "sp_clap_body", at: [59, 158, 512, 398], pivot: [314, 556], part: "body" },
        { art: "sp_clap_stick", at: [91, 27, 453, 208], pivot: [150, 188], part: "stick" },
      ],
    },
    ticket: {
      size: [610, 610],
      layers: [
        { art: "sp_tix_body", at: [30, 48, 563, 488], part: "body" },
        { art: "sp_tix_arrow", at: [178, 167, 253, 253], pivot: [305, 290], part: "arrow" },
      ],
    },
    /** it swings on its cord: `hang` is where the cord is tied */
    tag: {
      size: [596, 618], hang: [462, -214],
      layers: [
        { art: "sp_tag_cord", at: [443, -214, 38, 296], part: "cord" },
        { art: "sp_tag_body", at: [49, 30, 463, 567], part: "body" },
        { art: "sp_tag_pct", at: [158, 240, 245, 261], part: "number" },
      ],
    },
    /** several videos: three clappers in a fan, back to front: their turn, and their place in shares of the icon */
    fan: { k: 0.614, foot: 0.432, items: [{ deg: -14, x: -0.185, y: 0.03 }, { deg: 14, x: 0.159, y: 0.03 }, { deg: 0, x: -0.013, y: -0.044 }], icon: "sp_vfan" },
  },
} as const satisfies {
  k: number; up: Drawing; flip: readonly View[]; down: Drawing & { behind: number; mouth: readonly number[]; soot: readonly Layer[]; bent: { flags: readonly number[]; layers: readonly Layer[] } };
  podium: { art: ArtName; size: readonly number[] };
  bomb: { size: readonly number[]; w: number; layers: readonly Layer[]; path: readonly (readonly number[])[]; links: readonly ArtName[]; flame: { art: ArtName; w: number } };
  wand: { k: number; size: readonly number[]; grip: number; star: number; layers: readonly Layer[] };
  nest: ArtName; smoke: readonly ArtName[]; fire: readonly Frame[]; rings: readonly ArtName[];
  prizes: { clap: Cut & { hit: readonly number[] }; ticket: Cut; tag: Cut & { hang: readonly number[] }; fan: { k: number; foot: number; items: readonly { deg: number; x: number; y: number }[]; icon: ArtName } };
};
/** a drawing in layers, and one that also stands on a hat's way through the air */
interface Cut { size: readonly number[]; layers: readonly Layer[] }
interface Drawing extends Cut { mid: readonly number[]; span: number }
