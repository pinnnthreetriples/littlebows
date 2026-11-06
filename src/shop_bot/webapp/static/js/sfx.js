// Synthesised sound effects (WebAudio) and Telegram haptics.
const tg = window.Telegram && window.Telegram.WebApp;
let AC;

export function unlock() {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
  } catch (e) { AC = null; }
  return AC;
}

function beep(f, d, type = 'sine', v = .15, f2) {
  const a = unlock();
  if (!a) return;
  const o = a.createOscillator(), gn = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, a.currentTime);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + d);
  gn.gain.setValueAtTime(v, a.currentTime);
  gn.gain.exponentialRampToValueAtTime(.001, a.currentTime + d);
  o.connect(gn).connect(a.destination);
  o.start();
  o.stop(a.currentTime + d);
}

function noise(d, v = .4, fq = 800) {
  const a = unlock();
  if (!a) return;
  const b = a.createBuffer(1, Math.floor(a.sampleRate * d), a.sampleRate), c = b.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / c.length, 2);
  const s = a.createBufferSource();
  s.buffer = b;
  const fl = a.createBiquadFilter();
  fl.type = 'lowpass';
  fl.frequency.value = fq;
  const gn = a.createGain();
  gn.gain.value = v;
  s.connect(fl).connect(gn).connect(a.destination);
  s.start();
}

export const SFX = {
  tick: () => beep(2400, .03, 'square', .035),
  thud: () => noise(.18, .55, 500),
  whoosh: () => beep(260, .4, 'sawtooth', .04, 1300),
  boom: () => { noise(.8, .9, 320); beep(90, .6, 'sine', .35, 30); },
  gem: k => beep(880 * Math.pow(1.26, k), .28, 'triangle', .14, 1760 * Math.pow(1.26, k)),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => beep(f, .45, 'triangle', .11), i * 90)),
  coin: () => { beep(1900, .07, 'square', .04); setTimeout(() => beep(2500, .11, 'square', .04), 60); },
};

const hf = tg && tg.HapticFeedback;
export const haptic = {
  impact: s => { try { hf && hf.impactOccurred(s); } catch (e) { /* no haptics */ } },
  notify: t => { try { hf && hf.notificationOccurred(t); } catch (e) { /* no haptics */ } },
};
