// THE AVATAR of the home's top bar, the way to the profile.
import { Container, Sprite, type Texture } from "pixi.js";
import { go } from "../core/nav";
import { user } from "../core/telegram";
import { homeLook as H } from "../design/parts/home";
import { hex, touch } from "../design/tokens";
import { playerPhoto } from "../services/game";
import { atlasPiece } from "../ui/pixi/atlas";
import { screenHit } from "../ui/pixi/hit";
import { pic, pressable } from "../ui/pixi/kit";

/** the player's photo cut to the avatar's glass, drawn into the atlas once */
let photoTex: Texture | null = null;

// avatar: the polished gold ring and glossy violet glass of the game's round buttons (the close and plus ones, owner
// 2026-12-14: as tall as the wallet chips), the player's silhouette on the glass, the star badge
export class Avatar extends Container {
  private star: Sprite;

  constructor() {
    super({ label: "avatar" });
    const frame = pic("cx_base", H.avatar.size);
    // the silhouette baked once (a mask would cost three extra draw calls every frame), cut to the glass
    const ph = new Sprite(atlasPiece(H.photo.size, H.photo.size, (c) => {
      c.beginPath();
      c.arc(H.photo.mid, H.photo.mid, H.photo.mid, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = hex("violet2");
      c.beginPath();
      c.arc(H.photo.mid, H.photo.headY, H.photo.headR, 0, Math.PI * 2);
      c.ellipse(H.photo.mid, H.photo.bodyY, H.photo.bodyRx, H.photo.bodyRy, 0, 0, Math.PI * 2);
      c.fill();
    }));
    ph.anchor.set(0.5);
    ph.alpha = H.avatar.figureAlpha;
    // the player's Telegram photo takes the silhouette's place once it comes (baked the same way, cut to the glass)
    void playerPhoto().then((img) => {
      if (!img || ph.destroyed) return;
      photoTex ??= atlasPiece(H.photo.size, H.photo.size, (c) => {
        const k = H.photo.size / Math.min(img.width, img.height), w = img.width * k, h = img.height * k;
        c.beginPath();
        c.arc(H.photo.mid, H.photo.mid, H.photo.mid, 0, Math.PI * 2);
        c.clip();
        c.drawImage(img, (H.photo.size - w) / 2, (H.photo.size - h) / 2, w, h);
      });
      ph.texture = photoTex;
      ph.alpha = H.avatar.photoAlpha;
    });
    const star = pic("rb_star", H.avatarStar.size);
    this.star = star;
    star.position.set(H.top.avStar.x, H.top.avStar.y);
    this.addChild(frame, ph, star);
    const name = user()?.first_name;
    if (name) this.accessibleTitle = name;
    pressable(this, () => void go("profile"), { hit: { ...H.top.avHit } });
    // the narrow window draws it smaller: the zone grows back to the touch minimum on the screen, a gap short of the chips
    screenHit(this, H.top.avHit, { x: touch.gap, y: touch.gap });
  }

  anim(t: number): void {
    const star = this.star;
    const u = Math.sin((t / H.avatarStar.swingS) * Math.PI * 2);
    star.rotation = (u * H.avatarStar.swingDeg * Math.PI) / 180;
    star.scale.set((H.avatarStar.size / star.texture.width) * (H.avatarStar.scaleBase + H.avatarStar.scaleAmp * u));
  }
}
