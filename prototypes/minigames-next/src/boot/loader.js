// The loading screen's script, written into index.html as it is (tools/boot-page.ts puts its numbers in place of __BOOT__).
// Plain old JavaScript: it runs before everything else and on every phone the game runs on. The game drives it through
// window.lbBoot (src/ui/dom/down.ts): step(name, share of the step), done(where the home's foyer is), lost() and found()
// (the connection is gone, and back: the lights go out under the «no connection» screen). The light: every element that carries
// data-at comes on (class `on`) when the way of the loading is past it; the way is also --p on the screen (design/boot-css.ts).
(function () {
  var D = __BOOT__;
  var root = document.getElementById("lb-boot"), pic = root.querySelector(".pic"), shade = root.querySelector(".shade");
  var q = new URLSearchParams(location.search), ua = navigator.userAgent, box = null;
  var lights = [].slice.call(root.querySelectorAll("[data-at]"));
  lights.forEach(function (l) { l.at = +l.dataset.at; });
  lights.sort(function (a, b) { return a.at - b.at; });
  var next = 0; // the first light that is not on yet (they come on in their order)
  var leaving = false; // done() was called: the scene is fading out and will be removed

  // the same files the game will ask for (core/quality.ts): sharp ones for a strong phone
  var mem = navigator.deviceMemory, cls = (/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i.exec(ua) || [])[1];
  cls = cls && cls.toUpperCase();
  var want = q.get("q"), weak = cls === "LOW" || cls === "AVERAGE" || mem <= 4;
  var sharp = want ? want === "high" || want === "ultra" : !weak && (/iPhone|iPad|Macintosh/.test(ua) || cls === "HIGH" || !/Android/.test(ua));
  var left = 3; // the curtain's two halves and the portal show together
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
  function light(x) {
    if (x <= p) return;
    p = x;
    root.style.setProperty("--p", p.toFixed(3));
    if (shade) shade.style.transform = "translateY(" + -(1 - (D.from + (D.to - D.from) * p)) * 50 + "%)"; // not-look: 50 % of the shade = one picture (the shade is 200 % tall: design/boot-css.ts)
    // the bulbs that this move passes come on one after another, not all in one frame
    for (var k = 0; next < lights.length && lights[next].at <= p; next++, k++) {
      lights[next].style.setProperty("--d", Math.min(k * D.stagger, D.staggerMax).toFixed(2) + "s");
      lights[next].classList.add("on");
    }
  }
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
      // the game is ready under it: taps go through to the home while the flare plays and the curtains part
      root.style.pointerEvents = "none";
      removeEventListener("resize", lay);
      if (at && box) pic.style.transform = "translate(" + (at.x - box.x) + "px," + (at.y - box.y) + "px) scale(" + at.w / box.w + ")";
      // the flare is seen first, then the curtains part onto the home, and the rest of the screen fades while they gather
      setTimeout(function () {
        root.classList.add("open");
        setTimeout(function () {
          root.classList.add("out");
          setTimeout(function () { root.remove(); }, D.fadeMs);
        }, D.openMs * D.fadeAt);
      }, at ? Math.max(0, D.holdMs - (Date.now() - ended)) : 0);
    },
    // once the curtains part, the scene is on its way out (it fades and is removed): a «no connection» screen put in it would go with
    // it, so then the screen stands on its own
    lost: function () {
      if (leaving || !root.parentNode) return null;
      root.classList.add("lost");
      return root;
    },
    found: function () { root.classList.remove("lost"); }
  };
})();
