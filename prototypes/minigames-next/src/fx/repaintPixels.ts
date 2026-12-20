// The night's repaint of a picture's pixels (textures.ts `repaint`): red pixels are turned round the colour wheel, less
// vivid and darker; gold and the rest stay. A plain loop over the bytes that allocates nothing per pixel: the room bakes
// eight pictures this way in one task when the home goes idle, and an array literal per pixel made that task freeze the
// page for 1.3-3 s on CI's software GL (tests/bot «КОСТИ»/«trio» flakes, 2026-12-20) and the idle home on a cheap phone.

export interface Repaint {
  /** a hue within `from`° of red turns whole, fading out over the next `soft`° */
  from: number;
  soft: number;
  /** degrees the hue is turned by (positive) */
  turn: number;
  saturate: number;
  brightness: number;
}

const FULL = 360; // not-look: the colour wheel's degrees
const SIXTH = FULL / 6; // not-look: the wheel's sextants (HSV)
const TOP = 255;

/** Repaints RGBA bytes in place (ImageData.data). */
export function repaintPixels(d: Uint8ClampedArray, R: Repaint): void {
  const { from, soft, turn, saturate, brightness } = R;
  for (let i = 0; i < d.length; i += 4) {
    const cr = d[i], cg = d[i + 1], cb = d[i + 2];
    const mx = Math.max(cr, cg, cb), mn = Math.min(cr, cg, cb), span = mx - mn;
    if (!d[i + 3] || !span) continue;
    let hue = mx === cr ? ((cg - cb) / span) * SIXTH : mx === cg ? ((cb - cr) / span + 2) * SIXTH : ((cr - cg) / span + 4) * SIXTH;
    if (hue < 0) hue += FULL;
    const off = Math.min(hue, FULL - hue);
    const k = off <= from ? 1 : off >= from + soft ? 0 : 1 - (off - from) / soft; // a hue is never further than `from` 180: all of them
    if (!k) continue;
    // the same colour at the turned hue (HSV), less vivid and darker
    const hh = ((hue + turn) % FULL) / SIXTH, sat = (span / mx) * saturate, val = (mx / TOP) * brightness;
    const at = Math.floor(hh), f = hh - at, p = val * (1 - sat), q = val * (1 - sat * f), u = val * (1 - sat * (1 - f));
    let r: number, g: number, b: number;
    switch (at) {
      case 0:
        r = val, g = u, b = p;
        break;
      case 1:
        r = q, g = val, b = p;
        break;
      case 2:
        r = p, g = val, b = u;
        break;
      case 3:
        r = p, g = q, b = val;
        break;
      case 4:
        r = u, g = p, b = val;
        break;
      default:
        r = val, g = p, b = q;
    }
    d[i] = cr + (r * TOP - cr) * k;
    d[i + 1] = cg + (g * TOP - cg) * k;
    d[i + 2] = cb + (b * TOP - cb) * k;
  }
}
