// The unsharp mask of a picture shrunk once (ui/pixi/smooth.ts): a shrunk picture is a little soft, this brings its edges back.
// It works on colour already multiplied by alpha, so a see-through edge gets no dark halo.
const CH = 4; // not-look: a pixel's channels
const TOP = 255; // not-look: a channel's top

/** Sharpens the pixels in place. `k`: how much of the lost contrast is put back. */
export function sharpenPixels(d: Uint8ClampedArray, W: number, H: number, k: number): void {
  // the picture with a pixel's border round it (the edge pixel repeated): the soft copy below reads its neighbours without a
  // bounds check
  const row = (W + 2) * CH, p = new Float32Array(row * (H + 2));
  for (let y = 0, i = 0; y < H; y++) {
    const from = (y + 1) * row + CH, to = from + W * CH;
    for (let q = from; q < to; q += CH, i += CH) {
      const a = d[i + 3] / TOP;
      p[q] = d[i] * a;
      p[q + 1] = d[i + 1] * a;
      p[q + 2] = d[i + 2] * a;
      p[q + 3] = d[i + 3];
    }
    p.copyWithin(from - CH, from, from + CH);
    p.copyWithin(to, to - CH, to);
  }
  p.copyWithin(0, row, row * 2);
  p.copyWithin(row * (H + 1), row * H, row * (H + 1));
  // the soft copy: the pixel and its eight neighbours, the near ones heavier (1 2 1 / 2 4 2 / 1 2 1), as a sum down each column
  // and then across three of them. (The sums are exact in a double, so their order changes nothing)
  const col = new Float64Array(row);
  for (let y = 0, i = 0; y < H; y++) {
    const at = (y + 1) * row;
    for (let x = 0; x < row; x++) col[x] = p[at + x - row] + 2 * p[at + x] + p[at + x + row];
    for (let x = CH; x < row - CH; x += CH, i += CH) {
      // the columns before and after this one
      const b = x - CH, n = x + CH;
      const m3 = p[at + x + 3], a = clamp(m3 + k * (m3 - (col[b + 3] + 2 * col[x + 3] + col[n + 3]) / 16));
      d[i + 3] = a;
      const ak = a / TOP;
      if (ak <= 0) {
        d[i] = d[i + 1] = d[i + 2] = 0;
        continue;
      }
      const m0 = p[at + x], m1 = p[at + x + 1], m2 = p[at + x + 2];
      d[i] = clamp((m0 + k * (m0 - (col[b] + 2 * col[x] + col[n]) / 16)) / ak);
      d[i + 1] = clamp((m1 + k * (m1 - (col[b + 1] + 2 * col[x + 1] + col[n + 1]) / 16)) / ak);
      d[i + 2] = clamp((m2 + k * (m2 - (col[b + 2] + 2 * col[x + 2] + col[n + 2]) / 16)) / ak);
    }
  }
}
const clamp = (v: number): number => (v < 0 ? 0 : v > TOP ? TOP : v);
