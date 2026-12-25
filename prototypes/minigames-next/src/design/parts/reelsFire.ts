// How the fire on the frame of a wait is painted («Барабаны», games/reels/fire.ts): its tongues, its thread and bolt, its light, the lamps on the gold
// between. A shader is all look (reaches, falls, colours), so it lives here.
import { dyed } from "../reelsSkin";
import { home } from "./reelsHome";
import { spinLook } from "./reelsSpin";

// uBox: half the box, how far out it is drawn, how far the flames reach; uBar: half the frame's height, the way from lamp to lamp, its bar's width, how far their wave has run; uFlow: how far they have climbed, the streams have run, the bolt's seed, the power
export const fireShader = /* @__PURE__ */ dyed(`
precision highp float;
in highp vec2 vAt;
out vec4 finalColor;
uniform vec4 uBox;
uniform vec4 uFlow;
uniform vec4 uBar;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float power = uFlow.w, k = min(power, 1.0);
  vec2 q = abs(vAt) - uBox.xy;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), on = d < 0.0 ? 1.0 : 0.0;
  // outside it burns from the frame's outer edge, inside from its inner one: the gold between them stays gold
  float in0 = max(q.x + uBar.z, q.y + uBar.z * THIN);
  float a = mix(d, max(-in0, 0.0), on), bar = on * step(0.0, in0), reach = uBox.w * mix(power, min(power, 1.3) * 0.5, on);
  // tongues: the farther from the edge, the higher they have been blown
  float y = vAt.y + a * 1.5 + uFlow.x, side = sign(vAt.x) * 37.0 + 11.0 * on;
  // the two halves burn apart: over and under the frame they sink behind its ruby, and nothing is cut where they meet
  float mid = q.x < 0.0 ? smoothstep(0.0, 90.0, abs(vAt.x)) : 1.0;
  float stream = 0.5 + 0.5 * sin(vAt.y * PULSE + uFlow.y + mix(0.0, 1.7, smoothstep(-90.0, 90.0, vAt.x)));
  stream *= stream * stream;
  float f = 0.0;
  // the noise is the dear part: it is counted only where the longest tongue can reach (n is 1.1 at most) and not on the gold
  if (bar < 0.5 && a < reach * (1.75 + 0.55 * stream)) {
    float wide = noise(vec2(a * 0.018 + side, y * 0.011));
    float fine = noise(vec2(a * 0.04 - side, y * 0.031 + uFlow.x * 0.012));
    float n = wide * 0.68 + fine * 0.42;
    float len = reach * (0.35 + 1.15 * n * n + 0.55 * stream);
    f = clamp(1.0 - a / max(len, 1.0), 0.0, 1.0);
    f = f * f * (0.55 + 0.9 * n) * smoothstep(uBox.z, uBox.z * 0.7, d);
  }
  // the thread along the edge and the bolt that jumps about it
  float thread = exp(-a * a / (8.0 + 40.0 * stream)) * (0.35 + 0.9 * stream) * mix(1.0, 0.07, on) * (1.0 - bar * 0.8);
  float bolt = 0.0;
  // it is there half of the time, and in its own band only
  if (abs(d - 14.0) < 70.0 && hash(vec2(floor(uFlow.z), side)) >= 0.5) {
    float jag = 14.0 + (noise(vec2(vAt.y * 0.02 + side, uFlow.z)) - 0.5) * 80.0 + (noise(vec2(vAt.y * 0.075, uFlow.z + side)) - 0.5) * 34.0;
    bolt = exp(-abs(d - jag) * 0.45);
  }
  float halo = exp(-a / (uBox.w * mix(1.1 * SPREAD, 0.5, on))) * mix(0.42, 0.3, on) * (1.0 - bar * 0.88) * smoothstep(1.0, 0.45, abs(d) / mix(uBox.z, uBar.z + uBox.z * 0.55, on));
  // the frame's own lamps: a wave runs up them
  float at = (vAt.y + uBar.x) / uBar.y, lamp = floor(at);
  vec2 r = vec2(d + uBar.z * 0.5, (fract(at) - 0.5) * uBar.y);
  float race = 0.5 + 0.5 * sin(lamp * 0.72 + uBar.w);
  float glow = exp(-dot(r, r) / 210.0) * on * (0.12 + 1.5 * race * race * race);
  float heat = (f + bolt * 0.7) * mid + thread * 0.45;
  vec3 c = vec3(1.0, 0.36, 0.05) * (heat * 1.05 + halo) + vec3(0.12, 0.42, 0.06) * heat * heat + vec3(0.1, 0.3, 0.6) * max(heat - 0.95, 0.0);
  c += vec3(1.0, 0.72, 0.3) * glow;
  finalColor = vec4(c * k, 0.0);
}`.replace("PULSE", String(spinLook.tense.fire.pulse)).replace("THIN", (spinLook.tense.frame.gold[1] / spinLook.tense.frame.gold[0]).toFixed(3)).replace("SPREAD", "(0.45 + 0.55 * power)"), home.tenseFire);
