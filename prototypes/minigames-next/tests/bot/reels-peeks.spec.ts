import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { adminServer } from "./owner";
import { reelsList, reelsSpin, reelsVideos } from "./reels";
import { enter, openChest, sale, saleGone, server, until, videoChests } from "./reelsPage";
import { errors, json, settle, stateBody, tapLabel, tapText } from "./tg";

/** The second orb must use a live sheet even after the chest page unloaded its own. */
const liveFilm = (page: Page, visible: boolean): Promise<boolean> => page.evaluate((playing) => {
  interface Node {
    label?: string; children?: Node[]; visible: boolean;
    shown?: { frames: { source: { destroyed: boolean } }[] };
  }
  const find = (n: Node): Node | undefined => n.label === "peekTease" ? n : n.children?.map(find).find(Boolean);
  const stage = (window as unknown as { __probe: { stage(): Node } }).__probe.stage();
  const slots = find(stage)?.children;
  if (slots?.length !== 3) return false;
  const slot = slots[1];
  return (!playing || !!slot?.visible) && slot?.children?.[1]?.shown?.frames[0].source.destroyed === false;
}, visible);

const sheet = () => {
  const s = peekLook.sheet;
  return sharp({ create: {
    width: s.cell * s.cols, height: s.cell * Math.ceil(s.frames / s.cols), channels: 3, background: "#00ff00",
  } }).webp().toBuffer();
};

test("practice: the reels open before a slow retry and use the owner's previews when they arrive", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lbPractice", "1");
  });
  await adminServer(page, stateBody({ admin: true, reels: true }));
  const body = await sheet(), peeks = ["a", "b", "c"].map((x) => "/next/peek/" + x.repeat(22) + ".webp");
  let calls = 0, send = (): void => undefined;
  const slow = new Promise<void>((r) => (send = r));
  await page.route("**/api/admin/practice", async (r) => {
    if (++calls === 1) return json(r, {}, 502);
    await slow;
    await json(r, { peeks, chest_price: 6, video_stars: 60 });
  });
  await page.route("**/next/peek/**", (r) => r.fulfill({ contentType: "image/webp", body }));
  await enter(page);
  await expect.poll(() => calls).toBe(2);
  expect(await liveFilm(page, false)).toBe(false);
  send();
  await expect.poll(() => liveFilm(page, false)).toBe(true);
  expect(calls).toBe(2);
});

test("«Барабаны»: the next spin uses fresh previews after unchosen videos return", async ({ page }) => {
  test.setTimeout(180_000);
  const wrong = errors(page);
  await server(page, { tries: 5, stars: 100, keys: 1 });
  const body = await sheet();
  const urls = ["a", "b", "c", "d"].map((x) => "/next/peek/" + x.repeat(22) + ".webp");
  let released = false, refreshed = false, spins = 0;
  // Even with an old server the fourth sheet must only load once it is in the visible three.
  await page.route("**/api/reels", (r) => json(r, reelsList({ tease_peeks: released ? urls.slice(2) : urls })));
  await page.route("**/next/peek/**", (r) => {
    if (r.request().url().endsWith(urls[3])) refreshed = true;
    return r.fulfill({ status: 200, contentType: "image/webp", body });
  });
  const grid = [["s1", "s2", "s3", "s4"], ["s8", "s8", "s7", "s1"], ["s2", "s1", "s4", "s3"], ["s6", "s5", "s8", "s7"]];
  await page.route("**/api/reels/spin", (r) => json(r, ++spins === 1
    ? reelsVideos(1, { play_id: 493, tries: 4, chests: { count: 3, price: 6, left: 900, peeks: urls.slice(0, 3) } })
    : reelsSpin({ grid, tease_peeks: urls.slice(2) }, { play_id: 494, tries: 3 })));
  const choose = videoChests(() => 4);
  await page.route("**/api/play/chest", (r) => {
    if (r.request().postDataJSON().action === "skip") released = true;
    return choose(r);
  });
  await enter(page);
  await settle(page);
  await expect.poll(() => liveFilm(page, false)).toBe(true);
  expect(refreshed).toBe(false);
  await tapLabel(page, "gem");
  await openChest(page, 0);
  expect(refreshed).toBe(false);
  await tapText(page, /^Забрать это$/, 60_000);
  await expect.poll(async () => (await sale(page))?.taken).toEqual([0]);
  await tapText(page, /^К барабанам$/, 60_000);
  await saleGone(page);
  await until(page, (r) => !r.busy, "the reels rest");
  await expect.poll(() => refreshed && liveFilm(page, false)).toBe(true);
  await tapLabel(page, "gem");
  await expect.poll(() => liveFilm(page, true), { intervals: [100] }).toBe(true);
  await until(page, (r) => !r.busy, "the next spin ends");
  expect(wrong).toEqual([]);
});

test("an ordinary spin loads a new sample and an empty sample clears it", async ({ page }) => {
  test.setTimeout(150_000);
  const wrong = errors(page);
  await server(page, { tries: 5, stars: 100, keys: 1 });
  const body = await sheet(), urls = ["q", "r", "s"].map((x) => "/next/peek/" + x.repeat(22) + ".webp");
  const loaded = new Set<string>();
  let spins = 0;
  await page.route("**/api/reels", (r) => json(r, reelsList()));
  await page.route("**/next/peek/**", (r) => {
    loaded.add(new URL(r.request().url()).pathname);
    return r.fulfill({ status: 200, contentType: "image/webp", body });
  });
  await page.route("**/api/reels/spin", (r) => json(r, reelsSpin(
    { tease_peeks: ++spins === 1 ? urls : [] }, { play_id: 800 + spins, tries: 5 - spins })));
  await enter(page);
  await settle(page);
  expect(await liveFilm(page, false)).toBe(false);
  await tapLabel(page, "gem");
  await expect.poll(() => liveFilm(page, false)).toBe(true);
  expect(loaded).toEqual(new Set(urls));
  await until(page, (r) => !r.busy, "first spin ends");
  await tapLabel(page, "gem");
  await expect.poll(() => spins).toBe(2);
  await expect.poll(() => liveFilm(page, false)).toBe(false);
  await until(page, (r) => !r.busy, "second spin ends");
  expect(wrong).toEqual([]);
});
