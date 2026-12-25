// The light that runs over the gold and the gems of what stands at rest: the arch, every symbol, the emerald. One mesh of a fixed number of
// quads over their pictures, cut to them inside its own small shader (no mask, no baked picture): a frame only moves one number, and while
// nothing is lit nothing is drawn.
import { Buffer, BufferUsage, Geometry, Mesh, Shader, type Texture, UniformGroup } from "pixi.js";
import { lifeLook } from "../../design/parts/reelsField";
import { part } from "./parts";
import { program } from "./programs";

const L = lifeLook.sweep;
const VERT = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aLight;
in float aPower;
out highp vec2 vUV;
out highp vec4 vLight;
out highp float vPower;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uTime;
void main() {
  vUV = aUV;
  vLight = aLight;
  vPower = aPower;
  // a picture the band is not on now is not drawn at all: its corners fall into one point off the screen
  float u = (uTime - aLight.z) / aLight.w;
  if (u < 0.0 || u > 1.0) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`;
// vLight: the place in the picture (0 to 1, across and down), when the band comes to it, how long it runs
const FRAG = `
precision highp float;
in highp vec2 vUV;
in highp vec4 vLight;
in highp float vPower;
out vec4 finalColor;
uniform vec4 uWorldColorAlpha;
uniform sampler2D uTexture;
uniform float uTime;
uniform vec4 uBand;
uniform vec4 uWay;
uniform vec3 uGold;
uniform vec3 uEye;
uniform float uSoft;
void main() {
  float u = (uTime - vLight.z) / vLight.w;
  float at = mix(uWay.x, uWay.y, u * u * (3.0 - 2.0 * u));
  float d = vLight.x + vLight.y * uWay.z - at;
  float wide = exp(-d * d / (uBand.x * uBand.x));
  float thin = exp(-d * d / (uBand.y * uBand.y));
  vec4 own = texture(uTexture, vUV);
  float lum = dot(own.rgb, uEye);
  float hit = smoothstep(uWay.w, uBand.w, lum);
  float on = step(0.0, u) * step(u, 1.0);
  vec3 light = own.rgb * wide * uBand.z + uGold * hit * (thin + wide * uSoft);
  finalColor = vec4(light * on * vPower, 0.0) * uWorldColorAlpha.a;
}`;
const paint = program("reelsGlint", VERT, FRAG);
const CORNERS = 4, PLACE = 2, LIGHT = 4;

export class Glint extends Mesh<Geometry, Shader> {
  private readonly pos: Buffer;
  private readonly uv: Buffer;
  private readonly light: Buffer;
  private readonly power: Buffer;
  private readonly time: { uTime: number };
  private readonly page = part("rl_ar_band").source;
  private n = 0;
  private t = 0;
  private end = 0;
  /** `most`: how many things it can light at once */
  constructor(private readonly most: number) {
    const make = (size: number): Buffer => new Buffer({ data: new Float32Array(most * CORNERS * size), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const pos = make(PLACE), uv = make(PLACE), light = make(LIGHT), power = make(1), idx = new Uint32Array(most * (CORNERS + 2));
    for (let i = 0; i < most; i++) [0, 1, 2, 0, 2, 3].forEach((c, k) => (idx[i * (CORNERS + 2) + k] = i * CORNERS + c));
    const group = new UniformGroup({
      uTime: { value: 0, type: "f32" }, uBand: { value: new Float32Array([L.wide, L.thin, L.gain, L.high]), type: "vec4<f32>" },
      uWay: { value: new Float32Array([L.from, L.to, L.slant, L.low]), type: "vec4<f32>" }, uGold: { value: new Float32Array(L.color.map((c) => c * L.glint)), type: "vec3<f32>" },
      uEye: { value: new Float32Array(L.eye), type: "vec3<f32>" }, uSoft: { value: L.soft, type: "f32" },
    });
    super({
      geometry: new Geometry({ attributes: { aPosition: { buffer: pos, format: "float32x2" }, aUV: { buffer: uv, format: "float32x2" }, aLight: { buffer: light, format: "float32x4" }, aPower: { buffer: power, format: "float32" } }, indexBuffer: idx }),
      shader: new Shader({ glProgram: paint(), resources: { uTexture: part("rl_ar_band").source, group } }),
    });
    this.pos = pos;
    this.uv = uv;
    this.light = light;
    this.power = power;
    this.time = group.uniforms;
    this.label = "glint";
    this.blendMode = "add";
    this.eventMode = "none";
    this.visible = false;
  }
  /** a new run: nothing is lit yet */
  begin(): void {
    this.n = 0;
    this.end = 0;
  }
  /** a picture whose middle stands at x, y, this many times its size, turned by `turn`: the band comes to it `at` s from now and crosses it in `s`, this strong */
  add(t: Texture, x: number, y: number, kx: number, ky: number, at: number, s: number, power = 1, turn = 0): void {
    if (this.n >= this.most || t.source !== this.page) return;
    const w = (t.width * kx) / 2, h = (t.height * ky) / 2, q = t.uvs, i = this.n * CORNERS, c = Math.cos(turn), n = Math.sin(turn), ax = w * c, ay = w * n, bx = -h * n, by = h * c;
    this.corner(i, x - ax - bx, y - ay - by, q.x0, q.y0, 0, 0, at, s);
    this.corner(i + 1, x + ax - bx, y + ay - by, q.x1, q.y1, 1, 0, at, s);
    this.corner(i + 2, x + ax + bx, y + ay + by, q.x2, q.y2, 1, 1, at, s);
    this.corner(i + 3, x - ax + bx, y - ay + by, q.x3, q.y3, 0, 1, at, s);
    this.power.data.fill(power, i, i + CORNERS);
    this.end = Math.max(this.end, at + s);
    this.n++;
  }
  private corner(i: number, x: number, y: number, u: number, v: number, a: number, b: number, at: number, s: number): void {
    const p = this.pos.data, q = this.uv.data, l = this.light.data;
    p[i * PLACE] = x;
    p[i * PLACE + 1] = y;
    q[i * PLACE] = u;
    q[i * PLACE + 1] = v;
    l[i * LIGHT] = a;
    l[i * LIGHT + 1] = b;
    l[i * LIGHT + 2] = at;
    l[i * LIGHT + 3] = s;
  }
  run(): void {
    this.pos.data.fill(0, this.n * CORNERS * PLACE);
    this.pos.update();
    this.uv.update();
    this.light.update();
    this.power.update();
    this.t = this.time.uTime = 0;
    this.visible = this.n > 0;
  }
  stop(): void {
    this.visible = false;
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    this.time.uTime = this.t;
    if (this.t > this.end) this.visible = false;
  }
  /** the reels' page goes when the scene does: the shader lets it go first */
  override destroy(): void {
    const { geometry, shader } = this;
    super.destroy({ children: true });
    geometry.destroy(true);
    shader?.destroy();
  }
}
