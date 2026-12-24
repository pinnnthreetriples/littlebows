// The look of the end of «Тапай, заводи» (games/reels/windHole.ts): the watch, wound to the top, opens its dial and draws the whole screen into it, as a black hole would. The screen goes as velvet with a golden
// hem over the great clockwork that stands behind the watch, and that is an endless tunnel now: its rings run inwards, faster and faster, wound into a spiral (its paint: reelsWorks.ts). At the end the dark closes
// round it like the iris of a stage light, to one point. Shares of the screen's height, times in s.
import { worksGlsl } from "./reelsWorks";

export const holeLook = {
  /** the picture of the screen: px of it a px of the page */ sharp: 1.5,
  /** the quad over the watch, in radii of its dial */ front: 1.75,
  /** how far the light of the last blow runs, heights of the screen */ nova: 1.25,
  /** the iris stands so wide open */ wide: 0.72,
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
uniform float uFront;
const vec3 NIGHT = vec3(0.03, 0.012, 0.07), GOLD = vec3(1.0, 0.68, 0.16), PALE = vec3(1.0, 0.93, 0.72), RUBY = vec3(0.95, 0.06, 0.2);
${worksGlsl}
/** the screen as it was taken, in a hem of gold; where the clockwork stood there is a hole in it */
vec4 page(vec2 at) {
  vec2 d = min(at, 1.0 - at);
  float e = min(d.x * uAt.z, d.y), hem = smoothstep(0.0, 0.08, uPull.x) * smoothstep(0.018, 0.013, e);
  vec4 c = texture(uScreen, clamp(at, 0.0, 1.0));
  return mix(c, vec4(mix(GOLD * 0.55, PALE, smoothstep(0.012, 0.004, abs(e - 0.008) * 2.0)), 1.0), hem) * smoothstep(0.0, 0.003, e);
}
void main() {
  vec2 p = (vUv - uAt.xy) * vec2(uAt.z, 1.0);
  float r = length(p), a = atan(p.y, p.x), k = uPull.x, on = smoothstep(0.0, 0.3, k), t = uRun.w, R = uAt.w, near = max(r, R * 0.3);
  // as water goes down a drain: what is near goes first and is drawn out, the corners go last; and the nearer the more it is wound, the way the hands turn
  float full = 0.45 * k, base = pow(near, 1.6), turn = 3.4 * log(1.0 + full / base) + 1.5 * k * k;
  // it is torn into five arms that wind with it, the ones on top quicker than the ones between them
  float arm = sin((a - turn) * 5.0 + 1.2 * log(near)), fold = 0.72 * arm + 0.28 * sin((a - turn) * 13.0 + 1.0);
  vec4 c = vec4(0.0);
  if (uPull.w < 1.0) for (int i = 0; i < 5; i++) {
    float q = float(i) / 4.0 - 0.5, far = pow(base + full * (1.0 + 0.34 * fold * on + 0.2 * q), 0.625) * r / near, z = a - turn - q * 0.12 * on;
    c += page(uAt.xy + vec2(cos(z), sin(z)) * far / vec2(uAt.z, 1.0)) / 5.0;
  }
  c.rgb = c.rgb * (1.0 + 0.5 * on * fold) + GOLD * 0.16 * on * max(0.0, fold) * c.a;
  c *= 1.0 - uPull.w;
  // the tunnel: the light of its depth runs up its walls
  vec3 deep = works(r * uEye.w, a).rgb;
  float core = exp(-r * mix(16.0, 7.0, k));
  deep = mix(deep, NIGHT, smoothstep(0.09, 0.015, r) * 0.85 * (1.0 - k)) + mix(RUBY, GOLD, core) * core * on * 0.8;
  vec3 body;
  float all = 1.0;
  if (uFront < 0.5) {
    // the velvet throws its shadow on the metal under it
    body = deep * (1.0 - 0.45 * on * smoothstep(0.0, 1.0, c.a)) * (1.0 - c.a) + c.rgb;
    // the dark closes round it, a ring of light at its edge
    float iris = uRun.x, in_ = iris - r, rays = 0.6 + 0.4 * sin(a * 17.0 + t * 5.0) * sin(a * 11.0 - t * 8.0);
    if (iris < ${holeLook.wide.toFixed(2)}) body = mix(NIGHT * 0.4, body, smoothstep(-0.004, 0.012, in_)) + mix(RUBY, PALE, exp(-abs(in_) * 90.0)) * exp(-abs(in_) * mix(60.0, 9.0, step(in_, 0.0)) / rays) * 0.95;
    float ring = uPull.z;
    if (ring > 0.0) {
      // the blow: a ring of gold, ruby before it; within it the reels are back
      float d = r - ring, wide = 0.03 + ring * 0.12 + 0.02 * pow(max(0.0, sin(a * 12.0 + 2.0 * sin(a * 5.0))), 4.0), shine = smoothstep(wide, 0.0, abs(d)) * smoothstep(1.2, 0.55, ring);
      all = smoothstep(-wide * 0.2, wide * 0.1, d);
      body = mix(body * (1.0 + 0.5 * smoothstep(0.7, 0.0, ring)), mix(d > 0.0 ? RUBY : GOLD, PALE, smoothstep(wide * 0.45, 0.0, abs(d))), shine);
      all = max(all, shine);
    }
  } else {
    // the open dial: the tunnel runs on down in it, a ring of light runs round its edge, rubies glint in it
    float open = R * uPull.y, q = r / R, rim = exp(-abs(r - open) / (R * 0.035)), glint = pow(max(0.0, cos(a * 3.5 - t * 9.0)), 30.0);
    deep *= mix(0.45, 1.0, smoothstep(open, open * 0.6, r));
    deep += GOLD * rim * (0.75 + 0.45 * cos(a * 2.0 - t * 15.0)) + mix(RUBY, PALE, 0.35) * rim * glint * 1.6;
    float hole = smoothstep(open + 0.002, open - 0.002, r);
    // and the arms of the velvet run over the rim of the case down into it
    float over = c.a * smoothstep(-0.25, 0.35, arm) * smoothstep(R * 1.75, R * 1.45, r) * smoothstep(0.08, 0.5, q) * smoothstep(0.03, 0.16, k);
    body = mix(deep, c.rgb / max(c.a, 0.001) * mix(0.25, 1.15, smoothstep(0.1, 1.05, q)), over);
    all = max(hole, over);
  }
  // the last point of light: a heart and a cross of rays
  float star = uRun.y;
  if (star > 0.0 && uFront < 0.5) {
    float cross = exp(-abs(p.y) * 240.0 / star) * exp(-abs(p.x) * 5.0 / star) + exp(-abs(p.x) * 240.0 / star) * exp(-abs(p.y) * 3.0 / star);
    body += PALE * (cross + smoothstep(0.035, 0.008, r / max(star, 0.05))) + GOLD * exp(-r * 24.0 / star);
  }
  finalColor = vec4(body * all, all);
}`;
