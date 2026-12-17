// node tools/polish/home-crop.mjs in.png out.png x y w h [scale] : crops a region (CSS px of the 2x shot) and enlarges it.
import sharp from "sharp";
const [i, o, x, y, w, h, k = "1"] = process.argv.slice(2);
await sharp(i).extract({ left: +x * 2, top: +y * 2, width: +w * 2, height: +h * 2 }).resize({ width: Math.round(+w * 2 * +k) }).png().toFile(o);
