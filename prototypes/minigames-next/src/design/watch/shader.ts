// How the watch is painted: no picture is laid on it, every light on it is worked out from the way its surface looks. The gold is the game's lacquer: a dark
// brown, an orange, a yellow and a white, one after another by how much light falls into the eye.
import { MAT, mawLook, PIECE, PIECES, watchLook as W } from "./look";

const f = (n: number): string => n.toFixed(4);
export const watchVertex = `
in vec3 aPosition;
in vec3 aNormal;
in vec4 aData;
uniform mat3 uProjectionMatrix;
uniform mat4 uPart[${PIECES}];
uniform vec4 uView;
uniform vec4 uStrap;
uniform vec4 uMood;
out vec3 vAt;
out vec3 vNormal;
out vec3 vEye;
out vec4 vData;
void main() {
  vec3 p = aPosition, n = aNormal;
  int piece = int(aData.x + 0.5);
  if (piece >= ${PIECE.up}) {
    // the strap: rolled into an arc, whipped by a wave that grows to its end
    float u = p.y, k = uStrap.x, w = uStrap.y * u * u, turn = k * u + w * cos(uStrap.z - 4.5 * u) * 1.6;
    float y = ${f(W.strap.long)} * (abs(k) < 0.01 ? u : sin(k * u) / k), z = -${f(W.strap.long)} * (abs(k) < 0.01 ? 0.0 : (1.0 - cos(k * u)) / k);
    vec2 up = vec2(sin(turn), cos(turn));
    vec2 q = vec2(y, z) + vec2(sin(k * u), cos(k * u)) * w * sin(uStrap.z - 4.5 * u) + up * p.z + vec2(${f(W.strap.y)}, ${f(W.strap.z)});
    p = vec3(p.x, q);
    n = vec3(n.x, up * n.z);
    if (piece == ${PIECE.down}) { p.xy = -p.xy; n.xy = -n.xy; }
    piece = 0;
  }
  vAt = p;
  vec4 at = uPart[piece] * vec4(p, 1.0);
  vNormal = mat3(uPart[piece]) * n;
  float w = max(0.02, 1.0 - at.z * uStrap.w);
  vEye = vec3(0.0, 0.0, 1.0 / uStrap.w) - at.xyz;
  vData = aData;
  gl_Position = vec4((at.x * uView.x + uView.z * w), (at.y * uView.y + uView.w * w) * -sign(uProjectionMatrix[1][1]), w - 0.1, w);
}`;

export const watchPaint = `
in vec3 vAt;
in vec3 vNormal;
in vec3 vEye;
in vec4 vData;
uniform vec4 uMood;
uniform vec4 uGlow;
uniform vec4 uLamps;
out vec4 finalColor;
const float TAU = 6.2831853;

float box(vec2 q, vec2 c, vec2 h, float s) {
  vec2 d = abs(q - c) - h;
  return (1.0 - smoothstep(-s, s, d.x)) * (1.0 - smoothstep(-s, s, d.y));
}
/** what stands round the watch: a great window over it to the left, a tall one to the right, a warm floor, a dark line at the height of the eye */
float room(vec3 r, float s) {
  vec2 q = r.xy / (1.0 + max(-0.9, r.z)) ;
  float l = 0.36 + 0.24 * q.y;
  l -= 0.3 * exp(-pow((q.y + 0.1) * 4.2, 2.0));
  l += 0.16 * smoothstep(-0.25, -0.7, q.y);
  l += box(q, vec2(-0.42, 0.52), vec2(0.4, 0.17), 0.05 + s) * 0.85;
  l += box(q, vec2(0.62, 0.12), vec2(0.07, 0.45), 0.04 + s) * 0.6;
  l += box(q, vec2(-0.7, -0.35), vec2(0.05, 0.25), 0.05 + s) * 0.4;
  return l;
}
vec3 gold(float l) {
  vec3 c = mix(vec3(0.13, 0.035, 0.02), vec3(0.6, 0.25, 0.03), smoothstep(0.0, 0.24, l));
  c = mix(c, vec3(1.0, 0.64, 0.1), smoothstep(0.18, 0.46, l));
  c = mix(c, vec3(1.0, 0.86, 0.36), smoothstep(0.42, 0.74, l));
  return mix(c, vec3(1.0, 0.98, 0.86), smoothstep(0.78, 1.15, l));
}
vec3 stone(vec3 deep, vec3 clear, vec3 n, vec3 v, float l) {
  float in1 = 0.5 + 0.5 * sin(dot(n, vec3(9.0, 13.0, 5.0)));
  vec3 c = mix(deep, clear, 0.25 + 0.55 * in1 * max(0.0, n.z) + 0.3 * max(0.0, -n.y));
  return c + smoothstep(0.75, 1.1, l) * 0.8;
}
vec3 hue(float i) {
  float k = mod(i, 4.0);
  return k < 0.5 ? vec3(1.0, 0.12, 0.25) : k < 1.5 ? vec3(1.0, 0.72, 0.1) : k < 2.5 ? vec3(0.1, 0.95, 0.5) : vec3(0.2, 0.55, 1.0);
}
void main() {
  int m = int(vData.y + 0.5);
  vec3 v = normalize(vEye), n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  float rad = length(vAt.xy), ang = atan(vAt.y, vAt.x), heat = uMood.y, open = uMood.x, clock = uMood.z;
  float light = 1.0, a = 1.0;
  vec3 c;
  // the shutter of the dial: eight blades that turn out of the way
  float hole = open * 0.8;
  float blade = mod(ang + open * 2.2, TAU / 8.0) - TAU / 16.0, gate = rad * cos(blade) ;
  if ((m == ${MAT.dial} || (m == ${MAT.gold} && vData.x > 1.5 && vData.x < 2.5)) && open > 0.001 && gate < hole) discard;
  if (m == ${MAT.gold} || m == ${MAT.rim} || m == ${MAT.steel} || m == ${MAT.hand}) {
    vec3 r = reflect(-v, n);
    float l = room(r, m == ${MAT.gold} ? 0.0 : 0.1);
    if (m == ${MAT.steel}) c = mix(vec3(0.2, 0.14, 0.42), vec3(0.86, 0.9, 1.0), smoothstep(0.0, 0.8, l + 0.15));
    else c = gold(m == ${MAT.rim} ? l * 0.55 : m == ${MAT.hand} ? l * 0.75 + 0.34 : vData.x > 1.5 && vData.x < 2.5 ? l * 0.6 + 0.42 : vData.x > 5.5 ? l * 0.6 + 0.4 + 0.1 * sin(rad * 120.0) * step(rad, 0.4) : l);
    // the bezel is engraved between its stones: leaves that run round it
    if (m == ${MAT.gold} && vData.x > 0.5 && vData.x < 1.5 && rad > 0.8 && rad < 0.965 && vAt.z > 0.28) {
      float s = ang * 12.0 / TAU, g = abs(fract(s - 0.25) - 0.5), y = (rad - 0.88) * 13.0, leaf = sin(s * TAU * 3.0) * 0.55 * (1.0 - g), cut = smoothstep(0.24, 0.08, abs(abs(y) - abs(leaf) - 0.12)) * smoothstep(0.42, 0.34, g);
      c = mix(c, gold(l * 0.35), cut * 0.8);
      c += vec3(0.5, 0.34, 0.1) * smoothstep(0.2, 0.05, abs(abs(y) - abs(leaf) - 0.34)) * smoothstep(0.42, 0.34, g) * 0.5;
    }
    // its back is engraved: rays, two rings, a crown of lozenges round a star
    if (m == ${MAT.gold} && vData.x < 0.5 && vAt.z < -0.29 && rad < 0.8) {
      float cut = 0.5 + 0.5 * cos(ang * 48.0), band = smoothstep(0.012, 0.004, abs(rad - 0.6)) + smoothstep(0.012, 0.004, abs(rad - 0.36));
      vec2 q = vec2(ang * 24.0 / TAU, (rad - 0.48) * 5.2), e = abs(vec2(fract(q.x) - 0.5, q.y));
      float loz = smoothstep(0.5, 0.44, e.x + e.y), star = smoothstep(0.02, -0.02, rad - 0.17 - 0.13 * pow(abs(cos(ang * 2.5)), 3.0));
      c *= rad > 0.6 || rad < 0.36 ? 0.62 + 0.5 * cut : 0.8;
      c = mix(c, vec3(0.62, 0.02, 0.1) * (0.5 + l * 1.4), loz * step(0.36, rad) * step(rad, 0.6) * step(0.5, mod(q.x, 2.0) * 0.5));
      c = mix(c, gold(l + 0.35), max(clamp(band, 0.0, 1.0), star));
    }
    // the gears lie in the shade of the case and in the light of what burns under them
    if (vData.x > 5.5) c = c * (0.7 + 0.3 * heat) + uGlow.rgb * heat * 0.6 * pow(1.0 - abs(n.z), 1.5);
  } else if (m == ${MAT.dial}) {
    float t = rad / 0.735, rays = 0.5 + 0.5 * cos(ang * 60.0), fan = pow(abs(cos(ang - 0.9 + n.x * 2.0 - v.x * 1.6)), 5.0) + 0.6 * pow(abs(cos(ang + 0.7 - v.x * 1.6)), 9.0);
    c = mix(vec3(0.05, 0.4, 1.0), vec3(0.015, 0.05, 0.36), smoothstep(0.05, 0.95, t));
    c *= 0.72 + 0.16 * rays * smoothstep(0.1, 0.4, t);
    c += vec3(0.12, 0.42, 0.9) * fan * (0.55 + 0.25 * rays) * (1.0 - 0.6 * t);
    // a plate of gold thread in its middle, the ring of the minutes
    float weave = abs(sin(ang * 12.0 + rad * 34.0)) * abs(sin(ang * 12.0 - rad * 34.0));
    c += vec3(0.25, 0.5, 1.0) * smoothstep(0.55, 0.95, weave) * (1.0 - smoothstep(0.3, 0.36, rad)) * 0.35;
    float line = smoothstep(0.006, 0.002, abs(rad - 0.375)) + smoothstep(0.006, 0.002, abs(rad - 0.655)) + smoothstep(0.005, 0.002, abs(rad - 0.71));
    float tick = smoothstep(0.012, 0.005, abs(mod(ang * 60.0 / TAU + 0.5, 1.0) - 0.5) * TAU / 60.0 * rad) * step(0.665, rad) * step(rad, 0.7);
    c = mix(c, vec3(1.0, 0.8, 0.36), clamp(line + tick, 0.0, 1.0) * 0.9);
    // the wall throws its shadow from the upper left
    c *= 1.0 - 0.6 * smoothstep(0.52, 0.76, length(vAt.xy + vec2(0.05, -0.07)));
    if (open > 0.001) {
      c *= 0.65 + 0.35 * smoothstep(0.0, 0.05, abs(blade - 0.12));
      c = mix(vec3(1.0, 0.86, 0.45), c, smoothstep(hole + 0.012, hole + 0.03, gate));
    }
    c += uGlow.rgb * heat * 0.22;
    // the hands run so quickly that they are a fan of light
    float behind = mod(ang - uLamps.w, TAU) / TAU;
    c += mix(vec3(1.0, 0.25, 0.6), vec3(1.0, 0.85, 0.4), exp(-behind * 7.0)) * exp(-behind * 3.2) * uLamps.z * smoothstep(0.64, 0.56, rad) * 0.95;
  } else if (m == ${MAT.wall} || m == ${MAT.well}) {
    // the well: arms of light that run into a white heart
    float lr = log(max(rad, 0.02)), turn = ang + lr * 1.9 + clock * 5.0;
    float arm = 0.5 + 0.5 * sin(turn * 5.0), thin = 0.5 + 0.5 * sin(turn * 13.0 + lr * 6.0 + clock * 9.0), run = 0.5 + 0.5 * sin(lr * 16.0 + clock * 26.0 + ang * 2.0);
    float k = mod(turn * 5.0 / TAU, 5.0);
    vec3 w = k < 1.0 ? vec3(1.0, 0.08, 0.32) : k < 2.0 ? vec3(1.0, 0.62, 0.05) : k < 3.0 ? vec3(0.08, 0.85, 0.5) : k < 4.0 ? vec3(0.1, 0.5, 1.0) : vec3(0.7, 0.15, 1.0);
    c = mix(vec3(0.06, 0.02, 0.2), w, 0.25 + 0.75 * arm * arm) + w * thin * thin * 0.55 + vec3(1.0, 0.9, 0.6) * pow(run * thin, 5.0) * 0.9;
    c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.3 + 0.12 * sin(clock * 30.0) * heat + 0.12 * heat, 0.03, rad));
    c *= (0.3 + 0.8 * heat) * (m == ${MAT.wall} ? 0.55 : 1.0);
  } else if (m == ${MAT.lamp}) {
    float on = clamp(uLamps.x - vData.z, 0.0, 1.0), fresh = max(0.0, 1.0 - abs(uLamps.x - vData.z - 1.0)) * uLamps.y;
    vec3 h = hue(vData.z);
    float l = room(reflect(-v, n), 0.05);
    c = stone(h * h * 0.12, h * 0.55, n, v, l);
    c = mix(c, mix(h * 1.25, vec3(1.0), 0.12 + 0.6 * smoothstep(0.62, 0.05, vData.w)), on) + fresh * 0.8;
  } else if (m == ${MAT.ruby}) {
    float l = room(reflect(-v, n), 0.02);
    c = mix(vec3(0.28, 0.0, 0.04), vec3(1.0, 0.1, 0.18), pow(max(0.0, dot(n, normalize(vec3(0.35, -0.6, 0.6)))), 1.4)) + smoothstep(0.75, 1.0, l) * 0.9;
  } else if (m == ${MAT.strap}) {
    // leather in lozenges, each a small pillow, gold thread between them, a seam along the edge
    float across = vData.w, along = vData.z * ${f(W.strap.long / 0.42)};
    vec2 q = vec2(across * 1.0 + along, across * 1.0 - along), cell = floor(q), e = fract(q) - 0.5;
    float even = mod(cell.x + cell.y, 2.0), seam = max(abs(e.x), abs(e.y)), edge = abs(across);
    bool face = edge < 0.78 && vNormal.z != 0.0;
    vec3 bump = n;
    if (edge < 0.78) bump = normalize(n + vec3((e.x + e.y) * 0.8, (e.x - e.y) * 0.8, 0.0) * 0.9);
    vec3 h = normalize(v + normalize(vec3(-0.5, 0.8, 0.9)));
    float d = 0.35 + 0.65 * max(0.0, dot(bump, normalize(vec3(-0.4, 0.7, 0.75)))), s = pow(max(0.0, dot(bump, h)), 28.0);
    c = (even < 0.5 ? vec3(0.78, 0.03, 0.1) : vec3(0.07, 0.03, 0.09)) * d + s * (even < 0.5 ? vec3(1.0, 0.55, 0.5) : vec3(0.55, 0.45, 0.75)) * 0.75;
    if (edge < 0.78) c = mix(gold(0.35 + 0.6 * d * 0.8), c, smoothstep(0.5, 0.44, seam));
    else {
      c = vec3(0.09, 0.03, 0.08) * d + s * 0.5;
      float dash = smoothstep(0.5, 0.35, abs(fract(along * 5.0) - 0.5) * 1.35) * smoothstep(0.045, 0.02, abs(edge - 0.875));
      c = mix(c, vec3(1.0, 0.75, 0.28) * (0.5 + 0.6 * d), dash);
    }
  } else {
    // the glass: only what falls back from it
    vec3 r = reflect(-v, n);
    vec2 q = r.xy / (1.0 + max(-0.9, r.z));
    float w = box(q, vec2(-0.3, 0.36), vec2(0.17, 0.09), 0.02) * 0.5 + box(q, vec2(-0.02, 0.4), vec2(0.06, 0.09), 0.02) * 0.4, rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
    a = clamp(w + rim * 0.5, 0.0, 1.0) * (1.0 - open);
    c = vec3(0.9, 0.95, 1.0);
  }
  // the coloured light of the scene catches its edges
  if (m != ${MAT.glass} && m != ${MAT.well}) c += uGlow.rgb * uGlow.a * pow(1.0 - max(0.0, dot(n, v)), 2.5);
  c = mix(c, vec3(1.0, 0.93, 0.7), uMood.w);
  finalColor = vec4(c * a, a);
}`;


/** What is on the screen (uScreen) is wound round the watch and goes into it; behind it streaks of light run the same way; then a point of light, and the ring that brings the reels back.
 *  uAt: the watch's middle (0..1 of the screen), the screen's width by its height, the watch's radius by the screen's height
 *  uPull: how far it has gone 0..1, the point of light, how far the ring has run (screens high; 0: none), the clock */
export const mawVertex = `
in vec2 aPosition;
out vec2 vUv;
uniform mat3 uProjectionMatrix;
void main() {
  vUv = aPosition * vec2(0.5, -0.5) + 0.5;
  gl_Position = vec4(aPosition.x, aPosition.y * -sign(uProjectionMatrix[1][1]), 0.0, 1.0);
}`;
export const mawPaint = `
in vec2 vUv;
uniform sampler2D uScreen;
uniform vec4 uAt;
uniform vec4 uPull;
uniform float uFront;
out vec4 finalColor;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 dye(float i) {
  float k = mod(i, 6.0);
  return k < 1.0 ? vec3(1.0, 0.1, 0.3) : k < 2.0 ? vec3(1.0, 0.7, 0.15) : k < 3.0 ? vec3(0.45, 0.2, 1.0) : k < 4.0 ? vec3(0.1, 0.6, 1.0) : k < 5.0 ? vec3(1.0, 0.25, 0.75) : vec3(0.1, 0.9, 0.6);
}
vec4 screen(vec2 at) {
  vec2 e = smoothstep(vec2(-0.002), vec2(0.004), at) * smoothstep(vec2(1.002), vec2(0.996), at);
  return vec4(texture(uScreen, at).rgb, e.x * e.y);
}
void main() {
  vec2 p = (vUv - uAt.xy) * vec2(uAt.z, 1.0);
  float r = length(p), a = atan(p.y, p.x), k = uPull.x, t = uPull.w;
  // where this place of the screen has come from: farther out, turned back; ribbons go before the rest
  float ribbon = sin(a * 7.0 + r * 9.0) * 0.6 + sin(a * 16.0 - r * 15.0) * 0.4;
  float out1 = 1.0 + 0.55 * k + 2.2 * k * k * k + 26.0 * pow(k, 9.0) * (1.0 + 0.3 * ribbon) + 0.35 * ribbon * k * k, turn = k * k * ${f(mawLook.twist)} * exp(-r * 1.7) + k * k * k * 2.2;
  vec4 c = vec4(0.0);
  // the screen is higher than wide: as it turns it is drawn out to the sides, so that it stays whole
  float b = a - turn, wide = r * out1, tall = mix(uAt.z, 0.92, smoothstep(0.0, 0.22, k));
  // drawn out along its way
  for (int i = 0; i < 5; i++) {
    float q = float(i) / 4.0 - 0.5, w = wide * (1.0 + q * 0.16 * k), z = b - q * 0.13 * k;
    c += screen(uAt.xy + vec2(cos(z), sin(z)) * w / vec2(tall, 1.0)) / 5.0;
  }
  c.rgb = mix(c.rgb, c.rgb * 1.3 + vec3(0.2, 0.08, 0.02) * k, k);
  float lr = log(max(r, 0.004)), night = smoothstep(0.02, 0.35, k);
  vec3 deep = mix(vec3(0.12, 0.05, 0.34), vec3(0.02, 0.01, 0.09), smoothstep(0.1, 0.75, r));
  for (int j = 0; j < 2; j++) {
    float n = j == 0 ? 46.0 : 90.0, s = (a - lr * 0.55 + t * 1.2) / TAU * n, cell = floor(s), luck = hash(mod(cell, n) + float(j) * 7.0);
    float go = fract(lr * 0.42 + t * (1.4 + luck * 1.6) + luck * 9.0), line = smoothstep(0.5, 0.12, abs(fract(s) - 0.5)) * smoothstep(0.0, 0.55, go) * smoothstep(1.0, 0.86, go) * step(0.3, luck);
    deep += dye(floor(luck * 24.0)) * line * (0.75 + 0.5 * k) * smoothstep(0.0, 0.1, r);
  }
  deep += vec3(1.0, 0.45, 0.8) * exp(-r / max(0.02, uAt.w * 0.75)) * 0.55 * k;
  vec3 body = mix(deep, c.rgb, c.a);
  float all = 1.0; // nothing behind it is drawn (Watch.hidesAll)
  if (uFront > 0.5) {
    // over the case: only its ribbons, down into the dial
    float hole = uAt.w * 0.72, on = smoothstep(uAt.w * 1.25, uAt.w * 1.0, r) * smoothstep(hole * 0.1, hole * 0.55, r);
    all = c.a * on * smoothstep(0.25, 0.75, ribbon + 0.35 * sin(k * 9.0)) * smoothstep(0.05, 0.3, k) * smoothstep(1.0, 0.85, k);
    body = c.rgb * 1.15;
  }
  // the point of light: a heart, a cross of rays
  float star = uPull.y;
  if (star > 0.0) {
    float cross = exp(-abs(p.y) * 260.0 / star) * exp(-abs(p.x) * 5.0 / star) + exp(-abs(p.x) * 260.0 / star) * exp(-abs(p.y) * 9.0 / star), glow = exp(-r * 26.0 / star);
    vec3 s = vec3(1.0, 0.96, 0.85) * (cross + smoothstep(0.03, 0.008, r / max(star, 0.05))) + vec3(1.0, 0.45, 0.7) * glow;
    body += s;
  }
  float ring = uPull.z;
  if (ring > 0.0) {
    float d = r - ring * (1.0 + 0.03 * sin(a * 9.0 + t * 20.0)), edge = 0.05 + ring * 0.12;
    all *= smoothstep(-edge * 0.25, edge * 0.1, d);
    // a rainbow runs out on its edge
    float q = clamp((d + edge) / (edge * 2.0), 0.0, 1.0), lit = smoothstep(edge, 0.0, abs(d)) * smoothstep(1.3, 0.5, ring);
    vec3 bow = 0.55 + 0.45 * cos(TAU * (q * 0.9 + vec3(0.0, 0.33, 0.67)));
    body = mix(body, mix(bow, vec3(1.0, 0.97, 0.88), smoothstep(edge * 0.35, 0.0, abs(d))), lit);
    all = max(all, lit);
  }
  finalColor = vec4(body * all, all);
}`;
