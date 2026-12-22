// The program of the burning card of «Барабаны» (games/reels/burn.ts): the gold rim, the piece of the video in it, the scorched edge and the
// tongues over it. Every number in it is a look value: colours, how wide the edge glows, how high the fire licks.
export const VERTEX = `
in vec2 aPosition;
out vec2 vPoint;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPoint = aPosition;
}`;
// units of the card; the noise lies 0.017 of a cell to a unit, eight cells to its picture (N1), its second sample stretched along the flames
export const FRAGMENT = `
in vec2 vPoint;
out vec4 finalColor;
uniform sampler2D uRim;
uniform sampler2D uPiece;
uniform sampler2D uNoise;
uniform vec4 uRimRect;
uniform vec4 uPieceRect;
uniform vec4 uCut;
uniform vec2 uCard;
uniform vec2 uScreen;
uniform vec2 uArea;
uniform vec2 uSeed;
uniform float uBurn;
uniform float uTime;
uniform float uFlash;
uniform float uAlpha;
float field(vec2 q) {
  vec2 a = uCard * 0.5 - abs(q);
  return min(a.x, a.y) / uCard.y * 1.6 + texture(uNoise, q * 0.0021 + uSeed).r * 0.42;
}
void main() {
  vec2 q = vPoint;
  vec2 r = q / uCard + 0.5;
  vec4 rim = texture(uRim, mix(uRimRect.xy, uRimRect.zw, clamp(r, 0.0, 1.0)));
  vec2 in2 = step(abs(q), uCard * 0.5);
  rim *= in2.x * in2.y;
  vec2 s = q / uScreen;
  vec2 on2 = step(abs(s), vec2(0.5));
  vec3 piece = texture(uPiece, mix(uPieceRect.xy, uPieceRect.zw, clamp(s * uCut.xy + uCut.zw, 0.0, 1.0))).rgb;
  piece = mix(piece, vec3(1.0), uFlash);
  vec4 c = rim + vec4(piece, 1.0) * on2.x * on2.y * (1.0 - rim.a);
  if (uBurn > 0.0) {
    float lick = texture(uNoise, vec2(q.x * 0.0038, q.y * 0.0028 + uTime * 0.3) + uSeed.yx).r;
    float e = field(q) - uBurn;
    float on = smoothstep(0.0, 0.12, uBurn);
    vec3 col = c.rgb * mix(1.0, 0.18, on * (1.0 - smoothstep(0.03, 0.2, e)));
    col += c.a * on * vec3(1.0, 0.42, 0.06) * (1.0 - smoothstep(0.0, 0.06, e)) * (0.75 + 0.5 * lick);
    col += c.a * on * vec3(1.0, 0.85, 0.45) * (1.0 - smoothstep(0.0, 0.02, e));
    vec4 card = vec4(min(col, vec3(c.a)), c.a) * smoothstep(-0.012, 0.0, e);
    float up = field(q + vec2((lick - 0.5) * 22.0, 62.0 * lick)) - uBurn;
    float h = 0.06 + 0.2 * lick;
    float fl = on * smoothstep(-h, 0.0, up) * (1.0 - smoothstep(0.0, 0.07, up)) * smoothstep(0.3, 0.55, lick + 0.12);
    vec2 side = 1.0 - smoothstep(uArea * 0.5 - 26.0, uArea * 0.5, abs(q));
    fl *= side.x * side.y;
    vec3 hot = mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.86, 0.38), smoothstep(0.35, 0.95, fl));
    c = vec4(hot * fl + card.rgb * (1.0 - fl * 0.8), max(card.a, fl * 0.9));
  }
  finalColor = c * uAlpha;
}`;
