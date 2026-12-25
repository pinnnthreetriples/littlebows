// The look of the end of «Тапай, заводи» (games/reels/windHole.ts): the watch, wound to the top, opens its dial and draws the whole screen into it, as a black hole would. The screen goes as velvet with a golden
// hem over the great clockwork that stands behind the watch, and that is an endless tunnel now: its rings run inwards, faster and faster, wound into a spiral (its paint: reelsWorks.ts). Then we
// go down it ourselves: its rings run out past us, it bends, a light burns at its end, and in it the theatre comes back, wound up as it went, and unwinds. It is never dark. Shares of the screen's height, times in s.
import { worksGlsl } from "./reelsWorks";

export const holeLook = {
  /** the picture of the screen: px of it a px of the page */ sharp: 1.5,
  /** the quad over the watch, in radii of its dial */ front: 1.75,
  /** the dial is so wide, heights of the screen: nothing but what is in it is seen */ all: 0.58,
} as const;

export const holeVertex = `#version 300 es
in vec2 aPosition;
out highp vec2 vUv;
uniform mat3 uProjectionMatrix;
void main() {
  vUv = aPosition * vec2(0.5, -0.5) + 0.5;
  gl_Position = vec4(aPosition.x, aPosition.y * -sign(uProjectionMatrix[1][1]), 0.0, 1.0);
}`;
export const holePaint = `#version 300 es
precision highp float;
in highp vec2 vUv;
out vec4 finalColor;
uniform sampler2D uScreen;
uniform vec4 uAt;
uniform vec4 uPull;
uniform vec4 uRun;
uniform vec4 uWay;
uniform float uFront;
const vec3 NIGHT = vec3(0.03, 0.012, 0.07), GOLD = vec3(1.0, 0.68, 0.16), PALE = vec3(1.0, 0.93, 0.72), RUBY = vec3(0.95, 0.06, 0.2);
${worksGlsl}
/** the screen as it was taken, in a hem of gold; where the clockwork stood there is a hole in it */
vec4 page(vec2 at) {
  vec2 d = min(at, 1.0 - at);
  float e = min(d.x * uAt.z, d.y) / (1.0 + 2.2 * uRun.z * min(uPull.x, 1.0)), hem = smoothstep(0.0, 0.08, uPull.x) * smoothstep(0.018, 0.013, e);
  // past its edge there is nothing of it
  if (e <= 0.0) return vec4(0.0);
  vec4 c = textureLod(uScreen, clamp(at, 0.0, 1.0), 0.0);
  return mix(c, vec4(mix(GOLD * 0.55, PALE, smoothstep(0.012, 0.004, abs(e - 0.008) * 2.0)), 1.0), hem) * smoothstep(0.0, 0.003, e);
}
void main() {
  vec2 p = (vUv - uAt.xy) * vec2(uAt.z, 1.0);
  // the way bends: the far end of it more than what is near; the dial does not
  float dial = length(p), R = uAt.w, open = R * uPull.y;
  // what the open dial of the quad in front hides is not worked out twice
  if (uFront < 0.5 && dial < open - 0.002) {
    finalColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  p -= uWay.xy * exp(-dot(p, p) * 7.0);
  float r = length(p), a = atan(p.y, p.x), k = uPull.x, on = smoothstep(0.0, 0.3, k), t = uRun.w, near = length(vec2(r, R * mix(0.3, 0.5, uRun.z)));
  // as water goes down a drain: what is near goes first and is drawn out, the corners go last; and the nearer the more it is wound, the way the hands turn
  float full = 0.45 * k, base = pow(near, 1.6), turn = 3.4 * log(1.0 + full / base) + 1.5 * k * min(k, 1.0);
  // it is torn into five arms that wind with it, the ones on top quicker than the ones between them
  float arm = sin((a - turn) * 5.0 + 1.2 * log(near)), fold = (0.72 * arm + 0.28 * sin((a - turn) * 13.0 + 1.0)) * (1.0 - 0.8 * uRun.z);
  // in front: the open dial, and how far the arms of the velvet run over the rim of the case down into it; the rest of that quad is clear
  float hole = 1.0, lap = 1.0, q0 = dial / R;
  if (uFront > 0.5) {
    hole = smoothstep(open + 0.002, open - 0.002, dial);
    lap = smoothstep(-0.25, 0.35, arm) * smoothstep(R * 1.75, R * 1.45, r) * smoothstep(0.08, 0.5, q0) * smoothstep(0.03, 0.16, k);
    if (hole <= 0.0 && lap <= 0.0) {
      finalColor = vec4(0.0);
      return;
    }
  }
  vec4 c = vec4(0.0);
  if (uPull.w < 1.0 && lap > 0.0) for (int i = 0; i < 5; i++) {
    float q = float(i) / 4.0 - 0.5, far = pow(base + full * (1.0 + 0.34 * fold * on + 0.2 * q), 0.625) * r / (near * uRun.y), z = a - turn - q * 0.12 * on;
    c += page(uAt.xy + vec2(cos(z), sin(z)) * far / vec2(uAt.z, 1.0)) / 5.0;
  }
  c.rgb = c.rgb * (1.0 + 0.5 * on * fold) + GOLD * 0.16 * on * max(0.0, fold) * c.a;
  // from afar it is a bright window
  c.rgb *= 1.0 + 0.55 * uRun.z * smoothstep(0.05, 0.9, k);
  c *= 1.0 - uPull.w;
  // the velvet lies over all of the tunnel here
  if (c.a * lap > 0.9995) {
    finalColor = vec4(uFront < 0.5 ? c.rgb : c.rgb / c.a * mix(0.25, 1.15, smoothstep(0.1, 1.05, q0)), 1.0);
    return;
  }
  // the tunnel: the light of its depth runs up its walls
  vec3 deep = works(r * uEye.w, a).rgb;
  float kk = min(k, 1.0), core = exp(-r * mix(16.0, 7.0, kk));
  deep = mix(deep, NIGHT, smoothstep(0.09, 0.015, r) * 0.85 * (1.0 - kk)) + mix(RUBY, GOLD, core) * core * on * 0.8;
  if (uWay.z > 0.0) {
    // we fly through it: a ring of lamps goes by with every round of the strip, gold and ruby by turns; the walls near us are lit by them
    float d = -log(max(r * uEye.w, 0.01) / uGear.z) / LEN + uGear.w, one = 0.5 + 0.5 * cos(2.0 * PI * d), lamps = pow(one, 26.0) * (0.45 + 0.55 * pow(0.5 + 0.5 * cos(a * 24.0), 6.0)), ruby = step(0.5, fract(d * 0.5 + 0.25));
    deep = deep * (1.0 - 0.22 * uWay.z + 0.6 * uWay.z * pow(one, 5.0)) + mix(PALE, vec3(1.0, 0.24, 0.3), ruby) * lamps * uWay.z * smoothstep(0.03, 0.2, r) * 0.9;
  }
  // the light at its end
  deep += (PALE * exp(-r * 30.0) * 1.4 + GOLD * exp(-r * 15.0) * 0.8 + RUBY * exp(-r * 6.0) * 0.4) * uWay.w;
  vec3 body;
  float all = 1.0;
  if (uFront < 0.5) {
    // the velvet throws its shadow on the metal under it
    body = deep * (1.0 - 0.45 * on * smoothstep(0.0, 1.0, c.a)) * (1.0 - c.a) + c.rgb;
  } else {
    // the open dial: the tunnel runs on down in it, a ring of light runs round its edge, rubies glint in it
    float rim = exp(-abs(dial - open) / (R * 0.035)), glint = pow(max(0.0, cos(a * 3.5 - t * 9.0)), 30.0);
    deep *= mix(0.45, 1.0, smoothstep(open, open * 0.6, dial));
    deep += GOLD * rim * (0.75 + 0.45 * cos(a * 2.0 - t * 15.0)) + mix(RUBY, PALE, 0.35) * rim * glint * 1.6;
    // the last of the screen goes over it
    deep += (PALE * exp(-abs(dial - open) / (R * 0.1)) + GOLD * exp(-abs(dial - open) / (R * 0.3)) * 0.6) * uRun.x;
    float over = c.a * lap;
    body = mix(deep, c.rgb / max(c.a, 0.001) * mix(0.25, 1.15, smoothstep(0.1, 1.05, q0)), over);
    all = max(hole, over);
  }
  finalColor = vec4(body * all, all);
}`;
