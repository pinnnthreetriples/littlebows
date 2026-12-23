// Sheets of a bundle that nobody waits for at the way into a scene. Their lists of frames load with the bundle, so everything is built and
// placed at once; the pictures themselves come when the scene already stands (`fetchLater`), and go to the graphics card a sheet a
// frame (`putLater`). Until then the frames lie on a blank source, which must not be drawn: the scene shows nothing of them before.
import { Assets, ImageSource, Texture, type Spritesheet, type TextureSource, type UnresolvedAsset } from "pixi.js";

/** the blank a sheet's frames lie on, by the sheet's name: made once, filled at every visit */
const blanks = new Map<string, Texture>();
/** the files their pixels are taken from, on their way or here */
const files = new Map<string, { src: string; come: Promise<unknown> }>();
/** pixels of the last visit on their way out: who asks for the same files waits, or gets a picture that is being let go */
let leaving: Promise<unknown> = Promise.resolve();

function blankOf(sheet: string): Texture {
  let t = blanks.get(sheet);
  if (!t) {
    // with its smaller copies: letters and frames of these sheets are drawn at many sizes, without them their edges come out in steps
    blanks.set(sheet, (t = new Texture({ source: new ImageSource({ autoGenerateMipmaps: true }) })));
    t.source._sourceOrigin = ""; // the loader has no picture of its own to let go with the sheet
  }
  return t;
}
/** The loader is told, before the bundle is added, that the frames of these sheets lie on their blanks (Pixi's own way to give a sheet a picture). */
export function markLater(assets: UnresolvedAsset[], sheets: readonly string[]): void {
  for (const a of assets) {
    const sheet = sheets.find((s) => [a.alias].flat().includes(s));
    if (sheet) a.data = { ...(a.data as object), texture: blankOf(sheet) };
  }
}
/** The bundle's lists of frames are here: each blank is made as big as its sheet, before anything is built from it. */
export function sizeLater(sheets: readonly string[]): void {
  for (const name of sheets) {
    const list = Assets.get<Spritesheet>(name), { w, h } = list.data.meta.size as { w: number; h: number }, k = list.resolution, { source } = blankOf(name);
    source.resource = null;
    source.uploadMethodId = "unknown"; // Pixi's word for a source without pixels: drawn by mistake it is clear, not an error
    source.resize(w / k, h / k, k);
  }
}
/** The pictures themselves, all at once, decoded off the main thread. Rejects when one did not come. */
export async function fetchLater(sheets: readonly string[]): Promise<void> {
  await leaving;
  await Promise.all(sheets.map(async (name) => {
    const at = new URL(Assets.resolver.resolve(name).src!, document.baseURI), src = new URL(Assets.get<Spritesheet>(name).data.meta.image!, at).href, come = Assets.load<Texture>(src);
    files.set(name, { src, come });
    await come;
  }));
}
/** A sheet's frames get their pixels: the source to put on the graphics card. */
export function putLater(sheet: string): TextureSource {
  const from = Assets.get<Texture>(files.get(sheet)!.src).source, to: TextureSource = blankOf(sheet).source;
  if (Object.keys(to._gpuData).length) console.error(`drawn before it came: the sheet «${sheet}» (its picture belongs on another one, src/design/art.ts)`);
  to.resource = from.resource;
  to.alphaMode = from.alphaMode;
  to.uploadMethodId = from.uploadMethodId;
  to.update();
  return to;
}
/** The scene goes: the pixels leave the graphics card and the memory. */
export function dropLater(sheets: readonly string[]): void {
  const old: Promise<unknown>[] = [leaving];
  for (const name of sheets) {
    const { source } = blankOf(name), file = files.get(name);
    source.unload();
    source.resource = null;
    source.uploadMethodId = "unknown";
    files.delete(name);
    // not before it has come: the loader would keep what comes after it was told to let go
    if (file) old.push(file.come.then(() => Assets.unload(file.src)).catch(() => undefined));
  }
  leaving = Promise.all(old);
}
