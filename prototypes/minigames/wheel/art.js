// Loads every picture and the font the wheel page needs, before anything is drawn (top-level await), and makes the prize rigs.
// `art` maps a file name without its extension to its image; a missing extra file is null.
import { DPR } from "../ds/env.js";
import { makeRigs } from "../ds/rigs.js";
import { COLORS } from "./config.js";

// a file that fails to arrive (busy device, dropped connection) is asked for again instead of leaving the screen empty
const img = (src, n = 0) =>
  new Promise((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => (n < 4 ? setTimeout(() => img(src, n + 1).then(ok, bad), 300 * (n + 1)) : bad(new Error(`art/${src}`)));
    i.src = `art/${src}${n ? `?r=${n}` : ""}`;
  });
const font = (f, n = 0) =>
  document.fonts.load(f, "ЖыAb1").catch(() => (n < 3 ? new Promise((r) => setTimeout(r, 300)).then(() => font(f, n + 1)) : null));

const names = [
  "rim",
  "bulb_off",
  "bulb_on",
  "fx_coin",
  "fx_star",
  "fx_glint",
  ...COLORS.map((c) => `sector_${c}`),
  ...["video", "ticket", "discount", "empty"].map((k) => `ic_${k}`),
];
const PARTS = [
  "pc_body",
  "pc_stick",
  "pc_play",
  "pc_spark",
  "pt_tag",
  "pt_ring",
  "pt_pct",
  "pt_coin",
  "ch_box",
  "ch_lid",
  "ch_heap",
  "ch_crown",
  "lk_body",
  "lk_shackle",
  "lk_hole",
  "tk_body",
  "tk_arrow",
  "tk_star",
  "tk_cross",
  "pp_frame",
  "pp_ruby",
  "pp_mount",
  "pp_crown",
  "hb_ring",
  "hb_ruby",
  "hb_sun",
  "hb_prong",
  "eb_box",
  "eb_lid",
  "eb_puff",
  "eb_moth",
  "st_base",
  "st_heap",
  "st_heap2",
  "st_coin",
  "tks_body",
  "rb_star",
];
const extra = [
  ...PARTS.map((n) => `${n}.png`),
  "ic_vstack.png",
  "ic_vchest.png",
  "ic_emptybox.png",
  "winrays.jpg",
  "rays_common.jpg",
  "rays_rare.jpg",
  "rays_epic.jpg",
  "c0.png",
  "c1.png",
  "c2.png",
  "c3.png",
  "c4.png",
  "c5.png",
];
export const [art] = await Promise.all([
  Promise.all(names.map((n) => img(`${n}.png`))).then((l) => Object.fromEntries(l.map((i, k) => [names[k], i]))),
  font("900 40px Unbounded"),
]);
for (const e of extra) art[e.split(".")[0]] = await img(e).catch(() => null);

export const rigs = makeRigs(art, DPR);
art.rigs = rigs;
