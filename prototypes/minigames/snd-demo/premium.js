// Premium sound set: every sound picked by ear (Gemini listened to 150 candidates) from free sources,
// layered, polished (EQ + compression) and levelled to LUFS targets; plus a looping background track.
// Sources and licences: premium/SOURCES.md. Patches the shared sfx object in place, so wheel.js,
// win.js and pressable() all use it.
import { sfx } from "../ds/fx.js";

const synth = { ...sfx };
const FILES = ["tick", "press", "launch", "tap", "turbo", "drum", "charge", "near", "stop", "whoosh", "count", "slam",
  "coin1", "coin2", "coin3", "chip", "lose", "win0", "win1", "win2", "win3"];
// Opus where the browser takes it (Chrome, Android, new Safari), AAC elsewhere
const EXT = new Audio().canPlayType('audio/webm; codecs="opus"') ? "webm" : "m4a";
// the background track (one for the game, one for the secret room); len = exact loop length in seconds (the encoder may pad the file's end)
const NIGHT = new URLSearchParams(location.search).has("night");
const TRACK = NIGHT ? { f: "m15", len: 60.032 } : { f: "m6", len: 47.482 };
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
    load(TRACK.f, 4, startMusic);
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
  const tr = TRACK, b = buf[tr.f];
  if (music || !b || muted) return;
  music = ac.createBufferSource();
  const trackGain = ac.createGain();
  music.buffer = b; music.loop = true; music.loopStart = 0; music.loopEnd = Math.min(tr.len, b.duration);
  music.connect(trackGain); trackGain.connect(musicBus);
  music.start(0, 0);
  const t = ac.currentTime;
  const from = Math.max(t, duckUntil); // if a win is playing, wait for it to end
  musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(0, t);
  musicBus.gain.setValueAtTime(0, from); musicBus.gain.linearRampToValueAtTime(MUSIC_GAIN, from + 2.5); // gentle fade-in
}

// lower the music under a big moment, then bring it back
function duck(level, hold) {
  if (!ac || !musicBus) return;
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
