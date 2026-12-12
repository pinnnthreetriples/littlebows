// Premium sound set: every sound picked by ear (Gemini listened to 150 candidates) from free sources,
// layered, polished (EQ + compression) and levelled to LUFS targets; plus a looping background track.
// Sources and licences: premium/SOURCES.md. Patches the shared sfx object in place, so wheel.js,
// win.js and pressable() all use it.
import { color } from "../ds/tokens.js";
import { sfx } from "../ds/fx.js";

const synth = { ...sfx };
const FILES = ["tick", "press", "launch", "tap", "turbo", "drum", "charge", "near", "stop", "whoosh", "count", "slam",
  "coin1", "coin2", "coin3", "chip", "lose", "win0", "win1", "win2", "win3"];
// Opus where the browser takes it (Chrome, Android, new Safari), AAC elsewhere
const EXT = new Audio().canPlayType('audio/webm; codecs="opus"') ? "webm" : "m4a";
// background tracks to choose from; len = exact loop length in seconds (the encoder may pad the file's end)
const TRACKS = [
  { f: "m6", name: "Карнавал — самба", len: 47.482 },
  { f: "m7", name: "Лаунж — босса-нова с флейтой", len: 102.531 },
  { f: "m12", name: "Поп-диско", len: 78.141 },
  { f: "m15", name: "Сказочный оркестр", len: 60.032 },
  { f: "m16", name: "Закатный хаус", len: 80.001 },
  { f: "music", name: "Фанк (прошлый)", len: 93.376 },
];
// the secret room has its own music: the fairy-tale orchestra
const NIGHT = new URLSearchParams(location.search).has("night");
let cur = NIGHT ? 3 : Math.max(0, Math.min(TRACKS.length - 1, +(localStorage.getItem("sndTrack") ?? 0) || 0));
let trackGain = null, paused = localStorage.getItem("sndMusicOff") === "1", startedAt = 0, resumeAt = 0;
const MUSIC_GAIN = .8;
// how long each win holds the music down (s)
const WIN_LEN = [2.0, 3.0, 5.7, 7.0];

let ac = null, bus = null, musicBus = null, muted = false, tickAt = 0, coinN = 0, music = null, duckUntil = 0;
const buf = {};

function ctx() {
  if (muted) return null;
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor(); // glue: keeps layered wins from clipping on phone speakers
    comp.threshold.value = -10; comp.ratio.value = 3; comp.attack.value = .003; comp.release.value = .15;
    comp.connect(ac.destination);
    bus = ac.createGain(); bus.gain.value = 1; bus.connect(comp);
    musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(comp);
    for (const f of FILES) load(f, 4);
    load(TRACKS[cur].f, 4, startMusic);
    document.addEventListener("visibilitychange", () => { if (!ac) return; document.hidden ? ac.suspend() : (!muted && ac.resume()); });
  }
  if (ac.state === "suspended" && !document.hidden) ac.resume();
  return ac;
}

// fetch one sound; on a network hiccup try again a few times
function load(f, left, done) {
  fetch(`snd-demo/premium/${f}.${EXT}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then((d) => ac.decodeAudioData(d)).then((b) => { buf[f] = b; if (done) done(); })
    .catch(() => { if (left > 1) setTimeout(() => load(f, left - 1, done), 800); });
}

function startMusic() {
  const tr = TRACKS[cur], b = buf[tr.f];
  if (music || !b || muted || paused) return;
  music = ac.createBufferSource(); trackGain = ac.createGain();
  music.buffer = b; music.loop = true; music.loopStart = 0; music.loopEnd = Math.min(tr.len, b.duration);
  music.connect(trackGain); trackGain.connect(musicBus);
  const off = resumeAt % music.loopEnd; resumeAt = 0; music.start(0, off); startedAt = ac.currentTime - off;
  const t = ac.currentTime;
  const from = Math.max(t, duckUntil); // if a win is playing, wait for it to end
  musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(0, t);
  musicBus.gain.setValueAtTime(0, from); musicBus.gain.linearRampToValueAtTime(MUSIC_GAIN, from + 2.5); // gentle fade-in
}

// lower the music under a big moment, then bring it back
function duck(level, hold) {
  if (!ac || !musicBus || paused) return;
  const t = ac.currentTime, g = musicBus.gain;
  duckUntil = Math.max(duckUntil, t + hold);
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(MUSIC_GAIN * level, t + .15);
  g.setValueAtTime(MUSIC_GAIN * level, duckUntil);
  g.linearRampToValueAtTime(MUSIC_GAIN, duckUntil + 1.2);
}

function play(name, { g = 1, rate = 1, at = 0 } = {}) {
  const a = ctx(); if (!a || !buf[name]) return false;
  const s = a.createBufferSource(), v = a.createGain();
  s.buffer = buf[name]; s.playbackRate.value = rate; v.gain.value = g;
  s.connect(v); v.connect(bus); s.start(a.currentTime + at);
  return true;
}
const jit = (k) => 1 + (Math.random() * 2 - 1) * k;

Object.assign(sfx, {
  unlock: () => { ctx(); startMusic(); synth.unlock(); },
  mute: (m) => {
    muted = m; synth.mute(m);
    if (m && ac) { ac.suspend(); } else if (!m) { ctx(); startMusic(); }
  },
  press: () => play("press", { rate: jit(.03) }) || synth.press(),
  release: () => {},
  tick: (speed) => {
    const a = ctx(); if (!a) return;
    if (a.currentTime - tickAt < .04) return; // at most ~25 clicks a second
    tickAt = a.currentTime;
    // fast: lighter and higher; slow: each click heavier
    if (!play("tick", { g: .5 + .5 * (1 - speed), rate: (0.92 + speed * .18) * jit(.05) })) synth.tick(speed);
  },
  launch: () => play("launch") || synth.launch(),
  tap: (n) => play("tap", { g: .9, rate: Math.pow(2, Math.min(n, 12) / 12) * jit(.01) }) || synth.tap(n),
  turbo: () => play("turbo") || synth.turbo(),
  drum: (k) => play("drum", { g: .55 + .45 * Math.min(1, k), rate: 1 + .12 * Math.min(1, k) }) || synth.drum(k),
  charge: () => { duck(.4, 2.4); return play("charge") || synth.charge(); },
  near: () => play("near") || synth.near(),
  stop: () => play("stop") || synth.stop(),
  whoosh: () => play("whoosh", { rate: jit(.04) }) || synth.whoosh(),
  count: (k) => play("count", { rate: 1 + Math.min(1, k) * .5 }) || synth.count(k),
  slam: () => play("slam") || synth.slam(),
  coin: () => play(`coin${(coinN++ % 3) + 1}`, { rate: jit(.04) }) || synth.coin(),
  chip: () => play("chip", { rate: jit(.02) }) || synth.chip(),
  lose: () => { duck(.7, 2.0); return play("lose") || synth.lose(); },
  win: (tier) => {
    const t = Math.max(0, Math.min(3, tier));
    duck([.55, .45, .3, .2][t], WIN_LEN[t]);
    if (!play(`win${t}`)) synth.win(tier);
  },
});

// switch the background track: old one fades out, new one fades in
function pickTrack(i) {
  cur = (i + TRACKS.length) % TRACKS.length; localStorage.setItem("sndTrack", cur); label(); resumeAt = 0;
  if (paused) return;
  const a = ctx(); if (!a) return;
  if (music) {
    const old = music, og = trackGain, t = a.currentTime;
    og.gain.setValueAtTime(og.gain.value, t); og.gain.linearRampToValueAtTime(0, t + .8); old.stop(t + .85);
    music = null;
  }
  const f = TRACKS[cur].f, want = cur;
  const go = () => { if (cur !== want || music) return; startMusic(); const t = a.currentTime; trackGain.gain.setValueAtTime(0, t); trackGain.gain.linearRampToValueAtTime(1, t + .8);
    if (musicBus.gain.value < .05 && t >= duckUntil) { musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(MUSIC_GAIN, t); } };
  buf[f] ? go() : load(f, 4, go);
}

// pause / resume the background music only; sounds keep playing. Resumes where it stopped.
function toggleMusic() {
  paused = !paused; localStorage.setItem("sndMusicOff", paused ? "1" : "0"); label();
  const a = ctx(); if (!a) return;
  if (paused) {
    if (music) {
      const old = music, t = a.currentTime;
      resumeAt = t - startedAt;
      musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(musicBus.gain.value, t); musicBus.gain.linearRampToValueAtTime(0, t + .4);
      old.stop(t + .45); music = null;
    }
  } else {
    buf[TRACKS[cur].f] ? startMusic() : load(TRACKS[cur].f, 4, startMusic);
  }
}

// test-only switcher on top of the game: ‹ name › ⏸
let lab = null;
let pbtn = null;
function label() {
  if (lab) lab.textContent = `♪ ${cur + 1}/${TRACKS.length} · ${TRACKS[cur].name}`;
  if (pbtn) pbtn.textContent = paused ? "▶" : "⏸";
}
// Collapsed: a small round ♪ button in the top-left corner. Tap opens a panel below it with ‹ name › ⏸.
// Hidden entirely while a win screen is open or the wheel is spinning/zoomed, so it never covers the game.
function picker() {
  const wrap = document.createElement("div");
  wrap.style.cssText = `position:fixed;left:10px;top:${NIGHT ? 58 : 10}px;z-index:9999;display:flex;flex-direction:column;align-items:flex-start;gap:6px;transition:opacity .2s`;
  const round = `border:0;border-radius:50%;background:linear-gradient(${color("gold-6")},${color("gold-10")});color:${color("orange-9")};font:800 15px system-ui;box-shadow:0 3px 10px ${color("black", .35)}`;
  const fab = document.createElement("button"); fab.textContent = "♪"; fab.title = "Выбор музыки"; fab.style.cssText = `width:36px;height:36px;${round};opacity:.85`;
  const panel = document.createElement("div");
  panel.style.cssText = `display:none;align-items:center;gap:6px;padding:6px 8px;border-radius:18px;background:${color("ink-3", .88)};color:${color("white")};` +
    `font:600 12px system-ui;box-shadow:0 4px 14px ${color("black", .35)};backdrop-filter:blur(6px)`;
  const btn = (t, d, fn) => { const b = document.createElement("button"); b.textContent = t; b.style.cssText = `width:28px;height:28px;${round}`;
    b.onclick = (e) => { e.stopPropagation(); fn ? fn() : pickTrack(cur + d); }; return b; };
  lab = document.createElement("span"); lab.style.cssText = "min-width:170px;text-align:center;white-space:nowrap";
  pbtn = btn("⏸", 0, toggleMusic); pbtn.title = "Музыка: пауза / играть";
  panel.append(btn("‹", -1), lab, btn("›", 1), pbtn);
  let open = false;
  const setOpen = (v) => { open = v; panel.style.display = v ? "flex" : "none"; fab.textContent = v ? "✕" : "♪"; };
  fab.onclick = (e) => { e.stopPropagation(); setOpen(!open); };
  wrap.append(fab, panel); document.body.appendChild(wrap); label();
  // hide while a win screen is up or the wheel is spinning / zoomed in
  const busy = () => {
    const w = document.querySelector("#stage .win");
    if (w && w.isConnected && getComputedStyle(w).display !== "none" && getComputedStyle(w).visibility !== "hidden") return true;
    const S = window.lbTest?.S; return !!S && (S.spinning || S.z > .02);
  };
  setInterval(() => { const b = busy(); if (b && open) setOpen(false); wrap.style.opacity = b ? "0" : "1"; wrap.style.pointerEvents = b ? "none" : "auto"; }, 150);
}
document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", picker) : picker();

window.SND_DEMO = { files: [...FILES, ...TRACKS.map((t) => t.f)], pickTrack, tracks: TRACKS, buf, ext: EXT, toggleMusic, state: () => ({ ctx: ac?.state, music: !!music, paused, track: TRACKS[cur].f, musicGain: musicBus ? +musicBus.gain.value.toFixed(2) : null }) };
