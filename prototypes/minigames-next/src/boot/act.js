// The looped act of the loading screen: two spotlights chase a runaway gold star over the stage (owner 2026-12-16). Written
// into index.html right after loader.js (tools/boot-page.ts puts its numbers in place of __ACT__). The whole loop (three
// hops) is worked out once and given to the browser as ready keyframes of transform and opacity: its compositor plays them,
// so the star does not freeze while the game's script works. Places: x and y in hundredths of the act's width.
(function () {
  var A = __ACT__, DEG = 180 / Math.PI;
  var root = document.getElementById("lb-boot"), act = root.querySelector(".act"), imgs = [].slice.call(act.querySelectorAll("img"));
  var calm = matchMedia("(prefers-reduced-motion:reduce)").matches, unit = 1, low = false, size = 1, t0 = 0, runs = [];
  function all(s) { return [].slice.call(act.querySelectorAll(s)); }
  function ease(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
  function down(y) { return low ? y * A.low.flat + A.low.y : y + A.y; }

  // the star at `t`: it leans back from the light, crouches, jumps with a turn to the next place, lands and settles
  function star(t) {
    var n = Math.floor(t / A.beat), u = t / A.beat - n, m = ((n % 3) + 3) % 3, a = A.places[m], b = A.places[(m + 1) % 3], k = A.at;
    var lean = a[0] < 50 ? -A.lean : A.lean, s = { x: a[0], y: a[1], floor: a[1], turn: 0, sx: 1, sy: 1, air: 0, u: u, landed: 9 }, w, p;
    if (u < k.crouch) s.turn = lean * ease((u - k.lean) / 0.1) * (1 - ease((u - k.crouch) / 0.03 + 1));
    else if (u < k.jump) {
      w = ease((u - k.crouch) / (k.jump - k.crouch));
      s.sy = 1 - A.crouch * w; s.sx = 1 + A.crouch * 0.7 * w; s.turn = -lean * 0.5 * w;
    } else if (u < k.land) {
      p = (u - k.jump) / (k.land - k.jump);
      s.x += (b[0] - s.x) * p; s.floor += (b[1] - s.floor) * p;
      s.y = s.floor - 4 * A.hops[m] * p * (1 - p);
      s.turn = -lean * 0.5 * (1 - p) + (b[0] > a[0] ? 360 : -360) * p;
      s.air = Math.sin(Math.PI * p); s.sy = 1 + 0.25 * s.air; s.sx = 1 - 0.12 * s.air;
    } else {
      p = (u - k.land) / (1 - k.land); w = Math.exp(-p * 9) * Math.cos(p * 22);
      s.x = b[0]; s.y = s.floor = b[1]; s.sy = 1 - 0.3 * w; s.sx = 1 + 0.2 * w; s.landed = (u - k.land) * A.beat;
    }
    return s;
  }

  // what moves, back to front; `scene` gives their poses in the same order: [x, y, turn, width ×, height ×, opacity]
  var beams = all(".bm"), pools = all(".pl"), lamps = all(".lp"), sparks = all(".sp"), glint = all(".gt"), glow = all(".gw");
  var parts = beams.concat(pools, lamps, all(".sh"), sparks, all(".sg"), glint, glow);
  function scene(t) {
    var s = star(t), b = [], p = [], l = [], sp = [], lit = 0, i, k;
    for (i = 0; i < 2; i++) {
      // a lamp follows the star a little late; the beam starts in its glass, wherever the lamp is turned
      var d = star(t - A.late[i]), tx = d.x, ty = down(d.y), lx = A.lamps[i], ly = down(A.lampY), side = i ? -1 : 1, r = 0, X, Y, dx, dy, ph, c, z;
      for (k = 0; k < 3; k++) {
        c = Math.cos(r / DEG); z = Math.sin(r / DEG);
        X = lx + (A.glass[0] * side * c - A.glass[1] * z) * size; Y = ly + (A.glass[0] * side * z + A.glass[1] * c) * size;
        dx = tx - X; dy = ty - Y; ph = -Math.atan2(dx, dy) * DEG; r = ph + A.lampTurn * side;
      }
      var near = Math.max(0, 1 - Math.hypot(d.x - s.x, d.y - s.y) / 15);
      lit += near / 2;
      k = (Math.hypot(dx, dy) * 1.3 + 5) / A.beamLen;
      b.push([X, Y, ph, k, k, 0.9]);
      p.push([d.x, down(d.floor + 12), 0, size, size, 0.3 + 0.6 * near]);
      l.push([lx, ly, r, side * size, size, 1]);
    }
    for (i = 0; i < A.trail; i++) {
      var q = star(t - 0.03 * (i + 1));
      k = (1 - 0.06 * i) * size;
      sp.push([q.x + ((i % 3) - 1) * 2, down(q.y + i * 0.3), 0, k, k, q.air * (1 - i / A.trail)]);
    }
    for (i = 0; i < A.burst; i++) {
      var tl = s.landed, o = Math.max(0, 1 - tl / A.burstS), an = ((i / (A.burst - 1)) * 156 - 168) / DEG;
      k = (1.7 * o + 0.2) * size;
      sp.push([s.x + Math.cos(an) * 28 * Math.min(tl, 1), down(s.floor + 11 + Math.sin(an) * 36 * Math.min(tl, 1) + 60 * Math.min(tl * tl, 1)), 0, k, k, o]);
    }
    var w = (s.u - A.at.glint) / A.glintU, on = w > 0 && w < 1 ? Math.sin(w * Math.PI) : 0, g = 0.7 + 1.5 * on;
    w = w < 0 ? 0 : w > 1 ? 1 : w;
    return b.concat(p, l, [[s.x, down(s.floor + 12), 0, (1 - s.air * 0.35) * size, (1 - s.air * 0.35) * size, 0.55 - s.air * 0.25]], sp,
      [[s.x, down(s.y + (1 - s.sy) * 13 * (1 - s.air)), s.turn, s.sx * size, s.sy * size, 1]],
      [[A.star * (0.15 + 0.7 * w), A.star * (0.17 + 0.55 * w), w * 90, g, g, on]],
      [[A.star / 2, A.star / 2, 0, 1, 1, 0.1 + 0.5 * lit]]);
  }
  function css(p) {
    return "translate(" + (p[0] * unit).toFixed(1) + "px," + (p[1] * unit).toFixed(1) + "px) rotate(" + p[2].toFixed(1) + "deg) scale(" + p[3].toFixed(3) + "," + p[4].toFixed(3) + ")";
  }

  function play() {
    if (!root.parentNode) return removeEventListener("resize", play);
    runs.forEach(function (r) { r.cancel(); });
    runs = [];
    low = innerWidth > innerHeight * 1.2; size = low ? A.low.size : 1; unit = act.offsetWidth / 100;
    if (calm) return scene(A.still).forEach(function (p, i) { parts[i].style.transform = css(p); parts[i].style.opacity = p[5]; });
    var span = A.beat * 3, n = Math.round(span * A.fps), frames = parts.map(function () { return []; }), turn = [], i, j;
    for (i = 0; i <= n; i++) {
      var now = scene((i / n) * span);
      for (j = 0; j < parts.length; j++) {
        var p = now[j], f = frames[j];
        // the shortest way from the last turn: between two keyframes nothing spins back
        if (i) p[2] -= Math.round((p[2] - turn[j]) / 360) * 360;
        turn[j] = p[2];
        p.at = i / n;
        // unseen for a while: its first and last moment are enough
        if (f.length > 1 && !p[5] && !f[f.length - 1][5] && !f[f.length - 2][5]) f.pop();
        f.push(p);
      }
    }
    parts.forEach(function (el, k) {
      var run = el.animate(frames[k].map(function (p) { return { offset: p.at, transform: css(p), opacity: p[5].toFixed(3) }; }), { duration: span * 1000, iterations: Infinity });
      run.currentTime = Date.now() - t0;
      runs.push(run);
    });
  }

  // the foyer's two pictures first; then the act's own four, and it starts when all of them are here
  root.addEventListener("art", function () {
    var left = imgs.length;
    imgs.forEach(function (im) {
      im.onload = function () {
        if (--left || !root.parentNode || root.classList.contains("fin")) return;
        t0 = Date.now();
        play();
        addEventListener("resize", play);
        root.classList.add("acting");
      };
      im.src = A.art + im.dataset.a + (root.dataset.sharp ? "@2x" : "") + ".webp";
    });
  });
})();
