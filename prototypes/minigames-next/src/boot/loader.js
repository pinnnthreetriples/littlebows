// The loading screen's script, written into index.html as it is (tools/boot-page.ts puts its numbers in place of __BOOT__).
// Plain old JavaScript: it runs before everything else and on every phone the game runs on. The game drives it through
// window.lbBoot (src/ui/dom/down.ts): step(name, share of the step), done(where the home's foyer is), lost() and found()
// (the connection is gone, and back: the lights go out under the «no connection» screen). The light: the dark layer over the stage
// thins as the way of the loading goes (--d on the screen = 1 - the way, design/boot-css.ts); it only ever grows.
(function () {
  var D = __BOOT__;
  var root = document.getElementById("lb-boot"), pic = root.querySelector(".pic");
  var q = new URLSearchParams(location.search), ua = navigator.userAgent, box = null;
  var leaving = false; // done() was called: the scene is fading out and will be removed

  // the same files the game will ask for (core/quality.ts): sharp ones for a strong phone
  var mem = navigator.deviceMemory, cls = (/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i.exec(ua) || [])[1];
  cls = cls && cls.toUpperCase();
  var want = q.get("q"), weak = cls === "LOW" || cls === "AVERAGE" || mem <= 4;
  var sharp = want ? want === "high" || want === "ultra" : !weak && (/iPhone|iPad|Macintosh/.test(ua) || cls === "HIGH" || !/Android/.test(ua));
  var left = 2; // the curtain and the portal show together
  [].forEach.call(root.querySelectorAll(".full"), function (im) {
    im.onload = function () { if (--left) return; root.classList.add("art"); };
    im.setAttribute("fetchpriority", "high");
    im.src = D.art + im.dataset.p + (sharp ? "@2x" : "") + ".webp";
  });

  // the place of ui/pixi/backdrop.ts (Backdrop.place, the foyer)
  function lay() {
    var w = innerWidth, h = innerHeight, s = Math.max(w / D.w, h / D.h) * D.overscan, top = D.h * s * D.anchorY, bot = D.h * s * D.below;
    var cy = h * (w > h ? D.focusY.landscape : D.focusY.portrait), y = Math.max(h - bot, Math.min(top, cy));
    box = { x: w / 2 - (D.w * s) / 2, y: y - top, w: D.w * s, h: D.h * s };
    pic.style.cssText = "left:" + box.x + "px;top:" + box.y + "px;width:" + box.w + "px;height:" + box.h + "px;"
  }
  lay();
  addEventListener("resize", lay);

  // the light: p of its way, never back
  var p = -1, from = D.steps.start, to = D.steps.lang, since = Date.now(), share = 0, order = ["start", "lang", "gl", "pics", "home"];
  // the bulbs in the order they come on (data-k: the share of the way at which each one does)
  var bulbs = [].slice.call(root.querySelectorAll(".b")).sort(function (a, b) { return a.dataset.k - b.dataset.k; }), lit = 0;
  function light(x) {
    if (x <= p) return;
    p = Math.min(x, 1);
    root.style.setProperty("--d", (D.dark0 * (1 - Math.pow(p, D.curve))).toFixed(3));
  }
  // the next pair of bulbs, if the way has come to it: one pair a tick, so they run on evenly
  function bulb() {
    if (lit >= bulbs.length || +bulbs[lit].dataset.k > p) return;
    var k = bulbs[lit].dataset.k;
    while (lit < bulbs.length && bulbs[lit].dataset.k === k) bulbs[lit++].classList.add("on");
  }
  // the pairs still dark, as time (ms): the end waits for them
  function bulbsLeft() {
    var n = 0, k = null;
    for (var i = lit; i < bulbs.length; i++) if (bulbs[i].dataset.k !== k) { n++; k = bulbs[i].dataset.k; }
    return n * D.bulbMs;
  }
  var bulbTimer = setInterval(bulb, D.bulbMs);
  function creep() {
    var t = (Date.now() - since) / 1000;
    light(from + (to - from) * D.creep.share * Math.max(share, 1 - Math.exp(-t / D.creep.tau)));
  }
  var timer = setInterval(creep, D.creep.everyMs), ended = 0;
  creep();

  window.lbBoot = {
    step: function (name, part) {
      var i = order.indexOf(name);
      if (i < 0 || ended) return;
      if (part !== undefined) { share = Math.max(share, part); return creep(); }
      from = D.steps[name]; to = D.steps[order[i + 1]] || 1; since = Date.now(); share = 0;
      light(from);
      if (name === "home") { ended = Date.now(); clearInterval(timer); root.classList.add("fin"); }
    },
    done: function (at) {
      clearInterval(timer);
      if (!root.parentNode) return;
      leaving = true;
      // the game is ready under it: taps go through to the home while the screen fades
      root.style.pointerEvents = "none";
      removeEventListener("resize", lay);
      if (at && box) pic.style.transform = "translate(" + (at.x - box.x) + "px," + (at.y - box.y) + "px) scale(" + at.w / box.w + ")";
      // the light has come to its full (its last move takes a moment), then the screen fades onto the home
      setTimeout(function () {
        clearInterval(bulbTimer);
        root.classList.add("out");
        setTimeout(function () { root.remove(); }, D.fadeMs);
      }, at ? Math.max(0, D.holdMs - (Date.now() - ended), bulbsLeft() ? bulbsLeft() + D.holdMs / 2 : 0) : 0);
    },
    // once done() is called, the scene is on its way out (it fades and is removed): a «no connection» screen put in it would go with
    // it, so then the screen stands on its own
    lost: function () {
      if (leaving || !root.parentNode) return null;
      root.classList.add("lost");
      return root;
    },
    found: function () { root.classList.remove("lost"); }
  };
})();
