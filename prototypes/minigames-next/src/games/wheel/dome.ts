// The green dome in the wheel's centre with «КРУТИТЬ» (old .go): it breathes, a light band crosses it now and then, its
// word shines; a press spins. Shared by the home's game mode and the secret room (old index.html, both sets).
import { Container, Sprite } from "pixi.js";
import { homeLook } from "../../design/parts/home";
import { sheen as sheenTex } from "../../fx/textures";
import { lerp } from "../../fx/curves";
import { t as tr } from "../../services/i18n";
import { pic, pressable } from "../../ui/pixi/kit";
import { shine } from "../../ui/pixi/letters";
import { Sticker } from "../../ui/pixi/sticker";

const H = homeLook;

export class SpinDome extends Container {
  readonly word: Sticker;
  private glass: Sprite;
  private band = new Sprite(sheenTex());
  private loop: ReturnType<typeof shine>;
  constructor(onTap: () => void) {
    super({ label: "dome" });
    const A = H.domeAnim;
    this.glass = pic("rd_green", A.size);
    this.band.anchor.set(0.5);
    this.band.blendMode = "add";
    this.band.alpha = 0;
    this.word = new Sticker({ text: tr("wheel.spin"), style: "btnGreen", tone: { size: A.wordSize, sw: A.wordSw, depth: A.wordDepth }, fit: A.wordFit, letters: true, hot: true });
    this.addChild(this.glass, this.band, this.word);
    this.loop = shine(this.word, { ...H.shine.dome });
    pressable(this, onTap, { hit: { ...H.dome.hit } });
  }
  update(t: number): void {
    const A = H.domeAnim;
    const u = 0.5 + 0.5 * Math.sin((t / A.pulseS) * Math.PI * 2);
    this.glass.scale.set((A.size / this.glass.texture.width) * (1 + A.pulseAmp * u));
    const k = (t % A.shinePeriod) / A.shinePeriod;
    this.band.visible = k > A.shineFrom && k < A.shineTo;
    this.band.x = lerp(-A.shineX, A.shineX, (k - A.shineFrom) / A.shineLen);
    this.band.width = H.dome.shine.w;
    this.band.height = H.dome.shine.h;
    this.band.alpha = H.dome.shine.alpha;
  }
  dispose(): void {
    this.loop.kill();
  }
}
