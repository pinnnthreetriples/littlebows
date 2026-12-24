// The loading screen's script, written into index.html as it is (tools/boot-page.ts puts its numbers in place of __BOOT__).
// Plain old JavaScript: it runs before everything else and on every phone the game runs on. The game drives it through
// window.lbBoot (src/ui/dom/down.ts): step(name, share of the step), done(where the home's foyer is), lost() and found()
// (the connection is gone, and back: the lights go out under the «no connection» screen). The light: the portal's bulbs come on
// one pair after another and the dark layer over the stage thins with them (design/boot-css.ts); it only ever grows.
(function () {
  var D = __BOOT__;
  var root = document.getElementById("lb-boot"), pic = root.querySelector(".pic");
  var q = new URLSearchParams(location.search), ua = navigator.userAgent, box = null;
  var leaving = false; // done() was called: the scene is fading out and will be removed

  // the same files the game will ask for (core/quality.ts): sharp ones for a strong phone
  var mem = navigator.deviceMemory, cls = (/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i.exec(ua) || [])[1];
  cls = cls && cls.toUpperCase();
  var want = q.get("q"), weak = cls === "LOW" || cls === "AVERAGE" || mem <= 4, lite = want ? want === "lite" : mem <= 2;
  var sharp = want ? want === "high" || want === "ultra" : !weak && (/iPhone|iPad|Macintosh/.test(ua) || cls === "HIGH" || !/Android/.test(ua));
  // The start's pictures are asked here, before Telegram's script below lets the game run: the game asks for the same files
  // again and the browser answers from its cache (or joins the download). Which of the two files depends on Lite alone
  // (core/quality.ts, told here without making a drawing context). Low priority: the game's script goes first.
  var one = want && /^(lite|low|high|ultra)$/.test(want) ? want === "lite" : mem <= 2 || !window.WebGL2RenderingContext;
  if (!(q.get("p") === "samples" && q.has("edit"))) D.ahead.forEach(function (f) {
    fetch(D.art + f[one ? 0 : 1], { priority: "low" }).then(function (r) { return r.blob(); }).catch(function () { /* the game asks again */ });
  });
  var left = 2; // the curtain and the portal show together
  [].forEach.call(root.querySelectorAll(".full"), function (im) {
    im.onload = function () { if (--left) return; root.classList.add("art"); go(); };
    im.setAttribute("fetchpriority", "high");
    // Low keeps its art sharp but for its soft pictures (design/tokens.ts quality.low.soft); Lite takes every picture at 1x
    im.src = D.art + D.pics[im.dataset.p][sharp || (!lite && D.soft.indexOf(im.dataset.p) < 0) ? 1 : 0];
  });

  // The place of ui/pixi/backdrop.ts (Backdrop.place, the foyer). The home hangs the scene on its wheel, whose place comes out
  // of the whole layout (the window, Telegram's insets, the words' widths): this script cannot know it. So it keeps where the
  // home had the scene the last time in a window of this size, and hangs it there: the two are then one picture and nothing
  // moves at the end. A window the game has not been opened in gets the usual place of such a window, and slides once.
  // One record, of this build's look (D.v: another build may lay the home out differently). What is kept is trusted only as far
  // as it can be right: whole numbers of this window, the picture's own width, no farther than D.far from the usual place.
  function record() {
    try {
      var k = JSON.parse(localStorage.getItem(D.key));
      return k && k.v === D.v ? k : null;
    } catch (e) { return null; }
  }
  function kept(k, w, h, usual) {
    if (!k || k.w !== w || k.h !== h || !isFinite(k.x) || !isFinite(k.y)) return null;
    return Math.abs(k.bw - usual.w) <= 1 && Math.abs(k.x - usual.x) <= D.far && Math.abs(k.y - usual.y) <= D.far ? k : null;
  }
  // On a phone Telegram shows the page in its sheet first, then gives it the whole screen (index.html asks for it): the window
  // grows under this screen. Hung for the sheet, the scene stood small over a dark strip and was blown up at the end of the
  // loading (owner's recording 2026-12-23). So it is hung for the whole screen from the start and the window only uncovers it:
  // for the window of the last time, or the phone's own screen. A client that never grew it (the record says so) is left alone.
  var hash = new URLSearchParams(location.hash.slice(1));
  var grows = /^(ios|android|android_x)$/.test(hash.get("tgWebAppPlatform")) && parseFloat(hash.get("tgWebAppVersion")) >= 8; // not-look: the version of Telegram that has the whole screen
  // The window is this screen's own box, not innerHeight: on an iPhone that one can still name the old window after it has grown
  var size = function () { return { w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight }; };
  function toCome(k) {
    var n = size();
    if (!grows || n.w > n.h || n.w < screen.width * D.sheetW || (k && k.w === n.w && k.h === n.h)) return n;
    return k && k.w >= n.w && k.h >= n.h ? { w: k.w, h: k.h } : { w: Math.max(n.w, screen.width), h: Math.max(n.h, screen.height) };
  }
  function lay() {
    var r = record(), n = toCome(r), w = n.w, h = n.h, s = Math.max(w / D.w, h / D.h) * D.overscan, top = D.h * s * D.anchorY, bot = D.h * s * D.below;
    var F = D.focusY, cy = h * (w > h ? F.landscape : h < w * F.squatBelow ? F.squat : !grows ? F.portrait : h < w * F.whole.shortBelow ? F.whole.short : F.whole.tall), y = Math.max(h - bot, Math.min(top, cy));
    var usual = { x: w / 2 - (D.w * s) / 2, y: y - top, w: D.w * s, h: D.h * s }, k = kept(r, w, h, usual);
    box = k ? { x: k.x, y: k.y, w: usual.w, h: usual.h } : usual;
    pic.style.cssText = "left:" + box.x + "px;top:" + box.y + "px;width:" + box.w + "px;height:" + box.h + "px;"
  }
  lay();
  var grown = new ResizeObserver(lay);
  grown.observe(root);

  // Nothing of the game comes (its script is blocked or lost on the way: the light stood still for good, with no word of it): after
  // D.stuckS seconds without a sign of it the screen says so and offers to start over; if it comes after all, the words go. Counted in
  // ticks, not by the clock: a phone busy with the script has none
  var ticks = 0, words = root.querySelector(".stuck");
  function stopped(on) {
    root.classList.toggle("stopped", on);
    root.classList.toggle("lost", on);
  }
  function stuck() {
    var c = q.get("lang") || "";
    try { c = c || JSON.parse(new URLSearchParams(hash.get("tgWebAppData")).get("user")).language_code; } catch (e) { /* not in Telegram */ }
    c = (c || navigator.language || "ru").toLowerCase().slice(0, 2);
    var say = D.say[c] || D.say[c === "be" || c === "kk" ? "ru" : "en"];
    [].forEach.call(words.children, function (el, i) { el.textContent = say[i]; });
    if (c === "ar") words.dir = "rtl";
    stopped(true);
  }
  // Without a connection a reload leaves the player with the browser's error page: it waits for the page's address to answer
  var again = 0, up = false; // up: the game came after all
  function over() {
    clearTimeout(again);
    if (up) return;
    fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then(function (r) {
      if (r.status >= 500) throw r; // not-look: the server is not up yet
      if (!up) location.reload();
    }).catch(function () {
      clearTimeout(again);
      again = setTimeout(over, D.againMs);
    });
  }
  addEventListener("online", function () { if (again) over(); });
  words.querySelector("button").onclick = over;
  var guard = setInterval(function () { if (++ticks === D.stuckS) stuck(); }, D.tickMs);
  function alive() { if (ticks >= D.stuckS) stopped(false); ticks = 0; }
  function calm() { up = true; clearTimeout(again); clearInterval(guard); alive(); }
  addEventListener("error", function (e) {
    var t = e.target;
    if (t && t.tagName === "SCRIPT" && t.type === "module" && ticks < D.stuckS) { ticks = D.stuckS; stuck(); }
  }, true);

  // the light: p of its way, never back (--d on the screen = 1 - p, what the tests and a look in the browser read)
  var p = -1, from = D.steps.start, to = D.steps.lang, since = Date.now(), share = 0, order = ["start", "lang", "gl", "pics", "home"];
  // The bulbs and the room's light run on the browser's own clock (Web Animations of opacity and transform: the compositor keeps
  // them going while the game's script holds the page, seconds on a phone, when no timer of ours can run). The chase is laid
  // out for a usual loading of chaseMs: the bulbs up to the share cap come on in turn, the room brightens with them; the rest wait
  // for the game. When the page is free the loading steers it: ahead of the chase, it runs faster; at the end the rest runs on.
  var slow = +q.get("slow") || 1, T = D.chaseMs * slow;
  var dark = root.querySelector(".dark"), anims = [], ended = 0, endMs = 0;
  var bulbs = [].slice.call(root.querySelectorAll(".b")).sort(function (a, b) { return a.dataset.k - b.dataset.k; });
  var wide = "scale(" + D.halo + ")";
  function popAt(el, delay, size) {
    return el.animate([{ opacity: 0, transform: "scale(" + D.popFrom + ")" }, { opacity: 1, transform: size }], { duration: D.popMs, delay: delay, fill: "both", easing: "ease-out" });
  }
  var chase = []; // [bulb, its animation, its delay]
  bulbs.forEach(function (el) {
    if (+el.dataset.k > D.cap) return;
    var delay = (+el.dataset.k / D.cap) * T - D.popMs, a = popAt(el, delay, wide);
    anims.push(a);
    chase.push([el, a, delay]);
  });
  var room = dark.animate([{ opacity: D.dark0 }, { opacity: D.darkCap }], { duration: T, fill: "both" });
  anims.push(room);
  // the chase starts on the sharp stage (both pictures shown), or after artWaitMs over the blurred one if they are slow
  var going = false;
  anims.forEach(function (a) { a.pause(); });
  function go() {
    if (going) return;
    going = true;
    anims.forEach(function (a) { a.play(); });
  }
  setTimeout(go, D.artWaitMs);
  // Where an animation really is. The compositor runs the bulbs on its own clock while the game's script holds the page; the
  // page's clock (document.timeline, and so a.currentTime) stands still at the last frame until the script lets go, seconds on a
  // phone. Read that late, a time is behind what the screen shows: a speed or a start set from it took the lit bulbs back
  // (owner 2026-12-21, «огоньки сначала появляются потом откатываются и снова зажигаются»). performance.now() is the same
  // clock as the timeline's, and current.
  function at(a) {
    var t = a.currentTime || 0;
    return a.playState === "running" && a.startTime !== null ? Math.max(t, (performance.now() - a.startTime) * a.playbackRate) : t;
  }
  // The chase's speed, set only when it changes: each running animation keeps the moment it has reached on the screen
  var speed = 1;
  function rate(r) {
    if (r === speed) return;
    speed = r;
    anims.forEach(function (a) {
      if (a.playState === "finished") return;
      var run = a.playState === "running" && a.startTime !== null, t = at(a);
      a.playbackRate = r;
      if (run) a.startTime = performance.now() - t / r;
    });
  }
  function light(x) {
    if (x <= p) return;
    p = Math.min(x, 1);
    root.style.setProperty("--d", (1 - p).toFixed(3));
    if (ended) return;
    // where the chase should be for this much loading: a chase behind it runs on faster, one far ahead slows down
    var want = (Math.min(p, D.cap) / D.cap) * T, now = at(room);
    rate(want > now + D.catchMs ? D.fast : now > want + T * D.aheadShare ? D.slowRate : 1);
  }
  function creep() {
    var t = (Date.now() - since) / 1000;
    light(from + (to - from) * D.creep.share * Math.max(share, 1 - Math.exp(-t / D.creep.tau)));
  }
  var timer = setInterval(creep, D.creep.everyMs);
  creep();
  // the game is up
  function finish() {
    go();
    // the bulbs the chase has not reached yet come on now, one pair after another, all in litMs at most; the room comes to full
    // light over that time, and the halos go back to the home's size over the end of it
    var started = [], rest = [], pairs = [];
    chase.forEach(function (c) { if (at(c[1]) >= c[2]) started.push(c[0]); else c[1].cancel(); });
    bulbs.forEach(function (el) {
      if (started.indexOf(el) >= 0) return;
      rest.push(el);
      if (pairs.indexOf(el.dataset.k) < 0) pairs.push(el.dataset.k);
    });
    var every = Math.min(D.bulbMs, (D.litMs - D.popMs) / (pairs.length || 1)), run = pairs.length * every + D.popMs;
    // (a bulb still coming on when the halos begin to go comes on without one)
    var calm = Math.max(D.popMs, run - D.haloMs);
    rest.forEach(function (el) {
      var delay = (pairs.indexOf(el.dataset.k) + 1) * every, halo = delay + D.popMs <= calm;
      popAt(el, delay, halo ? wide : "none");
      if (halo) started.push(el);
    });
    // the room's light where the screen has it (its animation is linear), not the style of the page's last frame
    var op = D.dark0 + (D.darkCap - D.dark0) * Math.min(1, at(room) / T);
    room.cancel();
    dark.style.opacity = "0";
    dark.animate([{ opacity: op }, { opacity: 0 }], { duration: run, easing: "ease-in-out" });
    started.forEach(function (el) {
      el.animate([{ opacity: 1, transform: wide }, { opacity: 1, transform: "none" }], { duration: D.haloMs, delay: calm, fill: "forwards", easing: "ease-in-out" });
    });
    endMs = Math.max(run, calm + D.haloMs);
  }

  window.lbBoot = {
    step: function (name, part) {
      var i = order.indexOf(name);
      if (i < 0 || ended) return;
      alive();
      if (part !== undefined) { share = Math.max(share, part); return creep(); }
      from = D.steps[name]; to = D.steps[order[i + 1]] || 1; since = Date.now(); share = 0;
      light(from);
      if (name === "home") { ended = Date.now(); clearInterval(timer); root.classList.add("fin"); finish(); }
    },
    // `gone` is called once the screen is off the page (the home's parts come in then, on a stage that is seen)
    done: function (at, gone) {
      clearInterval(timer);
      calm();
      if (!root.parentNode) return gone && gone();
      leaving = true;
      // the game is ready under it: taps go through to the home while the screen fades
      root.style.pointerEvents = "none";
      grown.disconnect();
      if (at && box) {
        // already there (the place kept from the last time): nothing moves; else it slides there, once for this window
        if (Math.abs(at.x - box.x) > D.near || Math.abs(at.y - box.y) > D.near || Math.abs(at.w - box.w) > D.near) {
          pic.style.transform = "translate(" + (at.x - box.x) + "px," + (at.y - box.y) + "px) scale(" + at.w / box.w + ")";
        }
        var now = size();
        try { localStorage.setItem(D.key, JSON.stringify({ v: D.v, w: now.w, h: now.h, x: at.x, y: at.y, bw: at.w })); } catch (e) { /* no storage: the usual place next time */ }
      }
      // the last bulbs and the full light first, then the screen gives way to the home's own backdrop
      setTimeout(function () {
        root.classList.add("out");
        setTimeout(function () { root.remove(); if (gone) gone(); }, D.fadeMs);
      }, at ? Math.max(0, Math.max(D.holdMs, endMs) - (Date.now() - ended)) : 0);
    },
    // where the scene hangs now (the tests compare it with the home's)
    box: function () { return box; },
    // once done() is called, the scene is on its way out (it fades and is removed): a «no connection» screen put in it would go with
    // it, so then the screen stands on its own
    lost: function () {
      if (leaving || !root.parentNode) return null;
      calm(); // the game's own screen says what is wrong from here on
      root.classList.add("lost");
      return root;
    },
    found: function () { root.classList.remove("lost"); }
  };
})();
