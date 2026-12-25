// Where the home hangs its scene in a window `w` × `h`: the sums of scenes/homeFit.ts and of `Backdrop.place` (ui/pixi/backdrop.ts) once
// more, because the loading screen is drawn before the game's script has come. The numbers are the game's own (tools/boot-page.ts puts
// them into D). `top`: how far Telegram's buttons push the home down. Left out: how the home's lowest windows give up their last gaps,
// which moves the wheel by a few pixels. tests/unit/boot-place.test.ts holds this against the game's own sums in every window.
// Plain old JavaScript, as loader.js, into which it is written.
function standsSplit(D, w, h) {
  return w > h * D.splitFrom;
}
function scenePlace(D, w, h, top) {
  var H = D.home, split = standsSplit(D, w, h), m = w < D.narrowBelow ? D.marginNarrow : D.margin, colW = Math.min(w - 2 * m, split ? H.colMaxSplit : H.colMax);
  // the wheel's box, `hw` × `hh` from `y` down, its middle at `cx`
  var y = top + D.inset + H.barH + H.gap + (split || h < D.lowBelow ? 0 : H.tickerH + H.gap), hw = colW, hh, k, box;
  if (split) {
    hw = colW - Math.min(H.sideMax, colW * H.sideShare) - H.splitGap;
    hh = Math.max(H.heroMinSplit, h - H.bottomInset - y);
    k = Math.min(hw / H.refW, hh / H.refH);
    box = y + (hh - H.refH * k) * H.topShare;
  } else {
    var card = Math.max(h < H.shortH ? H.cardMinShort : H.cardMin, Math.min(H.cardMax, h * H.cardShare));
    hh = Math.max(H.heroMin, h - H.bottomInset - H.bottomExtra - card - H.cardGap - H.plateH - H.gap - y);
    k = Math.max((H.floorK * hw) / H.refW, Math.min(hw / H.refW, hh / H.refH));
    box = y;
  }
  var cx = split ? (w - colW + hw) / 2 : w / 2, cy = box + H.wheelY * k - H.bdLift;
  // the picture covers the window, its opening on the wheel as far as it reaches
  var s = Math.max(w / D.w, h / D.h) * D.overscan, pw = D.w * s, ph = D.h * s;
  return { x: Math.min(0, Math.max(w - pw, cx - pw / 2)), y: Math.max(h - ph * D.below, Math.min(ph * D.anchorY, cy)) - ph * D.anchorY, w: pw, h: ph };
}
