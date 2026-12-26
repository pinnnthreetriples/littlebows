// Where the home hangs its scene in a window `w` × `h`: the sums of scenes/homeFit.ts (beside a panel: games/wheel/fit.ts) and of
// `Backdrop.place` (ui/pixi/backdrop.ts) once more, because the loading screen is drawn before the game's script has come. The numbers are the game's own (tools/boot-page.ts puts
// them into D). `top`: how far Telegram's buttons push the home down. Left out: how the home's lowest windows give up their last gaps,
// which moves the wheel by a few pixels. tests/unit/boot-place.test.ts holds this against the game's own sums in every window.
// Plain old JavaScript, as loader.js, into which it is written.
function standsSplit(D, w, h) {
  return w > h * D.splitFrom && w - 2 * D.margin - D.gutter - D.panel.min >= D.gameMin;
}
// `rtl`: a language written from the right, its panel stands on the left
function scenePlace(D, w, h, top, rtl) {
  var H = D.home, P = D.panel, split = standsSplit(D, w, h), m = w < D.narrowBelow ? D.marginNarrow : D.margin, low = h < D.lowBelow;
  // the wheel's middle
  var cx = w / 2, cy;
  if (split) {
    // the game's part of the window beside the panel: as large as the wheel with its pointer and (in a low window a part of) its stand is
    // whole in it, the wheel with its pointer hangs in the middle of the height; in a low window what waits under the fold takes some of it
    var W = D.wheel, gw = w - 2 * m - D.gutter - Math.min(P.max, Math.max(P.min, w * P.share));
    var u = Math.min(Math.min(gw / 2, (gw / 2 + Math.min(m, D.gutter)) / (1 + W.grow)) / W.rim, (h - top - 2 * D.air) / (2 * W.rim + W.crown + W.foot * (low ? W.footLow : 1)));
    cx = rtl ? w - m - gw / 2 : m + gw / 2;
    cy = (top + D.air + h - (low ? H.peek : D.air) + W.crown * u) / 2;
  } else {
    // the wheel's box from `y` down, as with no discount: a first opening has none, later the page is
    // hung where the home had it (loader.js)
    var y = top + D.inset + H.barH + H.gap + (low ? 0 : H.tickerH + H.gap), k = Math.min(w - 2 * m, H.colMax) / H.refW;
    var card = Math.max(h < H.shortH ? H.cardMinShort : H.cardMin, Math.min(H.cardMax, h * H.cardShare));
    var room = Math.max(H.heroMin, h - H.bottomInset - H.bottomExtra - card - H.bob - H.gap - y);
    cy = y + H.wheelY * Math.max(H.floorK * k, Math.min(k, room / H.refH));
  }
  cy -= H.bdLift;
  // the picture covers the window, its opening on the wheel as far as it reaches; beside a panel its arch stays over the window's top
  var s = Math.max(w / D.w, h / D.h) * D.overscan, pw = D.w * s, ph = D.h * s;
  return { x: Math.min(0, Math.max(w - pw, cx - pw / 2)), y: Math.max(h - ph * D.below, Math.min(ph * (D.anchorY - (split ? D.arch : 0)), cy)) - ph * D.anchorY, w: pw, h: ph };
}
