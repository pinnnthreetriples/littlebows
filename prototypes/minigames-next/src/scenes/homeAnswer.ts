// How a game's card on the home answers a tap while its scene is on its way: at once it gives under the finger and springs back, its picture flashes, and light runs round
// the four lamps of its frame until the scene covers it. Everything is made with the card; a tap only starts the tweens.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { tex } from "../core/assets";
import { homeLook } from "../design/parts/home";
import { ease } from "../design/tokens";

const L = homeLook.gameCard.answer;

export class CardAnswer {
  readonly lights = new Container({ label: "cardAnswer" });
  private readonly lamps = Array.from({ length: 4 }, () => new Sprite(tex("fx_glint"))); // not-look: the frame's corners
  private readonly flash = new Sprite();
  private w = 0;
  private h = 0;
  private x = 0;
  private y = 0;
  private k = 1;
  private runs: gsap.core.Timeline[] = [];
  /** `card`: what springs; `pic`: its picture, which flashes */
  constructor(private readonly card: Container, private readonly pic: Sprite) {
    for (const s of [this.flash, ...this.lamps]) {
      s.blendMode = "add";
      s.alpha = 0;
    }
    for (const s of this.lamps) {
      s.anchor.set(0.5);
      s.tint = L.tint;
      s.setSize(L.size);
    }
    this.lights.addChild(this.flash, ...this.lamps);
    this.lights.visible = false;
    this.lights.eventMode = "none";
  }
  /** the card is `w` by `h` and stands at `x`, `y` */
  place(w: number, h: number, x: number, y: number): void {
    Object.assign(this, { w, h, x, y });
    this.syncPicture();
    this.lamps.forEach((s, i) => s.position.set(i === 0 || i === 3 ? L.inset : w - L.inset, i < 2 ? L.inset : h - L.inset)); // not-look: clockwise from the left upper one
  }
  syncPicture(): void {
    this.flash.texture = this.pic.texture;
    this.flash.position.copyFrom(this.pic.position);
  }
  /** about its middle, wherever its own point is */
  get size(): number {
    return this.k;
  }
  set size(k: number) {
    this.k = k;
    this.card.scale.set(k);
    this.card.position.set(this.x + (this.w / 2) * (1 - k), this.y + (this.h / 2) * (1 - k));
  }
  start(): void {
    this.stop();
    this.lights.visible = true;
    gsap.killTweensOf(this.card.scale);
    this.runs.push(gsap.timeline().to(this, { size: L.down[0], duration: L.down[1], ease: ease.out }).to(this, { size: L.up[0], duration: L.up[1], ease: ease.out }).to(this, { size: 1, duration: L.rest, ease: ease.pop }));
    this.runs.push(gsap.timeline().fromTo(this.flash, { alpha: L.flash.a }, { alpha: L.flash.low, duration: L.flash.s, ease: ease.out }).to(this.flash, { alpha: L.flash.high, duration: L.lap / 2, ease: ease.wave, yoyo: true, repeat: -1 }));
    this.lamps.forEach((s, i) => void this.runs.push(gsap.timeline({ repeat: -1, delay: (i * L.lap) / this.lamps.length }).to(s, { alpha: 1, duration: L.lap * L.on, ease: ease.out }).to(s, { alpha: 0, duration: L.lap * (1 - L.on), ease: ease.linear })));
  }
  stop(): void {
    for (const t of this.runs) t.kill();
    this.runs.length = 0;
    for (const s of [this.flash, ...this.lamps]) s.alpha = 0;
    this.lights.visible = false;
    if (this.w) this.size = 1;
  }
}
