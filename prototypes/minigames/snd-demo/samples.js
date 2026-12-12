// Sound test: swaps the synthesised sounds of fx.js for recorded samples from the free
// "Lucky Draw" demo (Core Systems Asset Factory, royalty free, see snd/LICENSE.txt).
// It patches the shared sfx object in place, so wheel.js, win.js and pressable() all use it.
// Sounds the demo does not have (drum, charge, lose) stay synthesised.
import { sfx } from "../fx.js";

const synth = { ...sfx };
const FILES = ["wheel_medium_medium_loop", "wheel_medium_spin_start", "wheel_medium_stop", "win_1", "win_3", "symbol_match_1",
  "card_match", "card_pick_up_01", "cell_reveal_01", "dauber_stamp_01", "scratch_coin_down_01", "ticket_draw_01",
  "ball_settle_01", "ball_gate_release_01"];
// four single pointer clicks cut out of the wheel loop (one click every ~0.143 s), used round robin
const CLICKS = [0.049, 0.334, 0.620, 0.907];

let ac = null, bus = null, muted = false, lastClick = -1, clickAt = 0;
const buf = {};

function ctx() {
  if (muted) return null;
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    bus = ac.createGain(); bus.gain.value = .8; bus.connect(ac.destination);
    for (const f of FILES) fetch(`snd-demo/snd/${f}.wav`).then((r) => r.arrayBuffer()).then((d) => ac.decodeAudioData(d)).then((b) => { buf[f] = b; }).catch(() => {});
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}

// play a sample: rate shifts pitch, offset/dur cut a piece of it, at delays it
function play(name, { g = 1, rate = 1, offset = 0, dur = 0, at = 0 } = {}) {
  const a = ctx(); if (!a || !buf[name]) return false;
  const s = a.createBufferSource(), v = a.createGain(), t = a.currentTime + at;
  s.buffer = buf[name]; s.playbackRate.value = rate; v.gain.value = g;
  s.connect(v); v.connect(bus);
  if (dur) { v.gain.setValueAtTime(g, t + dur - .012); v.gain.linearRampToValueAtTime(0, t + dur); s.start(t, offset, dur); } else s.start(t, offset);
  return true;
}
const jitter = (k) => 1 + (Math.random() * 2 - 1) * k;

Object.assign(sfx, {
  unlock: () => { ctx(); synth.unlock(); },
  mute: (m) => { muted = m; synth.mute(m); },
  press: () => play("cell_reveal_01", { g: .7, rate: jitter(.03) }) || synth.press(),
  release: () => {},
  tick: (speed) => {
    const a = ctx(); if (!a) return;
    if (a.currentTime - clickAt < .038) return; // no buzz at high speed
    clickAt = a.currentTime;
    let i; do i = Math.floor(Math.random() * CLICKS.length); while (i === lastClick); lastClick = i;
    if (!play("wheel_medium_medium_loop", { g: .55 + .45 * (1 - speed), rate: (1.05 + speed * .2) * jitter(.04), offset: CLICKS[i], dur: .085 })) synth.tick(speed);
  },
  launch: () => play("wheel_medium_spin_start", { g: 1 }) || synth.launch(),
  tap: (n) => play("scratch_coin_down_01", { g: .8, rate: Math.pow(2, Math.min(n, 12) / 12) }) || synth.tap(n),
  turbo: () => (play("ball_gate_release_01", { g: .9, rate: 1.2 }), play("win_1", { g: .6, rate: 1.5, at: .08 })) || synth.turbo(),
  near: () => play("ball_settle_01", { g: .8 }) || synth.near(),
  stop: () => play("wheel_medium_stop", { g: 1 }) || synth.stop(),
  whoosh: () => play("ticket_draw_01", { g: .6, rate: 1.15 }) || synth.whoosh(),
  count: (k) => play("cell_reveal_01", { g: .35, rate: 1 + k * .6 }) || synth.count(k),
  slam: () => play("dauber_stamp_01", { g: .9 }) || synth.slam(),
  coin: () => play("scratch_coin_down_01", { g: .3, rate: 1.3 * jitter(.08) }) || synth.coin(),
  chip: () => play("card_pick_up_01", { g: .7 }) || synth.chip(),
  win: (tier) => {
    const t = Math.max(0, Math.min(3, tier));
    const ok = [() => play("win_1"), () => (play("symbol_match_1"), play("win_1", { at: .12 })),
      () => (play("symbol_match_1"), play("win_3", { at: .1 })), () => (play("card_match"), play("win_3", { at: .25 }), play("win_3", { at: 1.1, rate: 1.5, g: .7 }))][t]();
    if (!ok) synth.win(tier);
  },
});

// tell the page which build this is
window.SND_DEMO = { files: FILES, buf };
