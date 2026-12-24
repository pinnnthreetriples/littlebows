// The look of the end of «Тапай, заводи» (games/reels/windHole.ts): the watch, wound to the top, opens its dial and draws the whole screen into it, as a black hole would. The screen goes as velvet with
// a golden hem; what is behind it is the watch's own dial wound into an endless spiral, sapphire and gold. Both paints are here, for every number in them is a look. Shares of the screen's height, times in s.
type Pair = readonly [number, number];

export const holeLook = {
  /** the picture of the screen: px of it a px of the page */ sharp: 1.5,
  /** the quad over the watch, in radii of its dial */ front: 1.75,
  /** the ring of the dial that is wound into the spiral: shares of its radius, from the lip of its window to the minutes */ ring: [0.497, 0.968] as Pair,
  /** how far the light of the last blow runs, heights of the screen */ nova: 1.25,
} as const;

const f = (n: number): string => n.toFixed(4);
export const holeVertex = `
in vec2 aPosition;
out highp vec2 vUv;
uniform mat3 uProjectionMatrix;
void main() {
  vUv = aPosition * vec2(0.5, -0.5) + 0.5;
  gl_Position = vec4(aPosition.x, aPosition.y * -sign(uProjectionMatrix[1][1]), 0.0, 1.0);
}`;
export const holePaint = `
precision highp float;
in highp vec2 vUv;
out vec4 finalColor;
uniform sampler2D uScreen;
uniform sampler2D uDial;
uniform vec4 uFrame;
uniform vec4 uAt;
uniform vec4 uPull;
uniform vec4 uRun;
uniform float uFront;
const float TAU = 6.2831853, LEN = ${f(Math.log(holeLook.ring[1] / holeLook.ring[0]))};
const vec3 NIGHT = vec3(0.016, 0.02, 0.1), GOLD = vec3(1.0, 0.68, 0.16), PALE = vec3(1.0, 0.93, 0.72), RUBY = vec3(0.95, 0.06, 0.2);
/** the dial, wound into itself without an end; it runs inwards as \`uRun.x\` grows and turns with \`uRun.y\` */
vec3 face(float r, float a, float more) {
  float q = ${f(holeLook.ring[0])} * exp(fract(log(max(r, 0.0001) / uAt.w) / LEN + a / TAU + uRun.x + more) * LEN), b = a + uRun.y;
  return texture(uDial, uFrame.xy + uFrame.zw * q * vec2(cos(b), sin(b))).rgb;
}
vec3 spiral(float r, float a) {
  float fast = uRun.z;
  return (face(r, a, 0.0) * 2.0 + face(r, a, 0.03 * fast) + face(r, a, 0.06 * fast)) / 4.0;
}
/** the screen as it was taken, in a hem of gold */
vec4 screen(vec2 at) {
  vec2 d = min(at, 1.0 - at);
  float e = min(d.x * uAt.z, d.y);
  vec3 c = texture(uScreen, clamp(at, 0.0, 1.0)).rgb;
  c = mix(mix(GOLD * 0.55, PALE, smoothstep(0.012, 0.004, abs(e - 0.008) * 2.0)), c, mix(1.0, smoothstep(0.013, 0.018, e), smoothstep(0.0, 0.08, uPull.x)));
  return vec4(c, smoothstep(0.0, 0.003, e));
}
void main() {
  vec2 p = (vUv - uAt.xy) * vec2(uAt.z, 1.0);
  float r = length(p), a = atan(p.y, p.x), k = uPull.x, on = smoothstep(0.0, 0.3, k), t = uRun.w, R = uAt.w, near = max(r, R * 0.3);
  // as water goes down a drain: what is near goes first and is drawn out, the corners go last; and the nearer the more it is wound, the way the hands turn
  float full = 0.45 * k, base = pow(near, 1.6), turn = 3.4 * log(1.0 + full / base) + 1.5 * k * k;
  // it is torn into five arms that wind with it, the ones on top quicker than the ones between them
  float arm = sin((a - turn) * 5.0 + 1.2 * log(near)), fold = 0.72 * arm + 0.28 * sin((a - turn) * 13.0 + 1.0);
  vec4 c = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    float q = float(i) / 4.0 - 0.5, far = pow(base + full * (1.0 + 0.34 * fold * on + 0.2 * q), 0.625) * r / near, z = a - turn - q * 0.12 * on;
    c += screen(uAt.xy + vec2(cos(z), sin(z)) * far / vec2(uAt.z, 1.0)) / 5.0;
  }
  float lit = 1.0 + 0.5 * on * fold;
  c.rgb = c.rgb / max(c.a, 0.001) * lit + GOLD * 0.16 * on * max(0.0, fold);
  // the night takes the last shreds of it
  c.a *= 1.0 - uPull.w;
  vec3 body;
  float all = 1.0;
  if (uFront < 0.5) {
    // the light of the watch falls on the spiral; far off it is night, and at the end the night comes in after the rest
    vec3 deep = spiral(r, a) * (0.1 + 0.62 * exp(-max(r - R * 1.4, 0.0) * 4.2)) + GOLD * exp(-abs(r - R * 1.3) * 13.0) * 0.45;
    float edge = mix(1.3, -0.2, uPull.w);
    deep = mix(NIGHT, deep, 1.0 - smoothstep(edge, edge + 0.2, r));
    body = mix(deep, c.rgb, c.a);
    float ring = uPull.z;
    if (ring > 0.0) {
      // the blow: a ring of gold, ruby before it; within it the reels are back
      float d = r - ring, wide = 0.03 + ring * 0.12 + 0.02 * pow(max(0.0, sin(a * 12.0 + 2.0 * sin(a * 5.0))), 4.0), shine = smoothstep(wide, 0.0, abs(d)) * smoothstep(1.2, 0.55, ring);
      all = smoothstep(-wide * 0.2, wide * 0.1, d);
      body = mix(body, mix(d > 0.0 ? RUBY : GOLD, PALE, smoothstep(wide * 0.45, 0.0, abs(d))), shine);
      all = max(all, shine);
    }
  } else {
    // the open dial: the spiral runs on down into the dark, a ring of light runs round its edge, rubies glint in it
    float open = R * uPull.y, q = r / R;
    vec3 deep = mix(NIGHT * 0.5, spiral(r, a) * 1.15, smoothstep(0.05, 0.8, q)) + GOLD * exp(-q * 7.0) * 0.5 * on;
    float rim = exp(-abs(r - open) / (R * 0.035)), glint = pow(max(0.0, cos(a * 3.5 - t * 9.0)), 30.0);
    deep += GOLD * rim * (0.75 + 0.45 * cos(a * 2.0 - t * 15.0)) + mix(RUBY, PALE, 0.35) * rim * glint * 1.6;
    float hole = smoothstep(open + 0.002, open - 0.002, r);
    // and the arms of the velvet run over the rim of the case down into it
    float over = c.a * smoothstep(-0.25, 0.35, arm) * smoothstep(R * 1.75, R * 1.45, r) * smoothstep(0.08, 0.5, q) * smoothstep(0.03, 0.16, k);
    body = mix(deep, c.rgb * mix(0.25, 1.15, smoothstep(0.1, 1.05, q)), over);
    all = max(hole, over);
  }
  // the last point of light: a heart and a cross of rays
  float star = uRun.z < 0.0 ? -uRun.z : 0.0;
  if (star > 0.0 && uFront < 0.5) {
    float cross = exp(-abs(p.y) * 240.0 / star) * exp(-abs(p.x) * 5.0 / star) + exp(-abs(p.x) * 240.0 / star) * exp(-abs(p.y) * 8.0 / star);
    body += PALE * (cross + smoothstep(0.035, 0.008, r / max(star, 0.05))) + GOLD * exp(-r * 24.0 / star);
  }
  finalColor = vec4(body * all, all);
}`;
