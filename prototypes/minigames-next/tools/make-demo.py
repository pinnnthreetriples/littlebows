#!/usr/bin/env python3
"""Demo-mode (0 attempts) native-style elements for «Барабаны»:
python3 tools/make-demo.py   (numpy, Pillow)

Generates into art/home/:
  - rl_ar_demo.png      : 3D muted champagne-silver «ДЕМО» matching rl_ar_win.png (301x100)
  - rl_dk_demo_arch.png : curved muted-gold & deep-navy arch plaque with airy curved «БЕЗ ПРИЗОВ»
                          fitted mathematically to rl_dk_arch.png's central hump (840x250, console x=580..1420, y=46..296)
  - rl_gem_demo.png     : dimmed muted dark-garnet crystal matching rl_gem.png (580x580)
  - rl_arrow_demo.png   : dimmed muted-gold circular arrow matching rl_arrow.png (290x290)
  - rl_help_d.png       : dimmed muted «?» button matching cx_base + Unbounded «?» (112x112)
"""
import math
import pathlib

import numpy as np
from PIL import Image, ImageDraw

import lettering as L
from relief import Sheet, blur, dome, grain, mirror, ramp, smooth

HERE = pathlib.Path(__file__).resolve().parent
HOME = HERE.parent / "art" / "home"

# Gently dimmed gold metal ramp (harmonized with demoSilver.ts goldSat=0.68, goldDim=0.88)
MUTED_GOLD = [
    (0.00, "#2f1b0a"),
    (0.14, "#633e14"),
    (0.30, "#916222"),
    (0.46, "#ba8636"),
    (0.60, "#d4a54f"),
    (0.74, "#e6c174"),
    (0.88, "#f3dba1"),
    (1.00, "#faf1d4"),
]
# Crisp pale warm-champagne / light muted gold for «ДЕМО» (keeps sculpted Unbounded 700 style)
DEMO_TEXT = [
    (0.00, "#fbf8f0"),
    (0.28, "#ece4d4"),
    (0.60, "#cbc0ab"),
    (0.85, "#a39883"),
    (1.00, "#857a67"),
]
# Pale warm-ivory / soft gold for curved «БЕЗ ПРИЗОВ» (exact Unbounded 700 display look)
CURVE_TEXT = [
    (0.00, "#fcf8ee"),
    (0.35, "#ede3cd"),
    (0.72, "#cebe9d"),
    (1.00, "#aa9876"),
]


def _over(dst: np.ndarray, colour: np.ndarray, a: np.ndarray) -> None:
    a3 = a[..., None]
    under = dst[..., 3:4]
    out = a3 + under * (1.0 - a3)
    dst[..., :3] = np.where(
        out > 1e-4,
        (colour * a3 + dst[..., :3] * under * (1.0 - a3)) / np.maximum(out, 1e-4),
        0.0,
    )
    dst[..., 3:4] = out


def _down(m: np.ndarray, n: int) -> np.ndarray:
    if n <= 0:
        return m
    out = np.zeros_like(m)
    out[n:] = m[:-n]
    return out


def _dim_palette_rgba(arr: np.ndarray, gold_sat=0.68, gold_dim=0.88, blue_sat=0.72, blue_dim=0.88, ruby_sat=0.58, ruby_dim=0.80) -> np.ndarray:
    """Vectorized equivalent of src/design/demoSilver.ts so generated PNGs match build-time dimmed sprites exactly."""
    rr = arr[..., 0] / 255.0
    gg = arr[..., 1] / 255.0
    bb = arr[..., 2] / 255.0
    a = arr[..., 3]
    mx = np.maximum(np.maximum(rr, gg), bb)
    mn = np.minimum(np.minimum(rr, gg), bb)
    d = mx - mn
    lum = 0.299 * rr + 0.587 * gg + 0.114 * bb
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0.0)
    h = np.zeros_like(rr)
    nz = d > 1e-6
    h_r = ((gg - bb) / np.maximum(d, 1e-6)) / 6.0
    h_g = (2.0 + (bb - rr) / np.maximum(d, 1e-6)) / 6.0
    h_b = (4.0 + (rr - gg) / np.maximum(d, 1e-6)) / 6.0
    h = np.where(nz, np.where(mx == rr, h_r, np.where(mx == gg, h_g, h_b)), 0.0) % 1.0

    is_blue = np.minimum(smooth(h, 0.50, 0.58), 1.0 - smooth(h, 0.82, 0.90)) * smooth(s, 0.12, 0.28)
    is_red = np.maximum(1.0 - smooth(h, 0.03, 0.075), smooth(h, 0.89, 0.95)) * smooth(s, 0.35, 0.60) * smooth(rr - gg, 0.08, 0.22)

    sat = np.full_like(rr, gold_sat)
    dim = np.full_like(rr, gold_dim)
    sat = sat + (ruby_sat - sat) * is_red
    dim = dim + (ruby_dim - dim) * is_red
    sat = sat + (blue_sat - sat) * is_blue
    dim = dim + (blue_dim - dim) * is_blue

    spec = smooth(mn, 0.55, 0.92)
    eff_dim = dim + (0.95 - dim) * spec * 0.40
    tr = (lum + (rr - lum) * sat) * eff_dim * 255.0
    tg = (lum + (gg - lum) * sat) * eff_dim * 255.0
    tb = (lum + (bb - lum) * sat) * eff_dim * 255.0
    return np.dstack([np.clip(tr, 0, 255), np.clip(tg, 0, 255), np.clip(tb, 0, 255), a]).astype(np.uint8)


def make_arch_demo() -> None:
    """Sculpted 3D muted champagne-silver «ДЕМО» in Unbounded, matching rl_ar_win.png (301x100)."""
    W, H = 301, 100
    S = 4
    text = "ДЕМО"
    size = 78.0
    row, tw = L.places(text, size)
    edge, deep = L.outline(size)
    max_w = W - 2 * (edge + 6)
    if tw > max_w:
        scale = max_w / tw
        size *= scale
        row, tw = L.places(text, size)
        edge, deep = L.outline(size)
    deep = max(deep, size * 0.13)
    edge = max(edge, size * 0.055)
    x0 = (W - tw) / 2.0
    placed = [(ch, x0 + x) for ch, x in row]
    cap_h = L.CAP * size
    tail_h = L.tail(text, size)
    base = (H + cap_h - deep - tail_h * 0.5) / 2.0 - 2.0

    fill = L._stroked(placed, size, (W, H), base, S, 0)
    line = np.maximum(L._stroked(placed, size, (W, H), base, S, edge), fill)
    side = line.copy()
    deep_px = round(deep * S)
    for i in range(1, deep_px + 1):
        side[i:] = np.maximum(side[i:], line[:-i])

    out = np.zeros((*fill.shape, 4), np.float32)
    sh = blur(_down(side, round(3.0 * S)), 3.2 * S) * 0.60
    _over(out, np.array([12.0, 10.0, 22.0], np.float32), sh)
    _over(out, np.array([30.0, 25.0, 34.0], np.float32), side)
    _over(out, np.array([46.0, 39.0, 48.0], np.float32), line)
    y_norm = ((np.arange(fill.shape[0]) + 0.5) / S - base) / size
    v = np.clip((y_norm + 0.78) / 0.90, 0.0, 1.0)
    face_col = ramp(v, DEMO_TEXT)[:, None, :]
    br = grain(fill.shape[0], fill.shape[1], 0.8, 12.0, seed=11)[..., None] * 5.0
    _over(out, np.clip(face_col + br, 0, 255), fill)
    gloss = np.clip((-0.34 - y_norm) / (0.78 - 0.34), 0.0, 1.0) ** 1.35 * 0.34
    _over(out, np.array([255.0, 252.0, 245.0], np.float32), gloss[:, None] * fill)
    inner_top = np.clip(fill - _down(fill, round(1.8 * S)), 0.0, 1.0) * 0.40
    _over(out, np.array([255.0, 252.0, 245.0], np.float32), inner_top)

    out[..., 3] *= 255.0
    im = L.shrunk(L.image(out), W, H)
    im.save(HOME / "rl_ar_demo.png", optimize=True)
    print(f"rl_ar_demo.png: {im.size}")


def _arch_centerline():
    """Extract smooth symmetric centerline y(x) of rl_dk_arch.png in console coords (y includes baseY=60)."""
    arch = Image.open(HOME / "rl_dk_arch.png").convert("RGBA")
    alpha = np.asarray(arch)[..., 3] > 25
    xs = np.arange(550, 1451)
    mids = []
    for x in xs:
        ys = np.where(alpha[:, x])[0]
        mids.append(0.5 * (ys[0] + ys[-1]) + 60.0)
    mids = np.array(mids, np.float64)
    mids = 0.5 * (mids + mids[::-1])
    u = (xs - 1000.0) / 400.0
    M = np.vstack([np.ones_like(u), u ** 2, u ** 4, u ** 6]).T
    coef, *_ = np.linalg.lstsq(M, mids, rcond=None)
    return coef


def _eval_center(coef, x):
    u = (x - 1000.0) / 400.0
    y = coef[0] + coef[1] * u ** 2 + coef[2] * u ** 4 + coef[3] * u ** 6
    dy = (2 * coef[1] * u + 4 * coef[2] * u ** 3 + 6 * coef[3] * u ** 5) / 400.0
    return y, dy


def make_curved_no_prizes_arch() -> None:
    """Sculpted muted-gold & deep-navy curved arch plaque with airy curved «БЕЗ ПРИЗОВ»
    fitted directly onto rl_dk_arch.png's central semicircular hump.
    Console coords: x in [580..1420] (W=840), y in [46..296] (H=250).
    """
    X0, Y0 = 580, 46
    W, H = 840, 250
    S = 2
    PW, PH = W * S, H * S
    coef = _arch_centerline()

    xs_dense = np.linspace(590.0, 1410.0, 1641)
    ys_dense, _ = _eval_center(coef, xs_dense)
    ds = np.hypot(np.diff(xs_dense), np.diff(ys_dense))
    s_dense = np.concatenate([[0.0], np.cumsum(ds)])
    s_dense -= s_dense[len(s_dense) // 2]

    gx = X0 + (np.arange(PW, dtype=np.float32) + 0.5) / S
    gy = Y0 + (np.arange(PH, dtype=np.float32) + 0.5) / S
    XX, YY = np.meshgrid(gx, gy)

    xc = XX.astype(np.float64)
    for _ in range(4):
        yc, dy = _eval_center(coef, xc)
        u = (xc - 1000.0) / 400.0
        d2y = (2 * coef[1] + 12 * coef[2] * u ** 2 + 30 * coef[3] * u ** 4) / (400.0 ** 2)
        f = (xc - XX) + (yc - YY) * dy
        fp = 1.0 + dy * dy + (yc - YY) * d2y
        xc -= f / np.maximum(fp, 0.25)
    yc, dy = _eval_center(coef, xc)
    inv_len = 1.0 / np.sqrt(1.0 + dy * dy)
    nx = -dy * inv_len
    ny = inv_len
    dn = ((XX - xc) * nx + (YY - yc) * ny).astype(np.float32)
    sc = np.interp(xc, xs_dense, s_dense).astype(np.float32)

    # Generous breathing room: slightly wider band + slimmer refined bevel rail so text has plenty of vertical & horizontal air
    HALF_S = 376.0
    taper = 1.0 - 0.12 * np.clip((np.abs(sc) / HALF_S) ** 2.4, 0.0, 1.0)
    HALF_H = 59.0 * taper  # 118 console units total height at center

    cap_r = 28.0
    u_cap = np.abs(sc) - (HALF_S - cap_r)
    v_cap = np.abs(dn) - (HALF_H - cap_r)
    sdf = np.hypot(np.maximum(u_cap, 0.0), np.maximum(v_cap, 0.0)) + np.minimum(np.maximum(u_cap, v_cap), 0.0) - cap_r

    inside = -sdf
    outer_a = smooth(inside, -0.8, 0.8)

    # Slimmer sculpted muted-gold rim -> 92 console units of clean enamel height for airy lettering
    RIM_W = 13.0
    inner = inside - RIM_W
    enamel_a = smooth(inner, -0.7, 0.7)

    d_rim = np.clip(inside, 0.0, RIM_W)
    h_rim = dome(np.minimum(d_rim, RIM_W - d_rim), RIM_W * 0.54) * 1.15
    h_rim = h_rim + 1.5 * np.exp(-((d_rim - 3.4) / 1.9) ** 2) + 1.3 * np.exp(-((d_rim - (RIM_W - 2.2)) / 1.6) ** 2)
    h_rim = blur(h_rim * outer_a, 0.8)
    metal_v = np.clip(mirror(h_rim, k=0.48, turn=-0.12) + 0.06 * grain(PH, PW, 1.5, 10.0, seed=7), 0.0, 1.0)
    rim_rgb = ramp(metal_v, MUTED_GOLD)

    # End rivets in muted gold, cleanly centered inside tapered corners
    rivet_s = np.abs(sc) - (HALF_S - 40.0)
    rivet_d = np.hypot(rivet_s, dn)
    rivet_r = 7.5
    rivet_a = smooth(rivet_r - rivet_d, -0.7, 0.7)
    h_riv = dome(np.maximum(0.0, rivet_r - rivet_d), rivet_r) * 1.4
    riv_v = np.clip(mirror(h_riv, k=0.55) + 0.08, 0.0, 1.0)
    riv_rgb = ramp(riv_v, MUTED_GOLD)

    # Gently dimmed deep royal-navy enamel band matching the gently dimmed arch
    v_en = np.clip((dn / (HALF_H - RIM_W) + 1.0) * 0.5, 0.0, 1.0)
    en_stops = [(0.0, "#0e1538"), (0.18, "#192660"), (0.50, "#233682"), (0.85, "#172356"), (1.0, "#0c1230")]
    enamel_rgb = ramp(v_en, en_stops)
    top_sheen = np.exp(-((v_en - 0.16) / 0.10) ** 2) * (1.0 - 0.55 * (sc / HALF_S) ** 2)
    enamel_rgb = enamel_rgb + np.array([34.0, 48.0, 96.0], np.float32) * top_sheen[..., None]
    inner_sh = np.exp(-np.maximum(0.0, inner) / 5.0) * 0.48
    enamel_rgb = enamel_rgb * (1.0 - inner_sh[..., None])

    sheet = Sheet(PH, PW)
    ext_sh = blur(_down(outer_a, round(4.5 * S)), 4.2 * S) * 0.62
    sheet.lay(np.array([7.0, 8.0, 22.0], np.float32), ext_sh)
    stroke_a = smooth(inside + 2.0, -0.7, 0.7)
    sheet.lay(np.array([34.0, 20.0, 10.0], np.float32), stroke_a)
    sheet.lay(rim_rgb, outer_a)
    sheet.lay(enamel_rgb, enamel_a)
    lip_a = np.exp(-((inner - 0.4) / 1.2) ** 2) * outer_a * 0.42
    sheet.light(np.array([235.0, 208.0, 148.0], np.float32), lip_a)
    sheet.lay(np.array([26.0, 16.0, 10.0], np.float32), smooth(rivet_r + 2.0 - rivet_d, -0.7, 0.7) * 0.82)
    sheet.lay(riv_rgb, rivet_a)

    # ---- Curved Cyrillic «БЕЗ ПРИЗОВ» in exact native Unbounded 700 with tight authentic tracking & generous outer air ----
    text = "БЕЗ ПРИЗОВ"
    font_size = 46.0
    # Use our app's real lettering.py spacing (tight Unbounded display kerning, NOT stretched-out tracking!)
    row, total_w = L.places(text, font_size)
    # Build (ch, center_s) directly from L.places so glyph kerning matches «ДЕМО» and every other Unbounded title 1:1
    f_big = L.font("cyrillic", 1000)
    glyph_centers = []
    for ch, x_start in row:
        gw_u = f_big.getlength(ch) / 1000.0 * font_size
        glyph_centers.append((ch, x_start + gw_u * 0.5 - total_w * 0.5, gw_u))

    base_img = sheet.image()
    cap_h = L.CAP * font_size
    pad = 26
    edge_u, deep_u = L.outline(font_size)
    g_sw = max(edge_u, font_size * 0.065)
    g_deep = max(deep_u, font_size * 0.11)

    for ch, mid_s, adv in glyph_centers:
        x_pt = float(np.interp(mid_s, s_dense, xs_dense))
        y_pt, dy_pt = _eval_center(coef, x_pt)
        angle_deg = math.degrees(math.atan2(dy_pt, 1.0))

        GS = S * 2
        tile_w = int(math.ceil((adv + 2 * pad) * GS))
        tile_h = int(math.ceil((font_size * 1.8 + 2 * pad) * GS))
        cx_t = tile_w / 2.0
        base_t = tile_h / 2.0 + (cap_h * 0.5 - g_deep * 0.35) * GS
        f_g = L.font("cyrillic", round(font_size * GS))
        gw = f_g.getlength(ch)
        gx_t = cx_t - gw / 2.0

        m_fill = Image.new("L", (tile_w, tile_h), 0)
        ImageDraw.Draw(m_fill).text((gx_t, base_t), ch, font=f_g, fill=255, anchor="ls")
        m_line = Image.new("L", (tile_w, tile_h), 0)
        ImageDraw.Draw(m_line).text((gx_t, base_t), ch, font=f_g, fill=255, anchor="ls", stroke_width=g_sw * GS)

        fa = np.asarray(m_fill, np.float32) / 255.0
        la = np.maximum(np.asarray(m_line, np.float32) / 255.0, fa)
        depth_g = max(1, round(g_deep * GS))
        sa = la.copy()
        for i in range(1, depth_g + 1):
            sa[i:] = np.maximum(sa[i:], la[:-i])

        g_out = np.zeros((tile_h, tile_w, 4), np.float32)
        g_sh = blur(_down(sa, round(2.4 * GS)), 2.4 * GS) * 0.68
        _over(g_out, np.array([8.0, 10.0, 24.0], np.float32), g_sh)
        _over(g_out, np.array([28.0, 20.0, 24.0], np.float32), sa)
        _over(g_out, np.array([46.0, 35.0, 38.0], np.float32), la)
        yv = ((np.arange(tile_h) + 0.5) - base_t) / (font_size * GS)
        vn = np.clip((yv + 0.76) / 0.86, 0.0, 1.0)
        _over(g_out, ramp(vn, CURVE_TEXT)[:, None, :], fa)
        g_gl = np.clip((-0.36 - yv) / (0.76 - 0.36), 0.0, 1.0) ** 1.3 * 0.32
        _over(g_out, np.array([255.0, 252.0, 244.0], np.float32), g_gl[:, None] * fa)
        g_out[..., 3] *= 255.0

        glyph_im = L.image(g_out)
        rot = glyph_im.convert("RGBa").rotate(-angle_deg, resample=Image.BICUBIC, expand=True)
        rot = rot.resize((round(rot.width / 2), round(rot.height / 2)), Image.LANCZOS).convert("RGBA")

        px = round((x_pt - X0) * S - rot.width / 2.0)
        py = round((y_pt - Y0) * S - rot.height / 2.0)
        base_img.alpha_composite(rot, (px, py))

    out_im = base_img.convert("RGBa").resize((W, H), Image.LANCZOS).convert("RGBA")
    out_im.save(HOME / "rl_dk_demo_arch.png", optimize=True)
    print(f"rl_dk_demo_arch.png: {out_im.size} (font={font_size:.1f}, arc={total_w:.1f})")


def make_demo_gem() -> None:
    """Gently dimmed dark-ruby crystal matching rl_gem.png (580x580) facet-for-facet."""
    src = Image.open(HOME / "rl_gem.png").convert("RGBA")
    arr = np.asarray(src, np.float32)
    out = _dim_palette_rgba(arr, ruby_sat=0.58, ruby_dim=0.80)
    Image.fromarray(out).save(HOME / "rl_gem_demo.png", optimize=True)
    print(f"rl_gem_demo.png: {src.size}")


def make_demo_arrow() -> None:
    """Gently dimmed warm-gold circular spin arrow matching rl_arrow.png (290x290)."""
    src = Image.open(HOME / "rl_arrow.png").convert("RGBA")
    arr = np.asarray(src, np.float32)
    out = _dim_palette_rgba(arr, gold_sat=0.68, gold_dim=0.88)
    Image.fromarray(out).save(HOME / "rl_arrow_demo.png", optimize=True)
    print(f"rl_arrow_demo.png: {src.size}")


def make_demo_help() -> None:
    """Dimmed muted-gold & navy «?» button matching cx_base + Unbounded «?» (112x112)."""
    art_dir = HERE.parent / "art"
    src_path = art_dir / "cx_base.png"
    if not src_path.exists():
        src_path = art_dir / "cx_base.webp"
    src = Image.open(src_path).convert("RGBA").resize((112, 112), Image.LANCZOS)
    base = Image.fromarray(_dim_palette_rgba(np.asarray(src, np.float32)))

    S = 4
    W, H = 112, 112
    size = 56.0
    f_q = L.font("latin", round(size * S))
    qw = f_q.getlength("?")
    gx = (W * S - qw) / 2.0
    cap_h = L.CAP * size
    base_y = (H + cap_h) / 2.0 * S - 2.0 * S
    edge = size * 0.075 * S
    deep = round(size * 0.10 * S)
    m_fill = Image.new("L", (W * S, H * S), 0)
    ImageDraw.Draw(m_fill).text((gx, base_y), "?", font=f_q, fill=255, anchor="ls")
    m_line = Image.new("L", (W * S, H * S), 0)
    ImageDraw.Draw(m_line).text((gx, base_y), "?", font=f_q, fill=255, anchor="ls", stroke_width=edge)
    fa = np.asarray(m_fill, np.float32) / 255.0
    la = np.maximum(np.asarray(m_line, np.float32) / 255.0, fa)
    sa = la.copy()
    for i in range(1, deep + 1):
        sa[i:] = np.maximum(sa[i:], la[:-i])
    q_out = np.zeros((H * S, W * S, 4), np.float32)
    _over(q_out, np.array([10.0, 9.0, 20.0], np.float32), blur(_down(sa, round(2.5 * S)), 2.5 * S) * 0.62)
    _over(q_out, np.array([28.0, 22.0, 28.0], np.float32), sa)
    _over(q_out, np.array([44.0, 36.0, 42.0], np.float32), la)
    yv = ((np.arange(H * S) + 0.5) - base_y) / (size * S)
    vn = np.clip((yv + 0.78) / 0.88, 0.0, 1.0)
    _over(q_out, ramp(vn, DEMO_TEXT)[:, None, :], fa)
    q_out[..., 3] *= 255.0
    q_im = L.shrunk(L.image(q_out), W, H)
    base.alpha_composite(q_im)
    base.save(HOME / "rl_help_d.png", optimize=True)
    print(f"rl_help_d.png: {base.size}")


if __name__ == "__main__":
    make_arch_demo()
    make_curved_no_prizes_arch()
    make_demo_gem()
    make_demo_arrow()
    make_demo_help()
