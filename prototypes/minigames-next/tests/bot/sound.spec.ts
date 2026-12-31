// The sound in the real game: only what the screen can play is held decoded, a game's sounds are there as it opens, the music goes on through
// all of it, and the page can be left and come back to any number of times (docs/AUDIO-PERFORMANCE.md).
import { readdirSync, statSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { enterAgain } from "./reelsPage";
import { backHome, errors, go, home, homeAtRest, installTelegram, mockServer, openGame, stateBody } from "./tg";

interface Heard { decoded: { file: string; mib: number; alive: boolean }[]; files: string[]; state: string; time: number; made: number; started: number }
declare global { interface Window { __sound: { look(): Heard; hide(on: boolean): void } } }

/** Watches what is decoded and played. A file is known by the bytes it was cut from. */
async function listen(page: Page, off: string[] = []): Promise<void> {
  // serve.mjs sends chunked bodies. Match the whole buffer before it is sliced, also for a streamed download.
  const assets = new URL("../../dist-bot/assets/", import.meta.url), sizes: Record<number, string> = {};
  for (const name of readdirSync(assets)) {
    const file = /^([\w-]+?)-[\w-]{8}\.(?:ogg|m4a)$/.exec(name)?.[1];
    if (!file) continue;
    const bytes = statSync(new URL(name, assets)).size;
    expect(sizes[bytes], `unique audio file size for ${name}`).toBeUndefined();
    sizes[bytes] = file;
  }
  await page.addInitScript(({ off, sizes }) => {
    for (const k of off) localStorage.setItem(k, "1");
    const files: string[] = [], names = new WeakMap<ArrayBuffer, string>(), decoded: { file: string; mib: number; ref: WeakRef<AudioBuffer> }[] = [];
    let ctx: AudioContext | null = null, made = 0, started = 0, hidden = false;
    const get = window.fetch.bind(window);
    window.fetch = async (...a) => {
      const r = await get(...a), file = /([\w-]+?)-[\w-]{8}\.(?:ogg|m4a)/.exec(String(a[0] instanceof Request ? a[0].url : a[0]))?.[1];
      if (!file) return r;
      files.push(file);
      return r;
    };
    const cut = ArrayBuffer.prototype.slice;
    ArrayBuffer.prototype.slice = function (...a) {
      const piece = cut.apply(this, a), name = names.get(this) ?? sizes[this.byteLength];
      if (name) names.set(piece, name);
      return piece;
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
      const file = names.get(data) ?? sizes[data.byteLength] ?? "?", b = await decode.call(this, data);
      decoded.push({ file, mib: (b.length * b.numberOfChannels * 4) / 1048576, ref: new WeakRef(b) });
      return b;
    };
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor() { super(); made++; ctx = this as unknown as AudioContext; }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { started++; return start.apply(this, a); };
    Object.defineProperty(document, "hidden", { get: () => hidden });
    window.__sound = {
      look: () => ({ decoded: decoded.map((d) => ({ file: d.file, mib: d.mib, alive: !!d.ref.deref() })), files, state: ctx?.state ?? "none", time: ctx?.currentTime ?? 0, made, started }),
      hide: (on) => {
        hidden = on;
        document.dispatchEvent(new Event("visibilitychange"));
      },
    };
  }, { off, sizes });
}
const look = (page: Page): Promise<Heard> => page.evaluate(() => window.__sound.look());
const EFFECTS = ["core", "show", "spin", "wheel", "reels", "prize", "chest", "room", "sapper"];
const effects = (h: Heard): string[] => [...new Set(h.decoded.map((d) => d.file).filter((f) => EFFECTS.includes(f)))].sort();
/** what is still held, MiB, once the browser has swept */
async function held(page: Page): Promise<number> {
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) {
      (window as unknown as { gc?: () => void }).gc?.();
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  return (await look(page)).decoded.reduce((s, d) => s + (d.alive ? d.mib : 0), 0);
}
const scene = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { __tele: { snapshot(): { scene: string } } }).__tele.snapshot().scene);
/** a touch where nothing is */
const touch = (page: Page): Promise<void> => page.mouse.click(4, 4);

test("each screen holds its own sounds, the music goes on through all of them, and none of it is missed", async ({ page }) => {
  const bad = errors(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ reels: true, keys: 2 }));
  await listen(page);
  await openGame(page);
  await homeAtRest(page);
  // the home's own part and a tune; the others are downloaded, not decoded
  await expect.poll(async () => new Set((await look(page)).files).size, { timeout: 60_000 }).toBeGreaterThanOrEqual(EFFECTS.length + 1);
  expect((await look(page)).decoded.map((d) => d.file)).not.toContain("?");
  expect(effects(await look(page))).toEqual(["core"]);
  expect((await look(page)).decoded.map((d) => d.file)).toContain("littlebows-theme");
  await touch(page);
  await expect.poll(async () => (await look(page)).state).toBe("running");
  expect(await held(page), "at the home, MiB").toBeLessThan(16);

  for (const [id, own] of [["reels", ["reels", "spin", "show", "prize"]], ["room", ["room", "wheel", "chest"]], ["profile", []]] as const) {
    // (the reels have a tile; the others are known to the navigation)
    if (id === "reels") await enterAgain(page);
    else await go(page, id);
    await expect.poll(() => scene(page), { timeout: 60_000 }).toBe(id);
    const now = effects(await look(page));
    // (they were asked for before the scene was built: they are here as it opens)
    for (const p of own) expect(now, `${p} in ${id}`).toContain(p);
    if (id === "reels") {
      await expect.poll(async () => (await look(page)).decoded.map((d) => d.file)).toContain("clockwork-fortune");
    }
    expect(await held(page), `in ${id}, MiB`).toBeLessThan(45);
    await backHome(page);
  }
  const t = (await look(page)).time;
  await page.waitForTimeout(500);
  expect((await look(page)).time).toBeGreaterThan(t);
  expect((await look(page)).made, "one sound card").toBe(1);
  expect((await look(page)).decoded.map((d) => d.file)).not.toContain("?");
  expect(bad).toEqual([]);
});

test("fifty visibility changes and fifty page returns: it sounds after each, on one sound card", async ({ page }) => {
  const bad = errors(page);
  await installTelegram(page);
  await mockServer(page);
  await listen(page);
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await look(page)).files.length, { timeout: 60_000 }).toBeGreaterThan(1);
  await touch(page);
  await expect.poll(async () => (await look(page)).state).toBe("running");
  for (let i = 0; i < 100; i++) {
    await page.evaluate((i) => {
      if (i % 2) window.__sound.hide(true);
      else dispatchEvent(new PageTransitionEvent("pagehide"));
    }, i);
    // back before it has gone quiet, while it stops, and long after
    await page.waitForTimeout([20, 150, 170, 400][i % 4]);
    await page.evaluate((i) => {
      if (i % 2) window.__sound.hide(false);
      else dispatchEvent(new PageTransitionEvent("pageshow"));
    }, i);
    await expect.poll(async () => (await look(page)).state, { message: `return ${i}` }).toBe("running");
  }
  const t = (await look(page)).time;
  await expect.poll(async () => (await look(page)).time).toBeGreaterThan(t);
  expect((await look(page)).made).toBe(1);
  expect((await look(page)).decoded.map((d) => d.file)).not.toContain("?");
  expect(bad).toEqual([]);
});

test("both switches off: no sound card, nothing downloaded", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await listen(page, ["lbMusicOff", "lbSoundOff"]);
  await openGame(page);
  await homeAtRest(page);
  await touch(page);
  await page.waitForTimeout(1500);
  const h = await look(page);
  expect([h.made, h.files.length, h.decoded.length]).toEqual([0, 0, 0]);
});
