// The fire that a word burns in (fx/burn.ts): its colours, and the drawings of the burning letters and of the tongues: every number in them is a look from the dark tongue to the white-hot edge.
export const burnLook = { deep: "red8", warm: "orange5", hot: "gold5" } as const;

const NOISE = `
precision highp float;
in highp vec2 vAt;
in highp vec2 vUV;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform vec4 uBox;
uniform vec2 uLive;
uniform vec3 uDeep;
uniform vec3 uWarm;
uniform vec3 uHot;
float hash(vec2 p) {
  vec3 h = fract(p.xyx * 0.1031);
  h += dot(h, h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 17.0) * 0.3 + noise(p * 4.3 + 5.0) * 0.15;
}`;
/** uLive: how far it has burnt 0..1, the clock */
export const LETTERS = `${NOISE}
uniform sampler2D uTexture;
void main() {
  vec4 own = texture(uTexture, vUV);
  vec2 q = (vAt - uBox.xy) / uBox.w;
  float lit = smoothstep(0.0, 0.04, uLive.x);
  float d = fbm(q * 5.0 + vec2(0.0, uLive.y * 0.12)) * 0.62 + (1.0 - q.y) * 0.5 - uLive.x * 1.18;
  float there = smoothstep(0.0, 0.025, d);
  float coal = (1.0 - smoothstep(0.05, 0.3, d)) * lit;
  float edge = (1.0 - smoothstep(0.0, 0.1, d)) * lit;
  vec3 body = own.rgb * mix(1.0, 0.16, coal) + mix(uWarm, uHot, edge) * edge * edge * own.a * 1.25;
  finalColor = vec4(body, own.a) * there * uWorldColorAlpha * uColor;
}`;
/** uLive: how high they stand 0..1, the clock */
export const TONGUES = `${NOISE}
void main() {
  vec2 q = (vAt - uBox.xy) / uBox.zw;
  float up = 1.0 - q.y, wide = uBox.z / uBox.w, t = uLive.y;
  float x = (q.x + (noise(vec2(up * 3.0, t * 1.1)) - 0.5) * 0.14 * up) * wide;
  float side = smoothstep(0.0, 0.3, q.x) * smoothstep(1.0, 0.7, q.x);
  float tall = uLive.x * side * (0.34 + 0.56 * noise(vec2(x * 3.4, t * 0.9)));
  float n = fbm(vec2(x * 5.0, up * 3.2 - t * 1.9));
  float v = (1.0 - up / max(tall, 0.001)) + (n - 0.5) * 1.5;
  float a = smoothstep(0.0, 0.5, v) * smoothstep(0.0, 0.2, up) * smoothstep(0.0, 0.12, tall) * smoothstep(0.98, 0.7, up);
  vec3 c = mix(uDeep, uWarm, smoothstep(0.1, 0.55, v));
  c = mix(c, uHot, smoothstep(0.55, 1.15, v));
  finalColor = vec4(c * a, a * 0.55) * uWorldColorAlpha * uColor;
}`;
