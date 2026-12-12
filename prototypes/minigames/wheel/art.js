// Loads every picture and the font the wheel page needs, before anything is drawn (top-level await), and makes the prize rigs.
// `art` maps a file name without its extension to its image; a missing extra file is null.
import { DPR } from "../ds/env.js";
import { makeRigs } from "../ds/rigs.js";
import { COLORS } from "./config.js";

// a file that fails to arrive (busy device, dropped connection) is asked for again instead of leaving the screen empty.
// A picture is asked for as lossless WebP (the same pixels in about two thirds of the bytes); the PNG beside it is the second try.
const img = (src, n = 0) =>
  new Promise((ok, bad) => {
    const i = new Image(),
      file = n && src.endsWith(".webp") ? src.replace(/\.webp$/, ".png") : src;
    i.onload = () => ok(i);
    i.onerror = () => (n < 4 ? setTimeout(() => img(src, n + 1).then(ok, bad), 300 * (n + 1)) : bad(new Error(`art/${file}`)));
    i.src = `art/${file}${n ? `?r=${n}` : ""}`;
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
  "ch_crown",
  "lk_body",
  "lk_shackle",
  "lk_hole",
  "tk_body",
  "tk_arrow",
  "tk_star",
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
// what the first picture needs besides the sprites above: the parts the prize rigs and the wheel are made of and the confetti
const extra = [...PARTS.map((n) => `${n}.webp`), "c0.webp", "c1.webp", "c2.webp", "c3.webp", "c4.webp", "c5.webp"];
// what only the win window needs: the rays behind the prize and the big prize pictures. Fetched after the wheel is on the screen.
const LATE = ["winrays.jpg", "rays_common.jpg", "rays_rare.jpg", "rays_epic.jpg", "ic_vstack.webp", "ic_vchest.webp", "ic_emptybox.webp"];
export const art = {};
// a missing extra file is null; the sprites in `names` must all arrive or the page does not start
const put = (list, must) =>
  Promise.all(
    list.map((e) =>
      img(e).then(
        (i) => (art[e.split(".")[0]] = i),
        (er) => (must ? Promise.reject(er) : (art[e.split(".")[0]] = null)),
      ),
    ),
  );
// everything the first picture needs is asked for at once, not one file after another
await Promise.all([
  put(
    names.map((n) => `${n}.webp`),
    true,
  ),
  put(extra, false),
  font("900 40px Unbounded"),
]);
let later = null;
/** Starts fetching the win window's pictures (once) and says when they are all here. Call it after the first frame; the win window waits for it. */
export const late = () => (later ??= put(LATE, false));

export const rigs = makeRigs(art, DPR);
art.rigs = rigs;
