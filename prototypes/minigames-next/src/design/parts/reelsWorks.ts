// The look of the great clockwork behind the watch of «Тапай, заводи» (games/reels/windWorks.ts): a cog with holes, scrolls with rubies, a rope, numerals on sapphire, a row of little wheels, stars and moons on
// amethyst, rubies: rings within rings, each turning its own way, cut from one painted strip (`rl_wa_rings`, tools/make-works.py) that goes on into itself. So it may grow without an end, and at the climax it is the tunnel the screen falls into (reelsHole.ts takes the same paint).
// Units: those of the watch (reelsWatch.ts), times in s, turns in rad.
type Pair = readonly [number, number];

export const worksLook = {
  /** so many times the strip goes round for each half a turn: the more the finer the rings */
  round: 1,
  /** where the rings part in the strip, from the outside in (make-works.py prints it); how fast each turns, one against the other */
  edges: [0, 0.1279, 0.2568, 0.332, 0.4941, 0.7012, 0.7949, 0.917], speed: [0.62, -0.5, 1.3, 0.4, -0.7, 0.95, -0.55, 1.5],
  /** the ring of little wheels: which it is, how many in the strip, their middle, how far they reach (px of the strip), how much faster they turn on their own */
  wheels: { ring: 4, n: 12, at: 0.5905, r: 84, turn: 2.6 },
  /** the light that runs in the groove under each ring */
  light: [[1, 0.62, 0.12], [1, 0.12, 0.22], [1, 0.7, 0.2], [0.3, 0.5, 1], [1, 0.45, 0.1], [0.72, 0.26, 1], [1, 0.12, 0.22], [1, 0.7, 0.2]] as readonly (readonly [number, number, number])[],
  /** how wide it stands from the middle of the watch: hidden behind it, after the first tap, after the last; how it leaps past that at a tap (its spring) and how much farther */
  edge: { hid: 330, from: 424, to: 900, bend: 0.85, stiff: 420, damp: 15, tap: 4.6, stage: 9, /** it draws itself together before it is let go */ breath: 0.86 },
  /** rad a s it turns, by the pace of the hands; what a tap throws on, how soon that is lost; most of a turn that a frame smears */
  turn: { v: [0.16, 3.6] as Pair, bend: 1.6, tap: 2.6, stage: 6, lose: 5, /** as the clock strikes it is wound back, so fast; as it is a tunnel it turns so much slower: its rings run in then */ back: 1.6, deep: 0.45, smear: 0.1, /** and how long the shutter stands open, shares of a frame */ shutter: 0.5 },
  /** how lit it is, unwound and wound; the light of a tap and how soon it is gone */
  lit: { a: [0.62, 1] as Pair, breath: 0.62, rate: 8, tap: 0.7, stage: 1.1, out: 6 },
  /** the quad, for its glow and shadow, past its edge */
  room: 1.3,
} as const;

const f = (n: number): string => n.toFixed(4), W = worksLook, N = W.edges.length, V = W.wheels;
/** the strip is twice as long as it is high */
export const worksLen = Math.PI / (2 * W.round);
/** The clockwork at the distance `r` and the angle `a`, light with its share of the whole in w. */
export const worksGlsl = `
uniform sampler2D uRings;
/** turned (rad), smeared (rad), its edge, how far it has run in (strips) */
uniform vec4 uGear;
/** how lit, the light of a tap, the clock, how much is seen of what goes on past its edge */
uniform vec4 uLit;
/** px of the screen to its unit, how far a frame has run in, how much it is wound into a spiral (rad a strip), how many of its units the screen is high */
uniform vec4 uEye;
const float PI = 3.14159265, LEN = ${f(worksLen)};
const float AT[${N + 1}] = float[${N + 1}](${[...W.edges, 1].map(f).join(", ")});
const float SPEED[${N}] = float[${N}](${W.speed.map(f).join(", ")});
const vec3 LIGHT[${N}] = vec3[${N}](${W.light.map((c) => `vec3(${c.map(f).join(", ")})`).join(", ")});
/** a point of the strip; the little wheels turn there on their own, one against the other */
vec4 strip(vec2 p, int ring, float lod) {
  if (ring == ${V.ring}) {
    float n = floor(p.x * ${V.n}.0 + 0.5), z = uGear.x * ${V.turn} * (mod(n, 2.0) * 2.0 - 1.0);
    vec2 mid = vec2(n / ${V.n}.0, ${V.at}), q = (p - mid) * vec2(2048.0, 1024.0);
    if (dot(q, q) < ${V.r * V.r}.0) p = mid + vec2(cos(z) * q.x - sin(z) * q.y, sin(z) * q.x + cos(z) * q.y) / vec2(2048.0, 1024.0);
  }
  return textureLod(uRings, p, lod);
}
vec4 works(float r, float a) {
  float deep = -log(max(r, 0.01) / uGear.z) / LEN, d = deep + uGear.w, s = fract(d), px = r * uEye.x;
  int i = 0;
  for (int k = 1; k < ${N}; k++) if (s > AT[k]) i = k;
  float v = SPEED[i], b = a + uEye.z * deep, lod = max(0.0, log2(${f((2048 * W.round) / Math.PI)} / px));
  vec4 c = vec4(0.0);
  // what does not run is looked up once
  if (max(abs(uGear.y * v), abs(uEye.y) * LEN) * px < 1.5) c = strip(vec2((b + uGear.x * v) * ${f(W.round / Math.PI)}, s), i, lod);
  else for (int k = 0; k < 5; k++) {
    float q = float(k) / 4.0 - 0.5;
    c += strip(vec2((b + (uGear.x + q * uGear.y) * v) * ${f(W.round / Math.PI)}, s + q * uEye.y), i, lod) / 5.0;
  }
  // the dark between the teeth of a cog that stands before another ring
  if (deep > 1.0 || uLit.w > 0.0) c = vec4(c.rgb + vec3(0.05, 0.012, 0.05) * (1.0 - c.a), 1.0);
  // smeared gold over the dark is amber and wine, never olive
  c.rgb = pow(max(c.rgb, 0.0), vec3(0.9, 1.16, 1.0)) + vec3(0.05, 0.0, 0.045) * c.a;
  // the lamps of the theatre stand still while the metal turns under them: two broad gleams, and small ones that every ring breaks its own way
  float g = 0.5 + 0.5 * cos(2.0 * (a + 0.9)), h = 0.5 + 0.5 * cos(5.0 * a - 1.7 * float(i)), lum = dot(c.rgb, vec3(0.3, 0.6, 0.1));
  float lit = uLit.x * (0.5 + 0.75 * g * g + 0.22 * h * h * h) + uLit.y * 0.5;
  c.rgb = c.rgb * lit + vec3(1.0, 0.86, 0.55) * lum * lum * pow(g, 14.0) * uLit.x * 0.9;
  // a groove between two rings, and light that runs in it when it is wound
  float to = min(s - AT[i], AT[i + 1] - s) * LEN * px, run = a * sign(v) - uLit.z * (2.0 + 3.0 * abs(v)) + float(i) * 2.4;
  c.rgb *= smoothstep(-0.6, 2.4, to);
  float comet = pow(0.5 + 0.5 * cos(run), 24.0) + 0.6 * pow(0.5 + 0.5 * cos(run * 2.0 + 1.0), 40.0), in_ = (AT[i + 1] - s) * LEN * r;
  c.rgb += LIGHT[i] * exp(-in_ / 7.0) * comet * smoothstep(0.35, 1.0, uLit.x + uLit.y) * 1.8 * c.a;
  if (deep < 0.0) c.rgb *= uLit.w;
  return c;
}`;
export const worksVertex = `#version 300 es
in vec2 aPosition;
out highp vec2 vAt;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vAt = aPosition;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`;
/** it stands behind the watch: its own edge, the shadow it throws on the reels, the light round it, the shadow of the watch on it */
export const worksPaint = `#version 300 es
precision highp float;
in highp vec2 vAt;
out vec4 finalColor;
uniform float uCut;
${worksGlsl}
void main() {
  float r = length(vAt), E = uGear.z, out_ = r / E - 1.0;
  if (r < ${f(W.edge.hid - 20)}) discard;
  vec4 c = r < E ? works(r, atan(vAt.y, vAt.x)) : vec4(0.0);
  float shade = exp(-max(out_, 0.0) * 9.0) * 0.72, room = smoothstep(${f(W.room - 1)}, 0.1, out_);
  // light that is thrown out from behind it, in broad rays that turn with it
  float a = atan(vAt.y, vAt.x), ray = 0.55 + 0.45 * sin(a * 14.0 + uGear.x * 0.5) * sin(a * 9.0 - uGear.x * 0.8);
  vec3 glow = mix(vec3(1.0, 0.2, 0.16), vec3(1.0, 0.66, 0.2), exp(-max(out_, 0.0) * 12.0)) * exp(-max(out_, 0.0) * 7.0) * ray * (uLit.x * 0.75 + uLit.y * 0.9 - 0.3);
  c = c + vec4(max(glow, 0.0) * room, shade * room) * (1.0 - c.a);
  // under the watch it is dark
  c.rgb *= mix(0.22, 1.0, smoothstep(${f(W.edge.hid + 25)}, ${f(W.edge.hid + 120)}, r));
  finalColor = uCut > 0.5 ? vec4(0.0, 0.0, 0.0, c.a) : c;
}`;
