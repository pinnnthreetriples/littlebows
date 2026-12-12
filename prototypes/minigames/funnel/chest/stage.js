// The older chest screen, shown under the drop scene (?st=drop) and the "why" sheet (?sheet=why): one large card on a pedestal,
// a strip of film with every video, and two tiles that decide the card in front.
import { D, E } from "../../ds/tokens.js";
import { LIVE } from "../../ds/env.js";
import { motion, intro } from "../../ds/motion.js";
import { gsap, $, $$, put, rigHTML, ribbon, lamp, small, qmark, sfx } from "../kit.js";
import { A, WEL, HOMEW, st, N, Z, app, top, chd, mk, mid, acts, fxl, whySheet, spray } from "./page.js";

// THE CHEST SCREEN IS A STAGE. The open chest hangs at the top and throws a beam of light down onto ONE large collector's card that
// floats over a pedestal: the video in question, chained and padlocked while it is undecided. Under the stage runs a strip of film with
// every video of the chest in its own frame; the card flies out of its frame and back into it. Two large tiles under the film are the
// whole choice: take the video, or sell it for a star try.
export function stage() {
  const motes = [1, 2, 3, 4, 5, 6, 7].map((n) => `<i class="mt m${n}"></i>`).join(""),
    ped = `<div class="ped"><i class="pgl"></i><img src="${A}st_base.png" alt=""><i class="prg"></i><i class="prg p2"></i></div>`;
  const stg = mk("stg", `<i class="beam"></i><i class="beam b2"></i>${motes}${ped}<i class="hgl"></i><div class="hero"></div>`);
  app.appendChild(stg);
  const hero = $(".hero", stg),
    film = mk("film", '<div class="fin"></div>'),
    fin = $(".fin", film);
  app.append(film, acts);
  let cur = Math.max(0, st.indexOf("l")),
    busy = false;
  // on a tall screen the stage is tall: the card and the pedestal grow to fill it
  const HZ = Math.max(0.84, Math.min(1.42, stg.clientHeight / 352, 1.5));
  stg.style.setProperty("--hz", HZ.toFixed(3));
  st.forEach((_, i) => {
    const f = document.createElement("button");
    f.className = "fr";
    f.innerHTML = `<img class="th" src="${A}pc_body.png" alt=""><span class="ic"></span><b>${i + 1}</b>`;
    f.onclick = () => swapTo(i);
    fin.appendChild(f);
  });
  if (N === 1) film.classList.add("one");
  // the card: frame, lit screen with the clapper (its own parts move), two chains and a padlock while locked, four rubies on the corners
  function face() {
    const s = st[cur],
      mark = s === "g" ? `<img class="ok" src="${A}ui_check.png" alt="">` : s === "s" ? '<span class="stamp"></span>' : "",
      gems = [1, 2, 3, 4].map((n) => `<img class="gem q${n}" src="${A}hb_ruby.png" alt="">`).join("");
    hero.dataset.st = s;
    hero.innerHTML = `<div class="hin k2"><div class="kart"><i class="hpl"></i><i class="kgl"></i><i class="kfl k1"></i><i class="kfl k2"></i><i class="kfl k3"></i></div>\
<span class="kv">${rigHTML("vid", 190)}</span>
${mark}<i class="kedge"></i><i class="shn"></i><i class="hfl"></i><span class="krb"></span>${gems}<i class="gt g1"></i><i class="gt g2"></i><i class="gt g3"></i></div>`;
    $(".krb", hero).appendChild(ribbon("ВИДЕО", s === "s" ? "empty" : "", 0.66));
    if (s === "s") put($(".stamp", hero), "ПРОДАНО", "btnViolet", 17);
  }
  // the film: every frame shows what became of its video; the strip slides so the current frame stays in sight
  function strip(fast) {
    [...fin.children].forEach((f, i) => {
      const s = st[i];
      f.dataset.st = s;
      f.classList.toggle("on", i === cur);
      $(".ic", f).innerHTML = `<img src="${A}${s === "l" ? "lk_body" : s === "g" ? "ui_check" : "tks_body"}.png" alt="">`;
    });
    const W = film.clientWidth || 358,
      L = N * 54 + 10,
      x = L <= W ? (W - L) / 2 : Math.max(W - L, Math.min(0, W / 2 - (cur * 54 + 32)));
    if (fast || !LIVE) gsap.set(fin, { x });
    else gsap.to(fin, { x, duration: D.long2, ease: E.outStrong });
  }
  function buttons() {
    const s = st[cur],
      taken = st.includes("g"),
      left = st.filter((v) => v === "l").length,
      canGet = !(WEL && taken);
    acts.replaceChildren();
    acts.classList.remove("wait");
    if (s === "l") {
      const duo = mk("duo"),
        tile = (c, ico, title, sub, style) => {
          const b = document.createElement("button");
          b.className = `ct ${c}`;
          b.innerHTML = `<i class="bgx"></i><i class="swp"></i><span class="col"><span class="ico">${ico}</span><span class="tt"></span><span class="sb2">${sub}</span></span>`;
          put($(".tt", b), title, style, 16);
          b.addEventListener("pointerdown", () => sfx.press());
          duo.appendChild(b);
          return b;
        };
      const g = tile("get", `<img src="${A}ui_chat.png" alt="">`, "ЗАБРАТЬ", canGet ? "видео придёт в чат" : "можно только одно", "btnGreen");
      if (canGet) g.onclick = take;
      else g.classList.add("dis");
      tile("sell", rigHTML("stk", 46), "ПРОДАТЬ", "+1 звёздная попытка", "btnViolet").onclick = sell;
      const q = qmark(30);
      q.classList.add("qq");
      q.onclick = () => whySheet.show();
      duo.appendChild(q);
      acts.appendChild(duo);
    } else {
      const pl = mk("plate");
      if (s === "g") pl.innerHTML = `<img class="ok2" src="${A}ui_check.png" alt=""><span class="sub">Видео уже в чате с ботом</span>`;
      else {
        pl.innerHTML = `${rigHTML("stk", 44)}<span class="t"></span>`;
        put($(".t", pl), "+1 ЗВЁЗДНАЯ ПОПЫТКА", "gold", 12.5);
      }
      acts.appendChild(pl);
      if (!left) {
        const star = top.S.tries > 0 || st.includes("s"),
          n = document.createElement("button");
        n.className = "main";
        lamp(n, star ? "К ЗВЁЗДАМ" : "К КОЛЕСУ", { idle: true, size: 17 });
        n.onclick = () => (location.href = new URL(star ? "../index.html?set=star" : HOMEW, location.href).href);
        acts.appendChild(n);
      } else {
        const n = small(`ДАЛЬШЕ · ОСТАЛОСЬ ${left}`, { size: 12 });
        n.classList.add("nx");
        n.onclick = () => swapTo(nextLocked());
        acts.appendChild(n);
      }
    }
    if (LIVE) motion.riseIn(acts.children);
  }
  const nextLocked = () => (st.indexOf("l", cur) >= 0 ? st.indexOf("l", cur) : st.indexOf("l"));
  // the card lands: rings run off the pedestal, its glow flares
  const land = () => {
    if (!LIVE) return;
    motion.ringOut($$(".prg", stg), { from: 0.5, to: 1.5, opacity: 0.9, duration: D.xlong2, stagger: 0.12 });
    gsap.fromTo($(".pgl", stg), { opacity: 1, scale: 1.3 }, { opacity: 0.6, scale: 1, duration: D.xlong1 });
  };
  // another video: the card shrinks into its frame of the film, the new one flies out of its own frame and lands over the pedestal
  function swapTo(i) {
    if (busy || i < 0 || i >= N || i === cur) return;
    if (!LIVE) {
      cur = i;
      draw();
      return;
    }
    busy = true;
    sfx.chip();
    const h = mid(hero),
      into = (f) => {
        const m = mid(f);
        return { x: (m.x - h.x) / Z / HZ, y: (m.y - h.y) / Z / HZ, scale: 0.16 / HZ, rotation: 0 };
      };
    gsap
      .timeline({
        onComplete: () => {
          busy = false;
        },
      })
      .to(hero, { ...into(fin.children[cur]), opacity: 0.3, duration: D.medium3, ease: E.in })
      .add(() => {
        cur = i;
        face();
        strip();
        buttons();
        gsap.set(hero, { ...into(fin.children[i]), opacity: 0.3 });
        gsap.fromTo(fin.children[i], { y: -7 }, { y: 0, duration: D.long3, ease: E.springStrong });
      })
      .to(hero, { x: 0, y: 0, scale: 1, opacity: 1, duration: D.long3, ease: E.pop }, "+=.12")
      .add(land, "-=.22");
  }
  // after a decision: the buttons change, and a moment later the next locked video comes forward by itself
  const after = () => {
    buttons();
    busy = false;
    const nx = nextLocked(),
      was = cur;
    if (nx >= 0 && !(WEL && st[was] === "g"))
      gsap.delayedCall(1.25, () => {
        if (!busy && cur === was) swapTo(nx);
      });
  };
  // "Забрать": the card shakes, turns edge-on, comes back lit and ticked in a spray of stars
  function take() {
    if (busy || st[cur] !== "l") return;
    if (!LIVE) {
      st[cur] = "g";
      draw();
      return;
    }
    busy = true;
    acts.classList.add("wait");
    const at = mid(hero);
    sfx.chip();
    gsap
      .timeline()
      .to(hero, { x: 5, duration: D.short1, repeat: 7, yoyo: true, ease: E.wave }, 0)
      .set(hero, { x: 0 }, 0.38)
      .add(() => spray(8, "fx_glint", at, 0.7), 0.4)
      .to(hero, { rotationY: 90, scale: 1.12, duration: D.medium3, ease: E.in }, 0.62)
      .add(() => {
        st[cur] = "g";
        face();
        strip();
        gsap.set(hero, { rotationY: -90 });
        sfx.win(1);
        spray(20, "fx_star", at, 1.2);
        gsap.fromTo($(".hfl", hero), { opacity: 0.95 }, { opacity: 0, duration: D.xlong1 });
        gsap.fromTo(
          $(".ok", hero),
          { scale: 3.4, opacity: 0, rotation: -40 },
          { scale: 1, opacity: 1, rotation: 0, duration: D.long1, delay: 0.3, ease: E.popStrong },
        );
        motion.bump(fin.children[cur], { from: 1.6, duration: D.xlong1, clearProps: "scale" });
      })
      .to(hero, { rotationY: 0, scale: 1, duration: D.long2, ease: E.pop })
      .add(land, "-=.2")
      .add(after);
  }
  // "Продать": the card spins away into a puff of stars, a star ticket is born in its place and flies up to the counter
  function sell() {
    if (busy || st[cur] !== "l") return;
    if (!LIVE) {
      st[cur] = "s";
      top.setTries(top.S.tries + 1);
      draw();
      return;
    }
    busy = true;
    acts.classList.add("wait");
    const at = mid(hero),
      to = mid($(".bal.tr", top.el) || top.el);
    sfx.chip();
    const tk = document.createElement("img");
    tk.src = `${A}tks_body.png`;
    tk.className = "tkf";
    fxl.appendChild(tk);
    gsap.set(tk, { x: at.x - 50, y: at.y - 30, scale: 0 });
    gsap
      .timeline()
      .to(hero, { rotationY: 720, scale: 0.08, duration: D.xlong1, ease: E.in }, 0.25)
      .to(hero, { opacity: 0, duration: D.short3 }, 0.78)
      .add(() => {
        spray(16, "fx_star", at, 1);
        sfx.win(1);
      }, 0.85)
      .to(tk, { scale: 1.25, rotation: -10, duration: D.medium4, ease: E.popStrong }, 0.85)
      .to(tk, { scale: 1.05, rotation: 6, duration: D.medium3, ease: E.wave }, 1.2)
      .to(tk, { x: to.x - 50, duration: D.xlong1, ease: E.in }, 1.5)
      .to(tk, { y: to.y - 30, duration: D.xlong1, ease: E.windup }, 1.5)
      .to(tk, { scale: 0.3, rotation: 300, duration: D.xlong1, ease: E.in }, 1.5)
      .add(() => {
        tk.remove();
        top.setTries(top.S.tries + 1);
        spray(8, "fx_glint", to, 0.5);
        st[cur] = "s";
        face();
        strip();
        gsap.set(hero, { rotationY: 0, scale: 0.4, opacity: 0 });
        motion.bump(fin.children[cur], { from: 1.6, duration: D.xlong1, clearProps: "scale" });
      }, 2.1)
      .to(hero, { scale: 1, opacity: 1, duration: D.long2, ease: E.pop }, 2.12)
      .slamIn(".hero .stamp", { from: 3, duration: D.medium3, immediateRender: false }, 2.3)
      .add(() => sfx.slam(), 2.62)
      .add(after, 2.65);
  }
  // a swipe over the card turns to the neighbour
  {
    let x0 = null;
    stg.addEventListener("pointerdown", (e) => {
      x0 = e.clientX;
    });
    addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) swapTo(cur + (dx < 0 ? 1 : -1));
    });
  }
  function draw() {
    face();
    strip(true);
    buttons();
  }
  draw();
  intro(
    gsap
      .timeline()
      .riseIn(top.el.children, { y: -30, duration: D.long1, stagger: 0.06 })
      .popIn(chd, { from: 0.4, duration: D.xlong1, ease: E.pop }, 0.1)
      .riseIn(".app > .rib", { y: -40, duration: D.long3, stagger: 0 }, 0.3)
      .riseIn([film, hero, acts], { y: 40, duration: D.long2, stagger: 0.1 }, 0.35),
  );
  return hero;
}
