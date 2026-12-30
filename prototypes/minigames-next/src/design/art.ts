// Every picture of the game: its source file (in art/, the PNG master, never edited by the build; how to add one: docs/ASSETS.md), the bundle (scene) it loads with,
// and `max` = its longest side in CSS px at the biggest size it is ever shown (the game camera zoomed in included).
// The asset build (tools/build-assets.mjs) makes it 2× that (render resolution cap) and 1× for weak phones, packs
// small ones into 2048 atlases and writes the manifest. To change a prize picture: change `src` here and rebuild.
// `slice` = 9-slice insets in SOURCE pixels (left, top, right, bottom) for frames that stretch.
// `brand` = a picture of the UI drawn in the old violet: the build moves its violets to the brand (design/brand.ts).

export type Bundle = "core" | "wheel" | "turbo" | "home" | "win" | "streak" | "chest" | "room" | "portal" | "night" | "sapper" | "shop" | "reels" | "reelsTile" | "sale";
export interface ArtDef { src: string; bundle: Bundle; max: number; atlas?: boolean; slice?: [number, number, number, number]; srcW?: number; sheet?: string; brand?: boolean; silver?: boolean }

const a = (src: string, bundle: Bundle, max: number, extra: Partial<ArtDef> = {}): ArtDef => ({ src, bundle, max, atlas: true, ...extra });
const big = (src: string, bundle: Bundle, max: number): ArtDef => ({ src, bundle, max, atlas: false });
/** the drums of the reels, and the lights and numbers any spin may need: a sheet of their own */
const DRUMS = { sheet: "drums" };
/** the parts of the symbols that move by themselves, their smeared pictures: not beside the symbols, which stay on one page with the arch */
const ACTS = { sheet: "acts" };
/** the console, a page of its own: with the symbols beside it the two would not fit one */
const DESK = { sheet: "desk" };
/** 0-attempts demo mode: sculpted silver «ДЕМО» / curved «БЕЗ ПРИЗОВ» / smoky crystal + silver-graded frame copies */
const DEMO_SHEET = { sheet: "demo" };
const sil = (src: string, max: number): ArtDef => a(src, "reels", max, { ...DEMO_SHEET, silver: true });
/** the way from the reels to the red page (the wine curtain, the clapper and the cards in parts), the coupon's figures and plate: a sheet of their own, so that the reels stay on one page */
const STAGED = { sheet: "reveal" };
/** the crystal ball and the video cards, shared by the single and multiple wins */
const FILMED = { sheet: "film" };
/** the velvet of the shows, as big as the stage: alone, or it takes a second page */
const CLOTH = { sheet: "cloth" };
/** «Лови шестерёнки» and «Завод»: the jewelled gears, the clock's ring, the signs, the glove */
const GEARS = { sheet: "gears" };
/** the big win of «Барабаны»: its titles, numbers, plate, coin and light on a sheet of their own, with the gold letters: the other rare shows need these two (the letters on the discount's sheet took all of it to the graphics card for a video) */
const GRAND = { sheet: "grand" };
/** the three shows of a big win: the hat, the curtain, the light they stand in, the cards, the horses, the largest letters */
const SHOW = { sheet: "show" };
/** the sheets of «Барабаны» that no first spin waits for: they come when the reels already stand (core/later.ts) */
export const LATER_SHEETS = [STAGED.sheet, FILMED.sheet, CLOTH.sheet, GRAND.sheet, SHOW.sheet] as const;
/** What each rare show is drawn with besides the sheets any spin needs, by what the spin's answer calls it: it lies on the graphics card for that show alone (scenes/reels.ts `raise`).
 *  tests/bot/reels-memory.spec.ts plays them all: a picture that is missing here is sent in the middle of the show */
export const SHOW_ART = {
  sale: [STAGED.sheet],
  video: [STAGED.sheet, FILMED.sheet],
  videos: [FILMED.sheet, GRAND.sheet],
  big: [GRAND.sheet, SHOW.sheet, CLOTH.sheet],
  catch: [GRAND.sheet, CLOTH.sheet],
  coupon: [STAGED.sheet, GRAND.sheet],
} as const;

/** The frames that stretch: all the running game reads of this file's lists (`artDef`). The lists themselves are the build's, so the start's
 *  script leaves them out: whatever makes them is marked pure. */
const FRAMES = {
  bt_frame: { slice: [420, 0, 420, 0], srcW: 1000 },
  bt_rim: { slice: [138, 0, 138, 0], srcW: 795 },
  bt_glass: { slice: [109, 109, 109, 109], srcW: 737 },
  gl_gold: { slice: [109, 109, 109, 109], srcW: 737 },
  gl_pink: { slice: [109, 109, 109, 109], srcW: 737 },
  button2: { slice: [204, 204, 204, 204], srcW: 1000 },
  panel: { slice: [150, 150, 150, 150], srcW: 1100 },
  bt_pill: { slice: [346, 0, 346, 0], srcW: 2149 },
} satisfies Record<string, Pick<ArtDef, "slice" | "srcW">>;

export const art = /* @__PURE__ */ (() => ({
  // ---- core: shared by every scene (fx, frames, buttons, rig parts of prizes, icons) ----
  fx_glint: a("fx_glint.webp", "core", 90),
  fx_star: a("fx_star.webp", "core", 60),
  fx_coin: a("fx_coin.webp", "core", 60),
  c0: a("c0.webp", "core", 64), c1: a("c1.webp", "core", 64), c2: a("c2.webp", "core", 64),
  c3: a("c3.webp", "core", 64), c4: a("c4.webp", "core", 64), c5: a("c5.webp", "core", 64),
  bulb_on: a("bulb_on.webp", "core", 80),
  bulb_off: a("bulb_off.webp", "core", 80),
  rb_star: a("rb_star.webp", "core", 110),
  bt_on: a("bt_on.webp", "core", 48),
  bt_next: a("bt_next.webp", "core", 60),
  bt_back: a("bt_back.webp", "core", 60), // the discount plate's arrow button (made to match the close and plus buttons)
  bt_off: a("bt_off.webp", "core", 24),
  bt_frame: a("bt_frame.webp", "core", 360, FRAMES.bt_frame), // the button's gold frame with stars (tools/make-frames.mjs)
  bt_rim: a("bt_rim.webp", "core", 360, FRAMES.bt_rim), // the small buttons' thin gold rim (tools/make-rim.mjs)
  bt_glass: a("bt_glass.webp", "core", 320, FRAMES.bt_glass),
  gl_gold: a("gl_gold.webp", "core", 320, FRAMES.gl_gold),
  gl_pink: a("gl_pink.webp", "core", 320, FRAMES.gl_pink),
  button2: a("button2.webp", "core", 300, { ...FRAMES.button2, brand: true }),
  panel: a("panel.webp", "core", 300, { ...FRAMES.panel, brand: true }),
  cx_base: a("cx_base.webp", "core", 56, { brand: true }),
  cx_x: a("cx_x.webp", "core", 44),
  rd_green: a("rd_green.webp", "core", 100),
  tk_body: a("tk_body.webp", "core", 180),
  tk_star: a("tk_star.webp", "core", 50),
  tk_cross: a("tk_cross.webp", "core", 30),
  tk_arrow: a("tk_arrow.webp", "core", 80),
  tks_body: a("tks_body.webp", "core", 180, { brand: true }),
  ui_check: a("ui_check.webp", "core", 34),
  // the stopwatch at 36 px in «ЛИЧНАЯ СКИДКА»: 80 px of art came out soft and stepped there (owner 2026-12-17)
  sw_case: a("sw_case.webp", "core", 56),
  sw_btn: a("sw_btn.webp", "core", 16),
  sw_hand: a("sw_hand.webp", "core", 16),
  pt_tag: a("pt_tag.webp", "core", 130),
  pt_ring: a("pt_ring.webp", "core", 70),
  pt_pct: a("pt_pct.webp", "core", 70),
  pt_coin: a("pt_coin.webp", "core", 40),
  lk_body: a("lk_body.webp", "core", 40),
  lk_shackle: a("lk_shackle.webp", "core", 26),
  lk_hole: a("lk_hole.webp", "core", 16),
  st_coin: a("st_coin.webp", "core", 60),
  st_heap: a("st_heap.webp", "core", 260),
  st_heap2: a("st_heap2.webp", "core", 220),
  ch_crown: a("ch_crown.webp", "core", 60),
  ch_box: a("ch_box.webp", "core", 200),
  ch_lid: a("ch_lid.webp", "core", 200),
  ch_front: a("ch_front.webp", "core", 200),
  ch_heap: a("ch_heap.webp", "core", 200),
  pc_body: a("pc_body.webp", "core", 190),
  pc_stick: a("pc_stick.webp", "core", 190),
  pc_play: a("pc_play.webp", "core", 60),
  pc_spark: a("pc_spark.webp", "core", 80),
  eb_box: a("eb_box.webp", "core", 180),
  eb_lid: a("eb_lid.webp", "core", 170),
  eb_puff: a("eb_puff.webp", "core", 110),
  eb_moth: a("eb_moth.webp", "core", 100),
  hd_hand: a("hd_hand.webp", "core", 70),
  hd_cuff: a("hd_cuff.webp", "core", 66, { brand: true }),
  // ---- the wheel (home hero, the game, the night room) ----
  sector_pink: a("sector_pink.webp", "wheel", 430),
  sector_cyan: a("sector_cyan.webp", "wheel", 430),
  sector_amber: a("sector_amber.webp", "wheel", 430),
  sector_violet: a("sector_violet.webp", "wheel", 430),
  sector_green: a("sector_green.webp", "wheel", 430),
  sector_blue: a("sector_blue.webp", "wheel", 430),
  rim: a("rim.webp", "wheel", 540),
  hb_sun: a("hb_sun.webp", "wheel", 300),
  hb_ring: a("hb_ring.webp", "wheel", 232),
  hb_ruby: a("hb_ruby.webp", "wheel", 160),
  hb_prong: a("hb_prong.webp", "wheel", 184),
  pp_frame: a("pp_frame.webp", "wheel", 110),
  pp_ruby: a("pp_ruby.webp", "wheel", 72),
  pp_mount: a("pp_mount.webp", "wheel", 104),
  pp_crown: a("pp_crown.webp", "wheel", 48),
  // the turbo (carnival salute, 2026-12-14): the button's layers, the big word's plaque and wing, the confetti cannon,
  // the firework streak. A bundle of their own: nobody sees them before the first spin, so the start does not wait for them (the
  // home asks for them right after it, scenes/home.ts), and they are on the GPU only around a turbo
  tb_frame: a("tb_frame.webp", "turbo", 346), // the turbo button in layers (tools/make-turbo.py)
  tb_glass: a("tb_glass.webp", "turbo", 224),
  tb_glitter: a("tb_glitter.webp", "turbo", 320),
  tb_shine: a("tb_shine.webp", "turbo", 224),
  tb_front: a("tb_front.webp", "turbo", 50),
  tb_shard: a("tb_shard.webp", "turbo", 64),
  tb_disc: a("tb_disc.webp", "turbo", 80),
  tb_bolt: a("tb_bolt.webp", "turbo", 80),
  tb_bulb: a("tb_bulb.webp", "turbo", 14),
  tb_ruby: a("tb_ruby.webp", "turbo", 11),
  tb_gem: a("tb_gem.webp", "turbo", 24),
  tb_arc1: a("tb_arc1.webp", "turbo", 220),
  tb_arc2: a("tb_arc2.webp", "turbo", 220),
  tb_arc3: a("tb_arc3.webp", "turbo", 220),
  tb_plate: a("tb_plate.webp", "turbo", 370),
  tb_wing: a("tb_wing.webp", "turbo", 130),
  tb_cannon: a("tb_cannon.webp", "turbo", 150),
  fx_streak: a("fx_streak.webp", "turbo", 90),
  st_base: a("st_base.webp", "core", 560), // with the other stand parts: in "wheel" it alone put that 14 MiB atlas on the GPU
  // ---- home ----
  // the backdrop (the midnight-blue big top): the far tent and its frame (poles, valance, ring band; a keyed PNG of the far
  // picture's size, laid on it), and a soft white glow that code tints and adds; sizes are the home's memory budget
  bg_far: big("bg_far.jpg", "home", 640),
  bg_frame: big("bg_frame.png", "home", 640),
  // the discount's page (games/chest/saleBack.ts), a bundle of its own: the hall with its balconies, one curtain (the right one is it mirrored). ChatGPT, 2026-12-26
  sale_hall: big("sale_hall.png", "sale", 923), sale_drape: big("sale_drape.png", "sale", 640), sale_sign: big("sale_sign.png", "sale", 344), sale_podium: big("sale_podium.png", "sale", 400),
  bg_curtain: big("bg_curtain.jpg", "home", 640), // the home's closed curtain (tools/polish/bg-key-stage.py)
  bg_portal: big("bg_portal.png", "home", 640), // the home's gold portal, pillars and stage, keyed
  bg_glow: a("bg_glow.png", "home", 64),
  mines_sq: big("mines_sq.jpg", "home", 270), // the hats of «Сапёр», composed by tools/polish/sapper-tile.py; its tile alone in the row shows it this big
  // ---- win window ----
  winrays: big("winrays.jpg", "win", 360),
  rays_common: big("rays_common.jpg", "win", 360),
  rays_rare: big("rays_rare.jpg", "win", 360),
  rays_epic: { ...big("rays_epic.jpg", "win", 360), brand: true },
  ic_video: a("ic_video.webp", "core", 130),
  ic_vstack: a("ic_vstack.webp", "core", 130),
  ic_vchest: a("ic_vchest.webp", "core", 130),
  ic_ticket: a("ic_ticket.webp", "core", 130),
  // the shop of tries: the pouch and the box its middle packs come in (the night wheel's prizes, small here; a bundle of their own, the
  // night's sheet is the biggest of the game): screens/sheets/shopArt.ts
  sh_pouch: a("pz_pouch.webp", "shop", 90), sh_pouch_front: a("pz_pouch_front.webp", "shop", 82),
  sh_box: a("pz_box.webp", "shop", 100), sh_box_front: a("pz_box_front.webp", "shop", 100),
  // «ДНИ ПОДРЯД» (ChatGPT; a bundle of their own, fetched on the home, on the card only for the gift's window and flight: screens/sheets/streak.ts):
  // the gifts at the size they come at the eyes (up to 390 css px: the icons of 110-130 px and their masters of 610 px turned to mush there)
  sk_ticket: a("sk_ticket.webp", "streak", 390),
  sk_key: a("nt_key_xl.webp", "streak", 400),
  sk_coupon: a("sk_coupon.webp", "streak", 400),
  sk_star: a("sk_star.webp", "streak", 290),
  sk_streak: a("fx_streak.webp", "win", 90), // the streaks of the salvos over the windows: the turbo takes its own sheet off the card after every spin
  // the coupon of 24 hours (ChatGPT): a voucher, while the red tag is the discount of the sale's chests
  ic_coupon: a("ic_coupon.webp", "core", 130),
  ic_crypto: a("ic_crypto.webp", "win", 120), // the crypto coin of the pay window (ChatGPT, keyed from green; in the style of the star and the key)
  ic_discount: a("ic_discount.webp", "core", 130),
  ic_empty: a("ic_empty.webp", "core", 130),
  rb_band: a("rb_band.webp", "core", 340),
  rb_band_common: a("rb_band_common.webp", "win", 340),
  rb_band_rare: a("rb_band_rare.webp", "win", 340),
  rb_band_epic: a("rb_band_epic.webp", "win", 340, { brand: true }),
  rb_band_empty: a("rb_band_empty.webp", "win", 340, { brand: true }),
  rb_tail_l: a("rb_tail_l.webp", "core", 90),
  rb_tail_r: a("rb_tail_r.webp", "core", 90),
  rb_tail_l_common: a("rb_tail_l_common.webp", "win", 90),
  rb_tail_r_common: a("rb_tail_r_common.webp", "win", 90),
  rb_tail_l_rare: a("rb_tail_l_rare.webp", "win", 90),
  rb_tail_r_rare: a("rb_tail_r_rare.webp", "win", 90),
  rb_tail_l_epic: a("rb_tail_l_epic.webp", "win", 90, { brand: true }),
  rb_tail_r_epic: a("rb_tail_r_epic.webp", "win", 90, { brand: true }),
  rb_tail_l_empty: a("rb_tail_l_empty.webp", "win", 90, { brand: true }),
  rb_tail_r_empty: a("rb_tail_r_empty.webp", "win", 90, { brand: true }),
  // ---- the deck's carnival stage (games/chest/scenery.ts), its choice buttons, key counter and envelope ----
  sc_arch: a("sc_arch.webp", "chest", 210), // the left half; the right half is the same picture mirrored
  sc_crown: a("pp_crown.webp", "chest", 90), // the wheel's crown picture at the stage size (the wheel's own is 48)
  sc_curtain: a("sc_curtain.webp", "chest", 410),
  sc_spot_lamp: a("sc_spot_lamp.webp", "chest", 90), // the spotlight in two parts: the lamp, which turns on its bolt,
  sc_spot_mount: a("sc_spot_mount.webp", "chest", 72), // and its clamp on a piece of rail, which holds still
  sc_beam: a("boot_beam.webp", "chest", 128), // the stage's spotlights' beam
  sc_chain: a("sc_chain.webp", "chest", 80),
  sc_podium: a("sc_podium.webp", "chest", 350),
  bt_rim_box: a("bt_rim_box.webp", "chest", 200), // the gold frame of ПРОДАТЬ / ОСТАВИТЬ (tools/make-frames.mjs)
  bt_choice_violet: a("bt_choice_violet.webp", "chest", 180),
  bt_choice_blue: a("bt_choice_blue.webp", "chest", 180),
  bt_medal: a("bt_medal.webp", "chest", 100),
  bt_pill: a("bt_pill.webp", "chest", 130, FRAMES.bt_pill),
  env_back: a("env_back.webp", "chest", 210),
  env_front: a("env_front.webp", "chest", 210),
  env_flap_open: a("env_flap_open.webp", "chest", 210),
  env_flap_closed: a("env_flap_closed.webp", "chest", 210),
  env_seal: a("env_seal.webp", "chest", 140),
  // ---- secret room ----
  // the night: its sky (variant A, with the podium), the clouds over the floor (docs/ROOM-NIGHT.md)
  nb_bg: big("nb_bg.jpg", "room", 675),
  nb_cloud: a("nb_cloud.webp", "room", 340),
  // ---- night: the secret room's wheel and stand (wheelLook.night), loaded by the room itself, never by the home (whose
  // door needs the room bundle); the sector glass and the rim only go into the baked disc and rim, the rest are live
  // parts. Its numbers and prizes are the day wheel's
  nw_sector_rose: a("nw_sector_rose.webp", "night", 430),
  nw_sector_teal: a("nw_sector_teal.webp", "night", 430),
  nw_sector_amber: a("nw_sector_amber.webp", "night", 430),
  nw_sector_violet: a("nw_sector_violet.webp", "night", 430),
  nw_sector_emerald: a("nw_sector_emerald.webp", "night", 430),
  nw_sector_indigo: a("nw_sector_indigo.webp", "night", 430),
  nw_divider: a("nw_divider.webp", "night", 400),
  nw_const_a: a("nw_const_a.webp", "night", 160),
  nw_const_b: a("nw_const_b.webp", "night", 160),
  nw_dust: a("nw_dust.webp", "night", 160),
  nw_rim: big("nw_rim.webp", "night", 500), // only drawn into the baked rim (~960 px at most): 1000 px is enough
  nw_bulb_off: a("nw_bulb_off.webp", "night", 60),
  nw_bulb_on: a("nw_bulb_on.webp", "night", 60),
  nw_bulb_halo: a("nw_bulb_halo.webp", "night", 270),
  nw_hub_sun: a("nw_hub_sun.webp", "night", 310),
  nw_hub_ring: a("nw_hub_ring.webp", "night", 240),
  nw_hub_gem: a("nw_hub_gem.webp", "night", 170),
  nw_hub_prong: a("nw_hub_prong.webp", "night", 62),
  nw_pointer_crown: a("nw_pointer_crown.webp", "night", 50),
  nw_pointer_frame: a("nw_pointer_frame.webp", "night", 115),
  nw_pointer_gem: a("nw_pointer_gem.webp", "night", 75),
  nw_pointer_mount: a("nw_pointer_mount.webp", "night", 105),
  nw_star_big: a("nw_star_big.webp", "night", 110),
  nw_cuff: a("nw_cuff.webp", "night", 66),
  // the night stand under the wheel (its lamps are drawn in), its heaps and coin
  nb_stand: a("nb_stand.webp", "night", 520),
  nb_heap: a("nb_heap.webp", "night", 260),
  nb_heap_gem: a("nb_heap_gem.webp", "night", 220),
  nb_coin: a("nb_coin.webp", "night", 60),
  // drawn up to 110 px (the sale's burst, the summary's medal): kept that big, or it came out blurred (owner 2026-12-18)
  nt_key: a("nt_key.webp", "core", 120),
  nt_key_gem: a("nt_key_gem.webp", "core", 60),
  nt_key_xl: a("nt_key_xl.webp", "room", 400),
  nt_key_gem_xl: a("nt_key_gem_xl.webp", "room", 400),
  // the same key in parts, one canvas (tools/make-key.py): the bow with the collar (its sockets empty), the shaft with the bit, the ruby; the stone is nt_key_gem_xl
  key_head: a("key_head.webp", "room", 400),
  key_stem: a("key_stem.webp", "room", 400),
  key_ruby: a("key_ruby.webp", "room", 400),
  // ---- portal: the way into the secret room and back (fx/portal.ts) and the door of the home's night slide; fetched on the home, put on the GPU at the tap ----
  dr2_frame: a("dr2_frame.webp", "portal", 380),
  dr2_leaf: a("dr2_leaf.webp", "portal", 330),
  dr2_leaf_side: a("dr2_leaf_side.webp", "portal", 330),
  dr2_lock_ring: a("dr2_lock_ring.webp", "portal", 90),
  dr2_lock_star: a("dr2_lock_star.webp", "portal", 80),
  dr2_key_bow: a("dr2_key_bow.webp", "portal", 110),
  // the stones lit from inside: the round ones of the frame and the lock, the faceted one at the arch's crown
  dr2_ruby_on: a("dr2_ruby_on.webp", "portal", 40),
  dr2_crown_on: a("dr2_crown_on.webp", "portal", 70),
  pt_burst: a("pt_burst.webp", "portal", 260),
  pt_flare: a("pt_flare.webp", "portal", 420),
  pt_shaft: a("pt_shaft.webp", "portal", 300),
  pt_nebula: a("pt_nebula.webp", "portal", 360),
  pt_streak: a("pt_streak.webp", "portal", 200),
  pt_mist: a("pt_mist.webp", "portal", 300),
  // ---- «Сапёр» (scenes/sapper.ts): the hats «Шатёр» in layers (a standing one, the drawn views of its somersault, an overturned
  // one), their podium, the wand, the bomb, the blast and its smoke. Where a layer lies on its drawing: design/parts/sapperArt.ts.
  // To change the drawings swap the files in art/ and that table. The bundle is loaded on the way in and taken off on the way out ----
  sp_u_brim_back: a("sp_u_brim_back.webp", "sapper", 105), sp_u_crown: a("sp_u_crown.webp", "sapper", 81), sp_u_top: a("sp_u_top.webp", "sapper", 86), sp_u_band: a("sp_u_band.webp", "sapper", 71),
  sp_u_brim_front: a("sp_u_brim_front.webp", "sapper", 117), sp_u_gold: a("sp_u_gold.webp", "sapper", 122), sp_u_f1: a("sp_u_f1.webp", "sapper", 12), sp_u_f2: a("sp_u_f2.webp", "sapper", 15),
  sp_u_f3: a("sp_u_f3.webp", "sapper", 16), sp_u_f4: a("sp_u_f4.webp", "sapper", 17), sp_u_f5: a("sp_u_f5.webp", "sapper", 17), sp_u_f6: a("sp_u_f6.webp", "sapper", 17),
  sp_u_f7: a("sp_u_f7.webp", "sapper", 17), sp_u_f8: a("sp_u_f8.webp", "sapper", 15), sp_u_trim: a("sp_u_trim.webp", "sapper", 69), sp_u_ruby: a("sp_u_ruby.webp", "sapper", 28),
  sp_d_interior: a("sp_d_interior.webp", "sapper", 85), sp_d_felt_back: a("sp_d_felt_back.webp", "sapper", 118), sp_d_gold_back: a("sp_d_gold_back.webp", "sapper", 126), sp_d_crown: a("sp_d_crown.webp", "sapper", 75),
  sp_d_rim: a("sp_d_rim.webp", "sapper", 73), sp_d_band: a("sp_d_band.webp", "sapper", 78), sp_d_f1: a("sp_d_f1.webp", "sapper", 14), sp_d_f2: a("sp_d_f2.webp", "sapper", 16),
  sp_d_f3: a("sp_d_f3.webp", "sapper", 16), sp_d_f4: a("sp_d_f4.webp", "sapper", 16), sp_d_f5: a("sp_d_f5.webp", "sapper", 15), sp_d_f6: a("sp_d_f6.webp", "sapper", 14),
  sp_d_trim_top: a("sp_d_trim_top.webp", "sapper", 77), sp_d_trim_low: a("sp_d_trim_low.webp", "sapper", 75), sp_d_ruby: a("sp_d_ruby.webp", "sapper", 26), sp_d_felt_front: a("sp_d_felt_front.webp", "sapper", 126),
  sp_d_gold_front: a("sp_d_gold_front.webp", "sapper", 125),
  sp_d_soot: a("sp_d_soot.webp", "sapper", 110), sp_d_soot_low: a("sp_d_soot_low.webp", "sapper", 70),
  sp_d_bent2: a("sp_d_bent2.webp", "sapper", 12), sp_d_bent3: a("sp_d_bent3.webp", "sapper", 13), sp_d_bent4: a("sp_d_bent4.webp", "sapper", 14), sp_d_bent5: a("sp_d_bent5.webp", "sapper", 14),
  // sapper sheets: the frames of the somersault and of the fire (tools/polish/sapper-sheets.py)
  sp_flip01: a("sp_flip01.webp", "sapper", 101), sp_flip02: a("sp_flip02.webp", "sapper", 101), sp_flip03: a("sp_flip03.webp", "sapper", 98), sp_flip04: a("sp_flip04.webp", "sapper", 97),
  sp_flip05: a("sp_flip05.webp", "sapper", 96), sp_flip06: a("sp_flip06.webp", "sapper", 96), sp_flip07: a("sp_flip07.webp", "sapper", 96), sp_flip08: a("sp_flip08.webp", "sapper", 96),
  sp_flip09: a("sp_flip09.webp", "sapper", 96), sp_flip10: a("sp_flip10.webp", "sapper", 98), sp_flip11: a("sp_flip11.webp", "sapper", 99), sp_flip12: a("sp_flip12.webp", "sapper", 95),
  sp_flip13: a("sp_flip13.webp", "sapper", 96), sp_flip14: a("sp_flip14.webp", "sapper", 98), sp_flip15: a("sp_flip15.webp", "sapper", 101), sp_flip16: a("sp_flip16.webp", "sapper", 106),
  sp_flip17: a("sp_flip17.webp", "sapper", 105), sp_flip18: a("sp_flip18.webp", "sapper", 101), sp_flip19: a("sp_flip19.webp", "sapper", 100), sp_flip20: a("sp_flip20.webp", "sapper", 100),
  sp_flip21: a("sp_flip21.webp", "sapper", 97), sp_flip22: a("sp_flip22.webp", "sapper", 96), sp_flip23: a("sp_flip23.webp", "sapper", 97), sp_flip24: a("sp_flip24.webp", "sapper", 99),
  sp_flip25: a("sp_flip25.webp", "sapper", 100), sp_flip26: a("sp_flip26.webp", "sapper", 101), sp_flip27: a("sp_flip27.webp", "sapper", 102), sp_flip28: a("sp_flip28.webp", "sapper", 103),
  sp_flip29: a("sp_flip29.webp", "sapper", 102), sp_flip30: a("sp_flip30.webp", "sapper", 102), sp_flip31: a("sp_flip31.webp", "sapper", 100), sp_flip32: a("sp_flip32.webp", "sapper", 99),
  sp_flip33: a("sp_flip33.webp", "sapper", 99), sp_flip34: a("sp_flip34.webp", "sapper", 105), sp_fire01: a("sp_fire01.webp", "sapper", 68), sp_fire02: a("sp_fire02.webp", "sapper", 84),
  sp_fire03: a("sp_fire03.webp", "sapper", 124), sp_fire04: a("sp_fire04.webp", "sapper", 170), sp_fire05: a("sp_fire05.webp", "sapper", 186), sp_fire06: a("sp_fire06.webp", "sapper", 211),
  sp_fire07: a("sp_fire07.webp", "sapper", 212), sp_fire08: a("sp_fire08.webp", "sapper", 206), sp_fire09: a("sp_fire09.webp", "sapper", 194), sp_fire10: a("sp_fire10.webp", "sapper", 164),
  sp_fire11: a("sp_fire11.webp", "sapper", 156), sp_fire12: a("sp_fire12.webp", "sapper", 144),
  // end of the sapper sheets
  sp_clap_body: a("sp_clap_body.webp", "sapper", 104), sp_clap_stick: a("sp_clap_stick.webp", "sapper", 92), sp_vfan: a("sp_vfan.webp", "sapper", 64),
  sp_tix_body: a("sp_tix_body.webp", "sapper", 114), sp_tix_arrow: a("sp_tix_arrow.webp", "sapper", 52), sp_tag_body: a("sp_tag_body.webp", "sapper", 114), sp_tag_pct: a("sp_tag_pct.webp", "sapper", 53), sp_tag_cord: a("sp_tag_cord.webp", "sapper", 60),
  sp_nest: a("hb_ring.webp", "sapper", 64), // the wheel's gold ring, small: the wheel's own sheet stays off the GPU here
  sp_podium: a("sp_podium.webp", "sapper", 120),
  sp_beam: a("boot_beam.webp", "sapper", 128), // the game's one spotlight (parts/spotlight.ts), for the field's life (parts/sapperLife.ts)
  sp_bomb_body: a("sp_bomb_body.webp", "sapper", 68), sp_bomb_belt: a("sp_bomb_belt.webp", "sapper", 64), sp_bomb_ruby: a("sp_bomb_ruby.webp", "sapper", 29), sp_bomb_collar: a("sp_bomb_collar.webp", "sapper", 26),
  sp_bomb_fuse4: a("sp_bomb_fuse4.webp", "sapper", 17), sp_bomb_fuse3: a("sp_bomb_fuse3.webp", "sapper", 12), sp_bomb_fuse2: a("sp_bomb_fuse2.webp", "sapper", 12), sp_bomb_fuse1: a("sp_bomb_fuse1.webp", "sapper", 12),
  sp_bomb_flame: a("sp_bomb_flame.webp", "sapper", 34), sp_wand_tip: a("sp_wand_tip.webp", "sapper", 42), sp_wand_shaft: a("sp_wand_shaft.webp", "sapper", 68), sp_wand_base: a("sp_wand_base.webp", "sapper", 30),
  sp_ring_thick: a("sp_ring_thick.webp", "sapper", 120), sp_ring_thin: a("sp_ring_thin.webp", "sapper", 120),
  sp_spark1: a("sp_spark1.webp", "sapper", 16), sp_spark2: a("sp_spark2.webp", "sapper", 12), sp_spark3: a("sp_spark3.webp", "sapper", 14), sp_spark4: a("sp_spark4.webp", "sapper", 16),
  sp_ribbon1: a("sp_ribbon1.webp", "sapper", 20), sp_ribbon2: a("sp_ribbon2.webp", "sapper", 20), sp_ribbon3: a("sp_ribbon3.webp", "sapper", 20), sp_ribbon4: a("sp_ribbon4.webp", "sapper", 20),
  sp_smoke1: a("sp_smoke1.webp", "sapper", 110), sp_smoke2: a("sp_smoke2.webp", "sapper", 110), sp_smoke3: a("sp_smoke3.webp", "sapper", 110), sp_smoke4: a("sp_smoke4.webp", "sapper", 110), sp_smoke5: a("sp_smoke5.webp", "sapper", 110), sp_smoke6: a("sp_smoke6.webp", "sapper", 90),
}) satisfies Record<string, ArtDef>)();

/** The pictures of «Барабаны». Only the asset build reads this list. */
export const reelsArt = /* @__PURE__ */ (() => ({
  // ---- «Барабаны» (scenes/reels.ts): the arch with the counter, the console, the eight symbols (`_b`: smeared, for the reels at speed), the velvet and the pieces of a preview. How big each stands on the 1170-wide stage: design/parts/reels.ts `size`.
  // Loaded on the way in, taken off on the way out; not in the start's list of pictures (tools/asset-list.ts LAZY) ----
  // the theatre's dark top behind the arch, its left half, and the same cloth under the arch's lamps (games/reels/sky.ts)
  rl_sky: a("rl_sky.png", "reels", 221, DRUMS), rl_sky_lit: a("rl_sky_lit.png", "reels", 195, DRUMS),
  rl_cell: a("rl_cell.png", "reels", 40), rl_cell_glass: a("rl_cell_glass.png", "reels", 40), rl_nought: a("rl_nought.png", "reels", 34), rl_axle: a("rl_axle.png", "reels", 44),
  // the parts of the arch with «WIN» (tools/make-arch.py; games/reels/archRig.ts); the capsules under the clockwork's words, a bulb that is out
  rl_ar_band: a("rl_ar_band.png", "reels", 585), rl_ar_shade: a("rl_ar_shade.png", "reels", 146), rl_ar_cloth: a("rl_ar_cloth.png", "reels", 217), rl_ar_plate: a("rl_ar_plate.png", "reels", 379.5), rl_ar_board: a("rl_ar_board.png", "reels", 193), rl_ar_swag: a("rl_ar_swag.png", "reels", 150.5), rl_ar_wing: a("rl_ar_wing.png", "reels", 149), rl_ar_palm: a("rl_ar_palm.png", "reels", 47), rl_ar_side: a("rl_ar_side.png", "reels", 83.5), rl_ar_crown: a("rl_ar_crown.png", "reels", 56.5), rl_ar_crest: a("rl_ar_crest.png", "reels", 71.5), rl_ar_ruby: a("rl_ar_ruby.png", "reels", 43.5), rl_ar_shade_front: a("rl_ar_shade_front.png", "reels", 33), rl_ar_win: a("rl_ar_win.png", "reels", 150.5), rl_ar_lit: a("rl_ar_lit.png", "reels", 187.5),
  rl_cp_one: a("rl_cp_one.png", "reels", 233, DESK), rl_cp_two: a("rl_cp_two.png", "reels", 267, DESK), rl_dk_dark: a("rl_dk_dark.png", "reels", 30, DESK),
  // the columns between the drums (tools/home_theatre.py): a link of the shaft, the stone at a row's joint, the capital, the base
  rl_col: a("rl_col.png", "reels", 42), rl_col_joint: a("rl_col_joint.png", "reels", 23), rl_col_cap: a("rl_col_cap.png", "reels", 29), rl_col_base: a("rl_col_base.png", "reels", 26),
  rl_dw: a("rl_dw.png", "reels", 518),
  rl_shade: a("rl_shade.png", "reels", 47), rl_glow: a("rl_glow.png", "reels", 64), rl_base: a("rl_base.png", "reels", 300, DESK),
  // the parts of the console that move (tools/make-console.py; games/reels/deskRig.ts)
  rl_dk_arch: a("rl_dk_arch.png", "reels", 585, DESK), rl_dk_foot: a("rl_dk_foot.png", "reels", 585, DESK), rl_dk_ring: a("rl_dk_ring.png", "reels", 170, DESK), rl_dk_num: a("rl_dk_num.png", "reels", 190, DESK), rl_dk_drape: a("rl_dk_drape.png", "reels", 165, DESK),
  rl_dk_shade: a("rl_dk_shade.png", "reels", 125, DESK), rl_dk_shade2: a("rl_dk_shade2.png", "reels", 80, DESK), rl_dk_gear_a: a("rl_dk_gear_a.png", "reels", 86, DESK), rl_dk_gear_b: a("rl_dk_gear_b.png", "reels", 44, DESK), rl_dk_gear_c: a("rl_dk_gear_c.png", "reels", 27, DESK),
  rl_dk_seat_top: a("rl_dk_seat_top.png", "reels", 172, DESK), rl_dk_seat_bet: a("rl_dk_seat_bet.png", "reels", 189, DESK), rl_dk_seat_key: a("rl_dk_seat_key.png", "reels", 93, DESK), rl_dk_scallop: a("rl_dk_scallop.png", "reels", 30, DESK), rl_dk_tassel: a("rl_dk_tassel.png", "reels", 19, DESK),
  rl_dk_orn: a("rl_dk_orn.png", "reels", 20, DESK), rl_dk_rosette: a("rl_dk_rosette.png", "reels", 20, DESK), rl_dk_star: a("rl_dk_star.png", "reels", 20, DESK), rl_dk_star_back: a("rl_dk_star_back.png", "reels", 8, DESK), rl_dk_scroll: a("rl_dk_scroll.png", "reels", 72, DESK),
  rl_dk_loz: a("rl_dk_loz.png", "reels", 41, DESK), rl_dk_stone: a("rl_dk_stone.png", "reels", 17, DESK), rl_dk_bulb: a("rl_dk_bulb.png", "reels", 30, DESK), rl_dk_ruby: a("rl_dk_ruby.png", "reels", 13, DESK), rl_dk_rope: a("rl_dk_rope.png", "reels", 14, DESK),
  rl_dk_bead: a("rl_dk_bead.png", "reels", 8, DESK), rl_dk_petal: a("rl_dk_petal.png", "reels", 34, DESK), rl_dk_leaf: a("rl_dk_leaf.png", "reels", 24, DESK),
  // the console (tools/make-desk.py, make-ruby.py): the ruby, its fire, what flashes on it as the light goes round; the signs in the stone
  rl_gem: a("rl_gem.png", "reels", 135, DESK), rl_gem_hot: a("rl_gem_hot.png", "reels", 70, DESK), rl_gem_a: a("rl_gem_a.png", "reels", 100, DESK), rl_gem_b: a("rl_gem_b.png", "reels", 100, DESK), rl_gem_c: a("rl_gem_c.png", "reels", 100, DESK),
  rl_arrow: a("rl_arrow.png", "reels", 90, DESK), rl_stop: a("rl_stop.png", "reels", 74, DESK), rl_stop_in: a("rl_stop_in.png", "reels", 38, DESK),
  rl_star: a("rl_star.png", "reels", 72), rl_ticket: a("rl_ticket.png", "reels", 50, DESK), rl_btn_minus: a("rl_btn_minus.png", "reels", 36, DESK), rl_btn_plus: a("rl_btn_plus.png", "reels", 36, DESK), rl_cap_l: a("rl_cap_l.png", "reels", 135, DESK), rl_cap_b: a("rl_cap_b.png", "reels", 150, DESK), rl_cap_s: a("rl_cap_s.png", "reels", 73, DESK),
  rl_cap_on: a("rl_cap_on.png", "reels", 73, DESK), rl_i_minus: a("rl_i_minus.png", "reels", 22, DESK), rl_i_plus: a("rl_i_plus.png", "reels", 22, DESK), rl_i_play: a("rl_i_play.png", "reels", 17, DESK),
  rl_i_fast: a("rl_i_fast.png", "reels", 29, DESK), rl_i_auto: a("rl_i_auto.png", "reels", 39, DESK), rl_dl: a("rl_dl.png", "reels", 320, DESK),
  // the words of «Завод» (tools/make-words.py): shown for a moment and on the move, so a little under their full sharpness
  rl_ww_hint: a("rl_ww_hint.png", "reels", 394, DESK), rl_ww_more: a("rl_ww_more.png", "reels", 275, DESK), rl_ww_go: a("rl_ww_go.png", "reels", 381, DESK), rl_fw_w0: a("rl_fw_w0.png", "reels", 368, DESK), rl_fw_h0: a("rl_fw_h0.png", "reels", 45, DESK), rl_fw_w1: a("rl_fw_w1.png", "reels", 334, DESK), rl_fw_h1: a("rl_fw_h1.png", "reels", 43, DESK), rl_ww_lasts: a("rl_ww_lasts.png", "reels", 418, DESK),
  rl_s_hat: a("rl_s_hat.png", "reels", 151), rl_s_hat_b: a("rl_s_hat_b.png", "reels", 113, ACTS),
  rl_s_seven: a("rl_s_seven.png", "reels", 166), rl_s_seven_b: a("rl_s_seven_b.png", "reels", 114, ACTS),
  rl_s_cards: a("rl_s_cards.png", "reels", 181), rl_s_cards_b: a("rl_s_cards_b.png", "reels", 120, ACTS),
  rl_s_orb: a("rl_s_orb.png", "reels", 172), rl_s_orb_b: a("rl_s_orb_b.png", "reels", 116, ACTS),
  rl_s_horse: a("rl_s_horse.png", "reels", 155), rl_s_horse_b: a("rl_s_horse_b.png", "reels", 116, ACTS),
  rl_s_watch: a("rl_s_watch.png", "reels", 198), rl_s_watch_b: a("rl_s_watch_b.png", "reels", 120, ACTS),
  rl_s_heart: a("rl_s_heart.png", "reels", 197), rl_s_heart_b: a("rl_s_heart_b.png", "reels", 120, ACTS),
  rl_s_jester: a("rl_s_jester.png", "reels", 196), rl_s_jester_b: a("rl_s_jester_b.png", "reels", 120, ACTS),
  // the parts of them that move (games/reels/rig.ts), in a sheet of their own; all of these: tools/make-symbols.py
  rl_p_hat_mouth: a("rl_p_hat_mouth.png", "reels", 154, ACTS), rl_p_hat_front: a("rl_p_hat_front.png", "reels", 154, ACTS),
  rl_p_seven_gear: a("rl_p_seven_gear.png", "reels", 29, ACTS),
  rl_p_cards_back: a("rl_p_cards_back.png", "reels", 150, ACTS), rl_p_cards_star: a("rl_p_cards_star.png", "reels", 167, ACTS),
  rl_p_orb_ball: a("rl_p_orb_ball.png", "reels", 119, ACTS), rl_p_orb_whirl: a("rl_p_orb_whirl.png", "reels", 82, ACTS), rl_p_orb_gloss: a("rl_p_orb_gloss.png", "reels", 65, ACTS), rl_p_orb_stand: a("rl_p_orb_stand.png", "reels", 149, ACTS),
  rl_p_horse_pole: a("rl_p_horse_pole.png", "reels", 155, ACTS), rl_p_horse_body: a("rl_p_horse_body.png", "reels", 151, ACTS),
  rl_p_watch_case: a("rl_p_watch_case.png", "reels", 197, ACTS), rl_p_watch_short: a("rl_p_watch_short.png", "reels", 39, ACTS), rl_p_watch_long: a("rl_p_watch_long.png", "reels", 60, ACTS), rl_p_watch_lid: a("rl_p_watch_lid.png", "reels", 60, ACTS),
  rl_p_heart_key: a("rl_p_heart_key.png", "reels", 69, ACTS), rl_p_heart_body: a("rl_p_heart_body.png", "reels", 159, ACTS), rl_p_heart_gear: a("rl_p_heart_gear.png", "reels", 63, ACTS), rl_p_heart_plate: a("rl_p_heart_plate.png", "reels", 41, ACTS), rl_p_heart_flash: a("rl_p_heart_flash.png", "reels", 48, ACTS),
  rl_p_jester_head: a("rl_p_jester_head.png", "reels", 168, ACTS), rl_p_jester_ruff: a("rl_p_jester_ruff.png", "reels", 150, ACTS), rl_p_jester_lid_left: a("rl_p_jester_lid_left.png", "reels", 34, ACTS), rl_p_jester_lid_right: a("rl_p_jester_lid_right.png", "reels", 33, ACTS),
  rl_p_jester_bell_left: a("rl_p_jester_bell_left.png", "reels", 33, ACTS), rl_p_jester_bell_right: a("rl_p_jester_bell_right.png", "reels", 33, ACTS), rl_p_jester_bell_top: a("rl_p_jester_bell_top.png", "reels", 31, ACTS),
  rl_gear_g: a("rl_gear_g.png", "reels", 44), rl_gear_c: a("rl_gear_c.png", "reels", 19),
  rl_velvet: a("rl_velvet.png", "reels", 600, CLOTH), rl_smoke: a("rl_smoke.png", "reels", 110),
  rl_sc_cap: a("rl_sc_cap.png", "reels", 310, STAGED), // the coupon's violet capsule (tools/make-marquee.py)
  rl_sc_btn2: a("rl_sc_btn2.png", "reels", 170, DRUMS),
  rl_wa_rings: big("rl_wa_rings.png", "reels", 1024), // the rings of the clockwork behind the watch, unrolled (tools/make-works.py)
  // three alike that give a video or a discount: the violet clapper, a small fan of cards with «%», «−25 %» in gold
  rl_video: a("rl_video.png", "reels", 130), rl_tag: a("rl_tag.png", "reels", 234, STAGED), rl_tag_minus: a("rl_tag_minus.png", "reels", 66, STAGED), rl_tag_pct: a("rl_tag_pct.png", "reels", 126, STAGED),
  // the way to the red page (tools/make-way.py): one half of its curtain, the clapper of a video in two and its triangle; the cards of a discount's fan (tools/make-symbols.py)
  rl_wine: a("rl_wine.png", "reels", 440, STAGED), rl_clap_low: a("rl_clap_low.png", "reels", 100, STAGED), rl_clap_bar: a("rl_clap_bar.png", "reels", 92, STAGED), rl_clap_play: a("rl_clap_play.png", "reels", 44, STAGED),
  rl_cf_star: a("rl_cf_star.png", "reels", 84, STAGED), rl_cf_back: a("rl_cf_back.png", "reels", 82, STAGED), rl_cf_moon: a("rl_cf_moon.png", "reels", 86, STAGED), rl_cf_gear: a("rl_cf_gear.png", "reels", 86, STAGED),
  // the gold letters
  rl_abc: a("rl_abc.png", "reels", 378, GRAND),
  rl_tag_d0: a("rl_tag_d0.png", "reels", 104, STAGED), rl_tag_d1: a("rl_tag_d1.png", "reels", 104, STAGED), rl_tag_d2: a("rl_tag_d2.png", "reels", 104, STAGED), rl_tag_d3: a("rl_tag_d3.png", "reels", 104, STAGED), rl_tag_d4: a("rl_tag_d4.png", "reels", 104, STAGED),
  rl_tag_d5: a("rl_tag_d5.png", "reels", 104, STAGED), rl_tag_d6: a("rl_tag_d6.png", "reels", 104, STAGED), rl_tag_d7: a("rl_tag_d7.png", "reels", 104, STAGED), rl_tag_d8: a("rl_tag_d8.png", "reels", 104, STAGED), rl_tag_d9: a("rl_tag_d9.png", "reels", 104, STAGED),
  // the drums (design/parts/reelsField.ts): the cloth of a cell, the bar between two rows, the ruby crest, what each symbol throws on them, in a sheet of their own
  rl_dr_v: a("rl_dr_v.png", "reels", 180, DRUMS), rl_dr_i: a("rl_dr_i.png", "reels", 180, DRUMS), rl_dr_r: a("rl_dr_r.png", "reels", 180, DRUMS), rl_paper_v: a("rl_paper_v.png", "reels", 60, DRUMS), rl_paper_i: a("rl_paper_i.png", "reels", 60, DRUMS),
  rl_row_v: a("rl_row_v.png", "reels", 130, DRUMS), rl_row_i: a("rl_row_i.png", "reels", 130, DRUMS), rl_crest: a("rl_crest.png", "reels", 84, DRUMS),
  rl_dr_light: a("rl_dr_light.png", "reels", 192, DRUMS), rl_top_sh: a("rl_top_sh.png", "reels", 146, DRUMS), // the light on a drum, what the arch throws under itself
  rl_twinkle: a("rl_twinkle.png", "reels", 60, DRUMS), rl_haze: a("rl_haze.png", "reels", 110, DRUMS),
  rl_sh_hat: a("rl_sh_hat.png", "reels", 50, DRUMS), rl_lit_hat: a("rl_lit_hat.png", "reels", 93, DRUMS),
  rl_sh_seven: a("rl_sh_seven.png", "reels", 50, DRUMS), rl_lit_seven: a("rl_lit_seven.png", "reels", 100, DRUMS),
  rl_sh_cards: a("rl_sh_cards.png", "reels", 50, DRUMS), rl_lit_cards: a("rl_lit_cards.png", "reels", 98, DRUMS),
  rl_sh_orb: a("rl_sh_orb.png", "reels", 50, DRUMS), rl_lit_orb: a("rl_lit_orb.png", "reels", 104, DRUMS),
  rl_sh_horse: a("rl_sh_horse.png", "reels", 50, DRUMS), rl_lit_horse: a("rl_lit_horse.png", "reels", 95, DRUMS),
  rl_sh_watch: a("rl_sh_watch.png", "reels", 50, DRUMS), rl_lit_watch: a("rl_lit_watch.png", "reels", 106, DRUMS),
  rl_sh_heart: a("rl_sh_heart.png", "reels", 50, DRUMS), rl_lit_heart: a("rl_lit_heart.png", "reels", 106, DRUMS),
  rl_sh_jester: a("rl_sh_jester.png", "reels", 50, DRUMS), rl_lit_jester: a("rl_lit_jester.png", "reels", 105, DRUMS),
  rl_go_sky: a("rl_go_sky.png", "reels", 170, FILMED), rl_go_glass: a("rl_go_glass.png", "reels", 170, FILMED), // the crystal ball a video is born from (tools/make-gala.py)
  rl_fm_video: a("rl_fm_video.png", "reels", 260, FILMED),
  rl_fm_streak: a("rl_fm_streak.png", "reels", 170, DRUMS),
  rl_cd_star: a("rl_cd_star.png", "reels", 96, DRUMS), rl_cd_back: a("rl_cd_back.png", "reels", 96, DRUMS), // the cards that fly in the magic of the launch (tools/make-symbols.py)
  rl_gv_a: a("rl_gv_a.png", "reels", 160, DRUMS), rl_gv_b: a("rl_gv_b.png", "reels", 160, DRUMS), // the glove before and after it snaps its fingers (tools/make-glove.py, make-crisp.py)
  rl_vd_burst: a("rl_vd_burst.png", "reels", 220, DRUMS),
  // a win on the lines: the frame of a winning place, a small heart, a bit of paper
  // «ПОПЫТКА», «ПОПЫТКИ», «ПОПЫТОК» (tools/make-words.py)
  rl_w_try0: a("rl_w_try0.png", "reels", 300, DRUMS), rl_w_try1: a("rl_w_try1.png", "reels", 297, DRUMS), rl_w_try2: a("rl_w_try2.png", "reels", 299, DRUMS),
  rl_w_cool: a("rl_w_cool.png", "reels", 307, DRUMS), rl_w_frame: a("rl_w_frame.png", "reels", 150), rl_w_love: a("rl_w_love.png", "reels", 31), rl_w_bit: a("rl_w_bit.png", "reels", 24),
  rl_tn_top: a("rl_tn_top.png", "reels", 118), rl_tn_low: a("rl_tn_low.png", "reels", 118), rl_tn_side: a("rl_tn_side.png", "reels", 122), // the frame of a wait: its top, its foot, a piece of its sides
  // the big win (games/reels/big/): the titles and the night in their shape (tools/make-show.py), ten numbers (tools/make-sum.py), the crown, the velvet and the scroll (tools/make-big.py); a coin turned in eight steps from its face to its edge; rays, a shock
  rl_bw_t0: a("rl_bw_t0.png", "reels", 350, SHOW), rl_bw_t1a: a("rl_bw_t1a.png", "reels", 180, GRAND), rl_bw_t1b: a("rl_bw_t1b.png", "reels", 179, GRAND), rl_bw_t1c: a("rl_bw_t1c.png", "reels", 270, GRAND), rl_bw_crown: a("rl_bw_crown.png", "reels", 122, GRAND),
  rl_bw_h0: a("rl_bw_h0.png", "reels", 50, GRAND), rl_bw_h1a: a("rl_bw_h1a.png", "reels", 40, GRAND), rl_bw_h1b: a("rl_bw_h1b.png", "reels", 40, GRAND), rl_bw_h1c: a("rl_bw_h1c.png", "reels", 48, GRAND),
  // its three shows: «СУПЕР» «ПРИЗ!», the light each stands in (blades of a fan), half of the curtain, the hat, three cards, a horse of the carousel, a coin and a card out of focus
  rl_bw_t2a: a("rl_bw_t2a.png", "reels", 369, SHOW), rl_bw_t2b: a("rl_bw_t2b.png", "reels", 331, SHOW), rl_bw_h2a: a("rl_bw_h2a.png", "reels", 49, SHOW), rl_bw_h2b: a("rl_bw_h2b.png", "reels", 46, SHOW),
  rl_bw_f0: a("rl_bw_f0.png", "reels", 128, SHOW), rl_bw_f1: a("rl_bw_f1.png", "reels", 128, SHOW), rl_bw_f2: a("rl_bw_f2.png", "reels", 128, SHOW), rl_bw_hat: a("rl_bw_hat.png", "reels", 213, SHOW),
  rl_bw_k0: a("rl_bw_k0.png", "reels", 90, SHOW), rl_bw_k1: a("rl_bw_k1.png", "reels", 90, SHOW), rl_bw_k2: a("rl_bw_k2.png", "reels", 90, SHOW), rl_bw_horse: a("rl_bw_horse.png", "reels", 140, SHOW),
  // the magician's hand before the snap and after it; the tent's curtain in its corners
  rl_bw_g0: a("rl_bw_g0.png", "reels", 210, SHOW), rl_bw_g1: a("rl_bw_g1.png", "reels", 210, SHOW), rl_bw_drape: a("rl_bw_drape.png", "reels", 195, SHOW),
  rl_bw_n0: a("rl_bw_n0.png", "reels", 42, SHOW), rl_bw_n1: a("rl_bw_n1.png", "reels", 48, SHOW),
  rl_bw_d0: a("rl_bw_d0.png", "reels", 92, DRUMS), rl_bw_d1: a("rl_bw_d1.png", "reels", 92, DRUMS), rl_bw_d2: a("rl_bw_d2.png", "reels", 92, DRUMS), rl_bw_d3: a("rl_bw_d3.png", "reels", 92, DRUMS), rl_bw_d4: a("rl_bw_d4.png", "reels", 92, DRUMS),
  rl_bw_d5: a("rl_bw_d5.png", "reels", 92, DRUMS), rl_bw_d6: a("rl_bw_d6.png", "reels", 92, DRUMS), rl_bw_d7: a("rl_bw_d7.png", "reels", 92, DRUMS), rl_bw_d8: a("rl_bw_d8.png", "reels", 92, DRUMS), rl_bw_d9: a("rl_bw_d9.png", "reels", 92, DRUMS),
  // behind them their soft shadow, white (it takes its colour in the game); one that runs too fast to be read (tools/make-sum.py)
  rl_bw_b0: a("rl_bw_b0.png", "reels", 64, DRUMS), rl_bw_b1: a("rl_bw_b1.png", "reels", 64, DRUMS), rl_bw_b2: a("rl_bw_b2.png", "reels", 64, DRUMS), rl_bw_b3: a("rl_bw_b3.png", "reels", 64, DRUMS), rl_bw_b4: a("rl_bw_b4.png", "reels", 64, DRUMS), rl_bw_b5: a("rl_bw_b5.png", "reels", 64, DRUMS), rl_bw_b6: a("rl_bw_b6.png", "reels", 64, DRUMS), rl_bw_b7: a("rl_bw_b7.png", "reels", 64, DRUMS), rl_bw_b8: a("rl_bw_b8.png", "reels", 64, DRUMS), rl_bw_b9: a("rl_bw_b9.png", "reels", 64, DRUMS), rl_bw_sm: a("rl_bw_sm.png", "reels", 40, DRUMS),

  rl_bw_c0: a("rl_bw_c0.png", "reels", 60, GRAND), rl_bw_c1: a("rl_bw_c1.png", "reels", 60, GRAND), rl_bw_c2: a("rl_bw_c2.png", "reels", 60, GRAND), rl_bw_c3: a("rl_bw_c3.png", "reels", 60, GRAND), rl_bw_c4: a("rl_bw_c4.png", "reels", 60, GRAND), rl_bw_c5: a("rl_bw_c5.png", "reels", 60, GRAND), rl_bw_c6: a("rl_bw_c6.png", "reels", 60, GRAND), rl_bw_c7: a("rl_bw_c7.png", "reels", 60, GRAND),
  rl_bw_rays: a("rl_bw_rays.png", "reels", 180, DRUMS), rl_bw_hoop: a("rl_bw_hoop.png", "reels", 84, DRUMS), rl_bw_star: a("rl_bw_star.png", "reels", 59, DRUMS), rl_bw_ticket: a("rl_bw_ticket.png", "reels", 118, DRUMS),
  // a won coupon (tools/make-coupon.py; games/reels/coupon.ts): the voucher, the three pieces of it, its upper half from behind, its seal
  rl_cu_body: a("rl_cu_body.png", "reels", 360, GRAND), rl_cu_a: a("rl_cu_a.png", "reels", 120, GRAND), rl_cu_b: a("rl_cu_b.png", "reels", 120, GRAND), rl_cu_c: a("rl_cu_c.png", "reels", 120, GRAND), rl_cu_back: a("rl_cu_back.png", "reels", 240, GRAND), rl_cu_seal: a("rl_cu_seal.png", "reels", 118, GRAND),
  // «Лови шестерёнки» (games/reels/gears/): the crowned gear, the gears' gold side, the glove, the signs beside the big win's numbers
  rl_ct_gear1: a("rl_ct_gear1.png", "reels", 128, GEARS),
  rl_ct_plus: a("rl_ct_plus.png", "reels", 76, DRUMS), rl_ct_pct: a("rl_ct_pct.png", "reels", 92, GEARS), rl_ct_glove: a("rl_ct_glove.png", "reels", 104, GEARS),
  rl_ct_w0: a("rl_ct_w0.png", "reels", 266, GEARS), rl_ct_h0: a("rl_ct_h0.png", "reels", 45, GEARS), rl_ct_w1: a("rl_ct_w1.png", "reels", 374, GEARS), rl_ct_h1: a("rl_ct_h1.png", "reels", 46, GEARS), rl_ct_w2: a("rl_ct_w2.png", "reels", 364, GEARS), rl_ct_h2: a("rl_ct_h2.png", "reels", 45, GEARS), rl_ct_w3: a("rl_ct_w3.png", "reels", 334, GEARS), rl_ct_h3: a("rl_ct_h3.png", "reels", 46, GEARS), rl_ct_w4: a("rl_ct_w4.png", "reels", 362, GEARS), rl_ct_h4: a("rl_ct_h4.png", "reels", 45, GEARS), rl_ct_w5: a("rl_ct_w5.png", "reels", 371, GEARS), rl_ct_h5: a("rl_ct_h5.png", "reels", 46, GEARS), // its words on the stage, the light in their shape (tools/make-words.py)
  // the clockwork in pieces (tools/make-parts.py): quarters of the toothed rim, of its side and of the dial, the enamel, the stone, the crown, a screw, a leaf of the shutter
  rl_pt_rim: a("rl_pt_rim.png", "reels", 80, GEARS), rl_pt_side: a("rl_pt_side.png", "reels", 60, GEARS), rl_pt_band: a("rl_pt_band.png", "reels", 75, GEARS), rl_pt_ring1: a("rl_pt_ring1.png", "reels", 75, GEARS), rl_pt_hub: a("rl_pt_hub.png", "reels", 64, GEARS),
  rl_pt_crown: a("rl_pt_crown.png", "reels", 36, GEARS), rl_pt_screw: a("rl_pt_screw.png", "reels", 22, GEARS), rl_pt_dial: a("rl_pt_dial.png", "reels", 170, GEARS), rl_pt_blade: a("rl_pt_blade.png", "reels", 90, GEARS),
  rl_wd_gear: a("rl_wd_gear.png", "reels", 160, GEARS), // of «Лови шестерёнки»: white enamel, honey stones
  // the antique watch of «Тапай, заводи» in its parts (tools/cut-watch.py; its case in three by tools/make-rim.py: a quarter of the rim unrolled, neck, bow): crown, dial and its burning numerals, movement, hands, chain; the light of its speed
  rl_wa_rope: a("rl_wa_rope.png", "reels", 560, GEARS), rl_wa_neck: a("rl_wa_neck.png", "reels", 270, GEARS), rl_wa_bow: a("rl_wa_bow.png", "reels", 310, GEARS), rl_wa_dial: a("rl_wa_dial.png", "reels", 250, GEARS), rl_wa_plate: a("rl_wa_plate.png", "reels", 126, GEARS), rl_wa_gear0: a("rl_wa_gear0.png", "reels", 80, GEARS), rl_wa_gear1: a("rl_wa_gear1.png", "reels", 52, GEARS), rl_wa_gear2: a("rl_wa_gear2.png", "reels", 36, GEARS), rl_wa_balance: a("rl_wa_balance.png", "reels", 44, GEARS), rl_wa_spring: a("rl_wa_spring.png", "reels", 48, GEARS),
  rl_wa_star: a("rl_wa_star.png", "reels", 75, GEARS), rl_wa_moon: a("rl_wa_moon.png", "reels", 75, GEARS), rl_wa_cog: a("rl_wa_cog.png", "reels", 75, GEARS), rl_wa_ruby: a("rl_wa_ruby.png", "reels", 75, GEARS),
  rl_wa_loz: a("rl_wa_loz.png", "reels", 75, GEARS), rl_wa_shard: a("rl_wa_shard.png", "reels", 90, GEARS), rl_wa_half: a("rl_wa_half.png", "reels", 90, GEARS), rl_wa_screw: a("rl_wa_screw.png", "reels", 75, GEARS), rl_wa_coil: a("rl_wa_coil.png", "reels", 80, GEARS),
  rl_wa_minute: a("rl_wa_minute.png", "reels", 128, GEARS), rl_wa_hour: a("rl_wa_hour.png", "reels", 92, GEARS), rl_wa_hub: a("rl_wa_hub.png", "reels", 21, GEARS), rl_wa_chain: a("rl_wa_chain.png", "reels", 240, GEARS), rl_wa_crown: a("rl_wa_crown.png", "reels", 78, GEARS),
  rl_wa_n1: a("rl_wa_n1.png", "reels", 58, GEARS), rl_wa_n2: a("rl_wa_n2.png", "reels", 58, GEARS), rl_wa_n3: a("rl_wa_n3.png", "reels", 58, GEARS), rl_wa_n4: a("rl_wa_n4.png", "reels", 58, GEARS), rl_wa_n5: a("rl_wa_n5.png", "reels", 58, GEARS), rl_wa_n6: a("rl_wa_n6.png", "reels", 58, GEARS), rl_wa_n7: a("rl_wa_n7.png", "reels", 58, GEARS), rl_wa_n8: a("rl_wa_n8.png", "reels", 58, GEARS), rl_wa_n9: a("rl_wa_n9.png", "reels", 58, GEARS), rl_wa_n10: a("rl_wa_n10.png", "reels", 58, GEARS), rl_wa_n11: a("rl_wa_n11.png", "reels", 58, GEARS), rl_wa_n12: a("rl_wa_n12.png", "reels", 58, GEARS),
  rl_wa_fan1: a("rl_wa_fan1.png", "reels", 84, GEARS), rl_wa_sweep: a("rl_wa_sweep.png", "reels", 110, GEARS), rl_wa_disc: a("rl_wa_disc.png", "reels", 110, GEARS), rl_wa_rim: a("rl_wa_rim.png", "reels", 140, GEARS),
  rl_wd_dim: a("rl_wd_dim.png", "reels", 13, GEARS), // a lamp of the gears' gauge
  // ---- 0-attempts demo mode (tools/make-demo.py + build-time silver grading in design/demoSilver.ts) ----
  rl_ar_demo: a("rl_ar_demo.png", "reels", 150.5, DEMO_SHEET),
  rl_dk_demo_arch: a("rl_dk_demo_arch.png", "reels", 246, DEMO_SHEET),
  rl_gem_demo: a("rl_gem_demo.png", "reels", 135, DEMO_SHEET),
  rl_arrow_demo: a("rl_arrow_demo.png", "reels", 90, DEMO_SHEET),
  rl_help_d: a("rl_help_d.png", "reels", 56, DEMO_SHEET),
  rl_axle_d: sil("rl_axle.png", 44), rl_gear_g_d: sil("rl_gear_g.png", 44), rl_gear_c_d: sil("rl_gear_c.png", 19),
  rl_cell_d: sil("rl_cell.png", 40), rl_cell_glass_d: sil("rl_cell_glass.png", 40), rl_nought_d: sil("rl_nought.png", 34),
  rl_row_v_d: sil("rl_row_v.png", 130), rl_row_i_d: sil("rl_row_i.png", 130), rl_dl_d: sil("rl_dl.png", 320),
  rl_ar_band_d: sil("rl_ar_band.png", 585), rl_ar_cloth_d: sil("rl_ar_cloth.png", 217), rl_ar_plate_d: sil("rl_ar_plate.png", 379.5), rl_ar_board_d: sil("rl_ar_board.png", 193),
  rl_ar_swag_d: sil("rl_ar_swag.png", 150.5), rl_ar_wing_d: sil("rl_ar_wing.png", 149), rl_ar_palm_d: sil("rl_ar_palm.png", 47), rl_ar_side_d: sil("rl_ar_side.png", 83.5),
  rl_ar_crown_d: sil("rl_ar_crown.png", 56.5), rl_ar_crest_d: sil("rl_ar_crest.png", 71.5), rl_ar_ruby_d: sil("rl_ar_ruby.png", 43.5),
  rl_col_d: sil("rl_col.png", 42), rl_col_joint_d: sil("rl_col_joint.png", 23), rl_col_cap_d: sil("rl_col_cap.png", 29), rl_col_base_d: sil("rl_col_base.png", 26),
  rl_base_d: sil("rl_base.png", 300), rl_dk_arch_d: sil("rl_dk_arch.png", 585), rl_dk_foot_d: sil("rl_dk_foot.png", 585), rl_dk_ring_d: sil("rl_dk_ring.png", 170),
  rl_dk_num_d: sil("rl_dk_num.png", 190), rl_dk_drape_d: sil("rl_dk_drape.png", 165), rl_dk_gear_a_d: sil("rl_dk_gear_a.png", 86), rl_dk_gear_b_d: sil("rl_dk_gear_b.png", 44), rl_dk_gear_c_d: sil("rl_dk_gear_c.png", 27),
  rl_dk_seat_top_d: sil("rl_dk_seat_top.png", 172), rl_dk_seat_bet_d: sil("rl_dk_seat_bet.png", 189), rl_dk_seat_key_d: sil("rl_dk_seat_key.png", 93),
  rl_dk_scallop_d: sil("rl_dk_scallop.png", 30), rl_dk_tassel_d: sil("rl_dk_tassel.png", 19), rl_dk_orn_d: sil("rl_dk_orn.png", 20), rl_dk_rosette_d: sil("rl_dk_rosette.png", 20),
  rl_dk_star_d: sil("rl_dk_star.png", 20), rl_dk_star_back_d: sil("rl_dk_star_back.png", 8), rl_dk_scroll_d: sil("rl_dk_scroll.png", 72), rl_dk_loz_d: sil("rl_dk_loz.png", 41),
  rl_dk_stone_d: sil("rl_dk_stone.png", 17), rl_dk_ruby_d: sil("rl_dk_ruby.png", 13), rl_dk_rope_d: sil("rl_dk_rope.png", 14), rl_dk_bead_d: sil("rl_dk_bead.png", 8),
  rl_dk_petal_d: sil("rl_dk_petal.png", 34), rl_dk_leaf_d: sil("rl_dk_leaf.png", 24),
  rl_cap_l_d: sil("rl_cap_l.png", 135), rl_cap_b_d: sil("rl_cap_b.png", 150), rl_cap_s_d: sil("rl_cap_s.png", 73), rl_btn_minus_d: sil("rl_btn_minus.png", 36),
  rl_i_minus_d: sil("rl_i_minus.png", 22), rl_i_plus_d: sil("rl_i_plus.png", 22), rl_i_fast_d: sil("rl_i_fast.png", 29), rl_i_auto_d: sil("rl_i_auto.png", 39), rl_i_play_d: sil("rl_i_play.png", 17),
  rl_star_d: sil("rl_star.png", 72),
  reels_sq: big("reels_sq.jpg", "reelsTile", 200), // its tile on the home
}) satisfies Record<string, ArtDef>)();

/** The layers of the wheel's star prizes of 30+ (games/wheel/starRigs.ts) by their `max`: in the night room's bundle on
 *  their own sheet; they are only baked from, so the sheet never goes to the GPU. Only the asset build
 *  reads this list. */
const starSheet = <K extends string>(max: Record<K, number>): Record<K, ArtDef> =>
  Object.fromEntries(Object.entries<number>(max).map(([k, m]) => [k, a(`${k}.webp`, "night", m, { sheet: "stars8" })])) as Record<K, ArtDef>;
export const starArt = /* @__PURE__ */ starSheet({
  pz_star: 200, pz_pile: 250, pz_coin_t: 80, pz_star_l: 60, pz_star_r: 40, pz_lid: 150, pz_box: 180,
  pz_box_front: 180, pz_stack_m: 140, pz_stack_l: 110, pz_stack_r: 110, pz_pouch: 220, pz_heap: 160, pz_pouch_front: 200,
  pz_foot: 290, pz_sack: 170, pz_mound: 250, pz_ruby: 210, pz_chest_lid: 190, pz_chest: 190, pz_chest_heap: 170,
  pz_chest_front: 190, pz_foot_l: 80, pz_foot_r: 80, pz_diamond: 100, pz_coin: 40,
});
export type StarArtName = keyof typeof starArt;

export type ArtName = keyof typeof art | keyof typeof reelsArt;
/** how a picture stretches; none for one that has no 9-slice */
export const artDef = (name: ArtName): Pick<ArtDef, "slice" | "srcW"> | undefined => (FRAMES as Partial<Record<ArtName, Pick<ArtDef, "slice" | "srcW">>>)[name];
/** the source pictures (the game's own copy: the PNG master where one exists, else the WebP/JPG) */
export const SOURCE_DIR = "art";
