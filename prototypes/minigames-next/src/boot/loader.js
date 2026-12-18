// The loading screen's script, written into index.html as it is (tools/boot-page.ts puts its numbers in place of __BOOT__).
// Plain old JavaScript: it runs before everything else and on every phone the game runs on. The game drives it through
// window.lbBoot (src/ui/dom/down.ts): step(name, share of the step), done(where the home's foyer is), lost() and found()
// (the connection is gone, and back: the lights go out under the «no connection» screen). The light: every element that carries
// data-at comes on (class `on`) when the way of the loading is past it; the way is also --p on the screen (design/boot-css.ts).
(function () {
  var D = __BOOT__;
  var root = document.getElementById("lb-boot"), pic = root.querySelector(".pic"), shade = root.querySelector(".shade");
  var q = new URLSearchParams(location.search), ua = navigator.userAgent, box = null, v = root.dataset.v;
  // the demo carries every variant: ?boot=2 picks one
  if (D.pick && D.variants.indexOf(q.get("boot")) >= 0) { v = q.get("boot"); root.dataset.v = v; }
  var lights = [].slice.call(root.querySelectorAll(".v" + v + " [data-at]" + (v === "1" ? ",.b" : "")));
  lights.forEach(function (l) { l.at = +l.dataset.at; });

  // the same files the game will ask for (core/quality.ts): sharp ones for a strong phone
  var mem = navigator.deviceMemory, cls = (/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i.exec(ua) || [])[1];
  cls = cls && cls.toUpperCase();
  var want = q.get("q"), weak = cls === "LOW" || cls === "AVERAGE" || mem <= 4;
  var sharp = want ? want === "high" || want === "ultra" : !weak && (/iPhone|iPad|Macintosh/.test(ua) || cls === "HIGH" || !/Android/.test(ua));
  if (sharp) root.dataset.sharp = "1"; // the variant's own pictures take the same size
  var left = 2; // the curtain and the portal show together
  [].forEach.call(root.querySelectorAll(".full"), function (im) {
    im.onload = function () { if (--left) return; root.classList.add("art"); load(); };
    im.setAttribute("fetchpriority", "high");
    im.src = D.art + im.dataset.p + (sharp ? "@2x" : "") + ".webp";
  });

  // the variant's own pictures (the second one's lamps and beams), after the foyer's
  function load() {
    [].forEach.call(root.querySelectorAll(".v" + v + " img[data-a]"), function (im) { im.src = D.boot + im.dataset.a + (sharp ? "@2x" : "") + ".webp"; });
  }

  // the place of ui/pixi/backdrop.ts (Backdrop.place, the foyer)
  function lay() {
    var w = innerWidth, h = innerHeight, s = Math.max(w / D.w, h / D.h) * D.overscan, top = D.h * s * D.anchorY, bot = D.h * s * D.below;
    var cy = h * (w > h ? D.focusY.landscape : D.focusY.portrait), y = Math.max(h - bot, Math.min(top, cy));
    root.dataset.wide = w > h * D.wide ? "1" : "";
    box = { x: w / 2 - (D.w * s) / 2, y: y - top, w: D.w * s, h: D.h * s };
    pic.style.cssText = "left:" + box.x + "px;top:" + box.y + "px;width:" + box.w + "px;height:" + box.h + "px;font-size:" + (box.w * D.stage) / 100 + "px"; // 1em = a hundredth of the stage's width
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
    for (var i = 0; i < lights.length; i++) if (lights[i].at <= p) lights[i].classList.add("on");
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
      removeEventListener("resize", lay);
      if (at && box) pic.style.transform = "translate(" + (at.x - box.x) + "px," + (at.y - box.y) + "px) scale(" + at.w / box.w + ")";
      setTimeout(function () {
        root.classList.add("out");
        setTimeout(function () { root.remove(); }, D.fadeMs);
      }, at ? Math.max(0, D.holdMs - (Date.now() - ended)) : 0);
    },
    lost: function () { root.classList.add("lost"); return root.parentNode ? root : null; },
    found: function () { root.classList.remove("lost"); }
  };
})();
