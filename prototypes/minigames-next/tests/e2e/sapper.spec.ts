// «Сапёр» (scenes/sapper.ts): its tile on the home, the two ends of a game, the words on every screen, what it takes of the
// memory and what it gives back, and that a still field is not drawn again and again.
import { test, expect, type Page } from "./fast";
import { clashes, open, probe, rested, settle, SIZES, texts } from "./helpers";
import { legible } from "../../src/design/tokens";
import { sapperLook } from "../../src/design/parts/sapper";

interface State { coach: { step: number; card: string; waits: boolean } | null; shade: number; light: number; busy: boolean; playing: boolean; still: boolean; quiet: boolean; living: boolean; win: boolean; deck: boolean; hats: { x: number; y: number; state: string }[] }
type Win = { __probe: { hook(n: string): State | undefined; stage(): Node }; __tele: { snapshot(): { textureMiB: number; drawCalls: number } } };
interface Node { label?: string; visible: boolean; children: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }

const state = (page: Page) => page.evaluate(() => (window as unknown as Win).__probe.hook("sapper"));
const tele = (page: Page) => page.evaluate(() => (window as unknown as Win).__tele.snapshot());
/** the sapper's tile on the home is tapped, the field has arrived and takes taps (none while the change of scene plays) */
async function enter(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const find = (c: Node): Node | undefined => (c.label === "mines_sq" && c.children.length ? c : c.children.reduce<Node | undefined>((r, k) => r ?? find(k), undefined));
    const b = find((window as unknown as Win).__probe.stage())!.getBounds();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.click(at.x, Math.min(at.y, page.viewportSize()!.height - 8));
  await page.waitForFunction(() => !!(window as unknown as Win).__probe.hook("sapper") && !(window as unknown as { __probe: { busy(): boolean } }).__probe.busy(), null, { timeout: 30_000 });
  await page.waitForTimeout(1200);
}
const free = (page: Page) => page.waitForFunction(() => ((s) => !s!.busy || s!.win)((window as unknown as Win).__probe.hook("sapper")), null, { timeout: 60_000 });
async function tap(page: Page, i: number): Promise<State> {
  const h = (await state(page))!.hats[i];
  await page.mouse.click(h.x, h.y);
  await page.waitForTimeout(200);
  await free(page);
  return (await state(page))!;
}
async function press(page: Page, ...words: string[]): Promise<void> {
  await page.waitForFunction((v) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => v.includes(t.text)), words, { timeout: 30_000 });
  await page.waitForTimeout(1200);
  const b = (await texts(page)).find((t) => words.includes(t.text))!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
}
/** the words are on the screen and have stopped coming in */
async function shown(page: Page, word: string): Promise<void> {
  await page.waitForFunction((v) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === v), word, { timeout: 30_000 });
  await settle(page);
}
async function readable(page: Page, where: string): Promise<void> {
  const t = await texts(page);
  expect(t.filter((x) => x.off).map((x) => x.text), `${where}: off the screen`).toEqual([]);
  expect(t.filter((x) => x.px < legible.px || x.squeeze < legible.squeeze || x.over > 0.5).map((x) => `${x.text} ${x.px}px x${x.squeeze}`), `${where}: too small`).toEqual([]);
  expect(clashes(t), `${where}: on each other`).toEqual([]);
}

test("the tile is closed until the game is open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // (the other tile of the demo is the reels', always open: scenes/homeGames.ts)
  await open(page, "q=low");
  expect((await texts(page)).filter((t) => t.text === "СКОРО")).toHaveLength(1);
  await page.goto("about:blank");
  await open(page, "q=low&sapper");
  expect((await texts(page)).filter((t) => t.text === "СКОРО")).toHaveLength(0);
});

for (const [w, h] of SIZES)
  test(`a won game ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&sapper=win");
    await enter(page);
    await readable(page, "start");
    for (const i of [4, 0, 8, 2]) {
      await tap(page, i);
      // the next hat may be opened while the prize still flies to its nest: the words are read when it has come
      await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper")!.quiet, null, { timeout: 30_000 });
      await readable(page, `hat ${i}`);
    }
    expect((await tap(page, 6)).win).toBe(true);
    await press(page, "ОТКРЫТЬ СУНДУК", "ОТКРЫТЬ"); // a small window has the short word
    await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper")!.deck, null, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await probe(page, "back");
    await page.waitForFunction(() => ((s) => !s!.deck && !s!.busy)((window as unknown as Win).__probe.hook("sapper")), null, { timeout: 30_000 });
    expect((await state(page))!.hats.every((x) => x.state === "closed")).toBe(true);
    expect(errors).toEqual([]);
  });

// the deck won in «Сапёр» leads back to it, not to the wheel (owner 2026-12-21)
test("the deck won here: its way out is «К САПЁРУ», and it comes back to the field", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&sapper=win");
  await enter(page);
  for (const i of [4, 0, 8, 2]) await tap(page, i);
  expect((await tap(page, 6)).win).toBe(true);
  await press(page, "ОТКРЫТЬ СУНДУК", "ОТКРЫТЬ");
  await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper")!.deck, null, { timeout: 30_000 });
  const words = async () => (await texts(page)).map((t) => t.text.replace(/\s+/g, " "));
  // a newbie's deck is three chests (games/chest/trio.ts): the free one is opened, its way out is then the only button
  type Trio = { chests: { x: number; y: number }[] };
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  await expect.poll(async () => (await words()).includes("ОТКРЫТЬ ВСЕ"), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const c = (await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio") as Trio)).chests[1];
  await page.mouse.click(c.x, c.y);
  await expect.poll(async () => (await words()).includes("К САПЁРУ"), { timeout: 30_000 }).toBe(true);
  expect(await words()).not.toContain("К КОЛЕСУ");
  await press(page, "К САПЁРУ");
  await page.waitForFunction(() => ((s) => !!s && !s.deck)((window as unknown as Win).__probe.hook("sapper")), null, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

/** the room is as lit as at the start: no shade over the field, the backdrop's lights at rest */
async function lit(page: Page, where: string): Promise<void> {
  await expect.poll(async () => ((s) => ({ shade: s.shade, light: s.light }))((await state(page))!), { timeout: 10_000, message: where }).toEqual({ shade: 0, light: sapperLook.room.lights.rest });
}

// two of a kind used to dim the room under words over it; the words went, the dim stayed till the end of the game (2026-12-19)
test("two of a kind and a different third leave the room lit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&sapper=win"); // a, b, a, c, a
  await enter(page);
  await lit(page, "start");
  for (const [i, where] of [[4, "first"], [0, "second"], [8, "the pair"], [2, "a different third"]] as const) {
    await tap(page, i);
    await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper")!.quiet, null, { timeout: 30_000 });
    await page.waitForTimeout(2500); // longer than the old dim took to settle
    await lit(page, where);
  }
  expect(errors).toEqual([]);
});

test("the bomb ends the game, the next one starts at once", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const errors = await open(page, "q=low&sapper=0.3&tr=1&bal=30");
  await enter(page);
  await tap(page, 1);
  const s = await tap(page, 5);
  expect(s.win).toBe(true);
  // the stars pay for the next game: the window says its price
  await press(page, "ЕЩЁ ЗА 25");
  await page.waitForFunction(() => !(window as unknown as Win).__probe.hook("sapper")!.busy, null, { timeout: 30_000 });
  await readable(page, "after the window");
  await lit(page, "after the bomb");
  await tap(page, 3);
  expect((await state(page))!.playing).toBe(true);
  expect(errors).toEqual([]);
});

test("nothing to pay with: the sheet opens, the hats stay", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=low&sapper=win&tr=0&free=0&bal=3");
  await enter(page);
  const h = (await state(page))!.hats[4];
  await page.mouse.click(h.x, h.y);
  await expect.poll(async () => (await texts(page)).some((t) => t.text.startsWith("Бесплатная попытка")), { timeout: 10_000 }).toBe(true);
  expect((await state(page))!.hats[4].state).toBe("closed");
});

test("left in the middle of a won game: the round waits, its hat open, and goes on to the window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&sapper=win&keys=1");
  await enter(page);
  await tap(page, 4);
  await probe(page, "back");
  await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper") === undefined, null, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth())).toBe(1);
  await enter(page);
  expect((await state(page))!.hats.map((h) => h.state).filter((x) => x === "open")).toEqual(["open"]);
  expect((await state(page))!.hats[4].state).toBe("open");
  for (const i of [0, 8, 2]) await tap(page, i);
  expect((await tap(page, 6)).win).toBe(true);
  expect(errors).toEqual([]);
});

// the home stays built under the game; what it alone draws leaves the GPU while the hats are on it
// Low draws High's sharp art since 2026-12-20 (design/tokens.ts quality.low: a 4 GB phone, its soft pictures at 1x): its
// budget is High's. Lite, the 2 GB phones' level, keeps the strict one.
const LIMIT: Record<string, number> = { ultra: 86, high: 86, low: 86, lite: 32 };
for (const q of ["ultra", "high", "low", "lite"])
  test(`memory ${q}: within the level's budget, and given back`, async ({ page }) => {
    test.setTimeout(360_000);
    await page.setViewportSize({ width: 390, height: 844 });
    // (a coupon is won: won videos and a discount open their chests whatever closes the window, chest-memory.spec.ts
    // measures those)
    const errors = await open(page, `q=${q}&keys=2&sapper=2.0.2.1.2&tr=99&coupon`);
    await page.waitForTimeout(3500);
    // the resting home makes its windows ahead: they are not the game's
    await rested(page);
    const home = (await tele(page)).textureMiB;
    const most: number[] = [];
    const sprites: number[] = [], left: number[] = [];
    for (let n = 0; n < 5; n++) {
      await enter(page);
      for (const i of [4, 0, 8, 2, 6]) most.push((await tap(page, i), await tele(page)).textureMiB);
      await page.waitForTimeout(1500);
      most.push((await tele(page)).textureMiB);
      await probe(page, "back");
      await page.waitForFunction(() => !(window as unknown as Win).__probe.hook("sapper")!.busy, null, { timeout: 30_000 });
      await probe(page, "back");
      await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper") === undefined, null, { timeout: 20_000 });
      await page.waitForTimeout(2500);
      left.push((await tele(page)).textureMiB);
      sprites.push((await probe<{ sprites: number }>(page, "mem")).sprites);
    }
    console.log(`sapper ${q}: home ${home}, game ${Math.max(...most)}, home again ${left.join(" ")} MiB; sprites ${sprites.join(" ")}`);
    expect(Math.max(...most)).toBeLessThanOrEqual(LIMIT[q]);
    // the window's pictures and a page of its letters stay for the next win, as after the wheel; every game after that adds nothing
    // (the last two games against the first two: every game makes two pictures of 512x512 anew, 1 MiB each, and on slow frames one of
    // them is missing after some games, the first one too, which is no growth; a real one, of more than 0.25 MiB a game, is still seen)
    expect(Math.max(...left.slice(0, 2))).toBeLessThanOrEqual(home + 8);
    expect(Math.min(...left.slice(-2))).toBeLessThanOrEqual(Math.max(...left.slice(0, 2)) + 0.5);
    expect(sprites.at(-1)!).toBeLessThanOrEqual(sprites[0] + 10);
    expect(errors).toEqual([]);
  });

test("the field left alone is drawn at the idle pace between its jumps", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=high&sapper");
  await enter(page);
  await page.mouse.move(5, 5);
  // 30 frames a second (core/loop.ts setIdle), the full pace only while a hat jumps
  const pace = () => page.evaluate(() => (window as unknown as { __probe: { pace(): { fps: number } } }).__probe.pace().fps);
  await expect.poll(pace, { timeout: 60_000, intervals: [30] }).toBe(30);
  expect((await state(page))!.living).toBe(true);
});

// The shared atlas never gives a page back (5.33 MiB of Lite's 32), so the win's own words have to fit in the three the home has.
// Three tries: the number counts 1, 2, 3, each a picture of its own (four pages and 36 MiB until 2026-12-24)
test("memory lite, three tries won: the count-up takes no page more, and the sheets' light is off the card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=lite&keys=2&sapper=1.0.1.2.1&tr=99");
  // the resting home has made its windows ahead: their pieces are in the atlas
  await page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): { made: boolean } | undefined } }).__probe.hook("prizes")?.made, null, { timeout: 60_000 });
  await enter(page);
  // and the standing field «не хватает звёзд», with its light
  await page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): { made: boolean } | undefined } }).__probe.hook("sapper")?.made, null, { timeout: 60_000 });
  for (const i of [4, 0, 8, 2]) await tap(page, i);
  expect((await tap(page, 6)).win).toBe(true);
  let most = 0;
  for (let t = 0; t < 16; t++) {
    await page.waitForTimeout(500);
    most = Math.max(most, (await tele(page)).textureMiB);
  }
  const { pages } = (await probe<{ atlas: { pages: number } }>(page, "mem")).atlas;
  // the window's two (the prize's own and the white one, 360 px on Lite); the third is the sheets' own copy of the white one
  const lights = (await probe<{ w: number; h: number }[]>(page, "textures")).filter((t) => t.w === 360 && t.h === 360).length;
  console.log(`sapper lite, three tries: ${most} MiB, ${pages} pages of the atlas, ${lights} lights`);
  expect.soft(most).toBeLessThanOrEqual(LIMIT.lite);
  expect.soft(pages).toBeLessThanOrEqual(3);
  expect.soft(lights).toBe(2);
  expect(errors).toEqual([]);
});

// ---- the first-game lesson (games/sapper/coach.ts) ----
const step = (page: Page, n: number) => page.waitForFunction((k) => (window as unknown as Win).__probe.hook("sapper")!.coach?.step === k, n, { timeout: 30_000 });
for (const [w, h] of [[320, 480], [390, 844], [844, 390]] as const)
  test(`the rules, then the lesson: the hat, then the nests, then nothing more, ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&sapper=win&sapIntro=1");
    await enter(page);
    // «КАК ИГРАТЬ» comes first; the lesson waits for its «ИГРАТЬ»
    await shown(page, "КАК ИГРАТЬ");
    await readable(page, "the rules");
    expect((await state(page))!.coach).toBeNull();
    await press(page, "ИГРАТЬ");
    await step(page, 1);
    await page.waitForTimeout(900); // the card has come
    await readable(page, "the hat's step");
    // any hat takes the first tap; the lesson waits for it to open, then lights the nests
    await page.mouse.click((await state(page))!.hats[4].x, (await state(page))!.hats[4].y);
    await step(page, 2);
    await page.waitForTimeout(900);
    await readable(page, "the nests' step");
    // the field takes no tap until «ПОНЯТНО»
    const h0 = (await state(page))!.hats[0];
    await page.mouse.click(h0.x, h0.y);
    await page.waitForTimeout(600);
    expect((await state(page))!.hats[0].state).toBe("closed");
    await press(page, "ПОНЯТНО");
    await step(page, 0);
    expect(await page.evaluate(() => localStorage.getItem("lbSapperIntro.done"))).toBe("1");
    expect((await tap(page, 0)).hats[0].state).toBe("open");
    expect((await state(page))!.coach!.step).toBe(0);
    expect(errors).toEqual([]);
  });

test("no rules and no lesson in the demo unless asked (the bot shows the rules on every entry)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=low&sapper=win");
  await enter(page);
  await page.waitForTimeout(1500);
  expect((await state(page))!.coach).toBeNull();
  expect((await texts(page)).some((t) => t.text === "КАК ИГРАТЬ")).toBe(false);
});

test("the rules on every entry, the lesson only once", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&sapper=win&sapRules=1");
  await page.evaluate(() => localStorage.setItem("lbSapperIntro.done", "1"));
  for (let n = 0; n < 2; n++) {
    await enter(page);
    await shown(page, "КАК ИГРАТЬ");
    await press(page, "ИГРАТЬ");
    await page.waitForFunction(() => !(window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "КАК ИГРАТЬ"), null, { timeout: 10_000 });
    expect((await state(page))!.coach).toBeNull();
    await probe(page, "back");
    await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper") === undefined, null, { timeout: 20_000 });
    await page.waitForTimeout(1500);
  }
  expect(errors).toEqual([]);
});

// ---- the field lives by itself after «ИГРАТЬ» (games/sapper/life.ts) ----
/** how far each hat is from its podium now, px of the screen */
const away = (page: Page) => page.evaluate(() => {
  type N = Node & { position: { x: number; y: number }; rotation: number };
  const find = (c: N, l: string): N | undefined => (c.label === l ? c : (c.children as N[]).reduce<N | undefined>((r, k) => r ?? find(k, l), undefined));
  const field = find((window as unknown as Win).__probe.stage() as N, "field")!;
  return Array.from({ length: 9 }, (_, i) => ((r) => Math.hypot(r.position.x, r.position.y) + Math.abs(r.rotation) * 100)(find(find(field, `hat${i}`)!, "ride")!));
});
/** how lit each hat is now, 0 … 1 */
const shine = (page: Page) => page.evaluate(() => {
  type N = Node & { tint: number };
  const find = (c: N, l: string): N | undefined => (c.label === l ? c : (c.children as N[]).reduce<N | undefined>((r, k) => r ?? find(k, l), undefined));
  const field = find((window as unknown as Win).__probe.stage() as N, "field")!;
  return Array.from({ length: 9 }, (_, i) => (find(find(field, `hat${i}`)!, "ride")!.tint & 255) / 255);
});
/** the pictures of the field's own lights that are drawn now (its veil, beams, motes, sparks) */
const lights = (page: Page) => page.evaluate(() => {
  type N = Node & { alpha: number; visible: boolean };
  const find = (c: N, l: string): N | undefined => (c.label === l ? c : (c.children as N[]).reduce<N | undefined>((r, k) => r ?? find(k, l), undefined));
  const drawn = (c: N): number => (!c.visible || c.alpha <= 0 ? 0 : c.children.length ? (c.children as N[]).reduce((n, k) => n + drawn(k), 0) : "texture" in c ? 1 : 0);
  const stage = (window as unknown as Win).__probe.stage() as N;
  return ["lifeBack", "lifeFront"].reduce((n, l) => n + drawn(find(stage, l)!), 0);
});
for (const [w, h] of [[320, 568], [390, 844]] as const)
  test(`the living field: it moves with no tap, a tap in the middle of it opens its hat, ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&sapper=win&sapRules=1");
    await enter(page);
    await shown(page, "КАК ИГРАТЬ");
    expect((await state(page))!.living, "under the rules it waits").toBe(false);
    // the veil of its opening hid the whole room under the rules (the owner's phone, 2026-12-24)
    expect(await lights(page), "nothing of its own light over the room before «ИГРАТЬ»").toBe(0);
    await press(page, "ИГРАТЬ");
    // every hat takes part by itself
    const most = Array<number>(9).fill(0);
    await expect.poll(async () => ((await away(page)).forEach((v, i) => (most[i] = Math.max(most[i], v))), Math.min(...most)), { timeout: 60_000, intervals: [30] }).toBeGreaterThan(4);
    // a hat is picked in the middle of a jump or a flight
    await flying(page);
    const at = (await state(page))!.hats[4];
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper")!.busy, null, { timeout: 10_000 });
    // every hat is back on its podium, and stays there while the hat opens
    await expect.poll(async () => Math.max(...(await away(page))), { timeout: 20_000, intervals: [30] }).toBe(0);
    // the light is on the picked hat, the others are a little darker (owner 2026-12-24)
    await expect.poll(async () => ((s) => s[4] > 0.97 && s.every((v, i) => i === 4 || v < 0.85))(await shine(page)), { timeout: 20_000, intervals: [30] }).toBe(true);
    await free(page);
    expect((await state(page))!.hats.map((x) => x.state)).toEqual(["closed", "closed", "closed", "closed", "open", "closed", "closed", "closed", "closed"]);
    // and goes on by itself; the opened one stays where it is
    await expect.poll(async () => Math.max(...(await away(page))), { timeout: 60_000, intervals: [30] }).toBeGreaterThan(4);
    for (const i of [0, 8, 2]) {
      await tap(page, i);
      expect((await away(page))[4]).toBe(0);
    }
    expect((await tap(page, 6)).win).toBe(true);
    await expect.poll(async () => (await state(page))!.living, { timeout: 20_000, message: "under the window it stands" }).toBe(false);
    expect(Math.min(...(await shine(page))), "and no light of its own is left on it").toBe(1);
    expect(await lights(page), "nor over the room").toBe(0);
    expect(errors).toEqual([]);
  });

/** a hat is in the air now */
const flying = (page: Page) => page.waitForFunction(() => {
  type N = Node & { position: { x: number; y: number } };
  const all = (c: N): N[] => [...(c.label === "ride" ? [c] : []), ...(c.children as N[]).flatMap(all)];
  return all((window as unknown as Win).__probe.stage() as N).some((r) => Math.hypot(r.position.x, r.position.y) > 12);
}, null, { timeout: 60_000 });
test("the living field: a window over it stops it, a bomb and a new game, left in the middle of a jump, on its side", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, "q=low&sapper=0.3&tr=9");
  await enter(page);
  await flying(page);
  const help = await page.evaluate(() => {
    const find = (c: Node, l: string): Node | undefined => (c.label === l ? c : c.children.reduce<Node | undefined>((r, k) => r ?? find(k, l), undefined));
    const b = find(find((window as unknown as Win).__probe.stage(), "sapper")!, "helpRound")!.getBounds();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.click(help.x, help.y);
  await shown(page, "КАК ИГРАТЬ");
  await expect.poll(async () => [(await state(page))!.living, Math.max(...(await away(page)))], { timeout: 20_000 }).toEqual([false, 0]);
  await press(page, "ИГРАТЬ");
  await flying(page);
  await tap(page, 1);
  expect((await tap(page, 5)).win).toBe(true);
  await press(page, "ИГРАТЬ ЕЩЁ", "ЕЩЁ");
  await page.waitForFunction(() => !(window as unknown as Win).__probe.hook("sapper")!.busy, null, { timeout: 30_000 });
  expect((await state(page))!.hats.every((x) => x.state === "closed")).toBe(true);
  await flying(page);
  await probe(page, "back");
  await page.waitForFunction(() => (window as unknown as Win).__probe.hook("sapper") === undefined, null, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  // and the way in again
  await enter(page);
  await flying(page);
  expect(errors).toEqual([]);
});

// ---- «?»: the rules at any time ----
for (const [w, h] of [[320, 568], [360, 640], [390, 844]] as const)
  test(`«?» at the wallet's end opens the rules, ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&sapper=win");
    await enter(page);
    const box = (label: string) => page.evaluate((l) => {
      type N = { label?: string; children: N[]; getBounds(): { x: number; y: number; width: number; height: number } };
      const find = (c: N, k: string): N | undefined => (c.label === k ? c : c.children.reduce<N | undefined>((r, x) => r ?? find(x, k), undefined));
      // the home stays built under the game with a wallet of its own: in the sapper's scene only
      const b = find(find((window as unknown as { __probe: { stage(): N } }).__probe.stage(), "sapper")!, l)!.getBounds();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    }, label);
    const help = await box("helpRound"), wallet = await box("walletRow"), stars = await box("starsChip"), arrow = await box("back");
    // at the right end past the wallet, as tall as its chips (owner 2026-12-21); a screen too narrow for the three beside
    // the arrow has it under the wallet's end
    const beside = wallet.x + wallet.w <= help.x && Math.abs(help.y + help.h / 2 - (stars.y + stars.h / 2)) < 2;
    expect(beside || help.y >= wallet.y + wallet.h, `«?» ${JSON.stringify(help)} and the wallet ${JSON.stringify(wallet)}`).toBe(true);
    expect(beside, `beside the wallet at ${w} px`).toBe(w >= 360);
    expect(arrow.x + arrow.w <= wallet.x, `the arrow ${JSON.stringify(arrow)} and the wallet ${JSON.stringify(wallet)}`).toBe(true);
    expect(help.x + help.w).toBeLessThanOrEqual(w);
    expect(Math.abs(help.h - stars.h), `«?» ${help.h} px, the stars chip ${stars.h} px`).toBeLessThan(4);
    await page.mouse.click(help.x + help.w / 2, help.y + help.h / 2);
    await shown(page, "КАК ИГРАТЬ");
    await readable(page, `the rules ${w}`);
    await press(page, "ИГРАТЬ");
    await page.waitForFunction(() => !(window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "КАК ИГРАТЬ"), null, { timeout: 10_000 });
    expect((await tap(page, 0)).hats[0].state).toBe("open");
    expect(errors).toEqual([]);
  });

// ---- «не хватает звёзд» ----
/** the free try's clock on the sheet, in seconds: its digits stand in cells, side by side on one line */
async function clock(page: Page): Promise<number> {
  const t = await texts(page), colon = t.find((x) => x.text === ":")!;
  const s = t.filter((x) => /^[\d:]$/.test(x.text) && Math.abs(x.y - colon.y) < 6).sort((a, b) => a.x - b.x).map((x) => x.text).join("");
  const [h, m, sec] = s.split(":").map(Number);
  return h * 3600 + m * 60 + sec;
}
for (const w of [390, 360])
  test(`the free try's timer ticks every second, no «Нужно», no video, ${w} px wide`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: w === 360 ? 640 : 844 });
    const errors = await open(page, `q=low&sapper=win&bal=0&free=0&tr=0&freeIn=1000`);
    await enter(page);
    const h = (await state(page))!.hats[4];
    await page.mouse.click(h.x, h.y);
    await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "НЕ ХВАТАЕТ ЗВЁЗД"), null, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    const seen = [await clock(page)];
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(1100);
      seen.push(await clock(page));
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i - 1] - seen[i], `second ${i}: ${seen.join(" ")}`).toBeGreaterThanOrEqual(1);
    expect(seen[0] - seen[3], seen.join(" ")).toBeLessThanOrEqual(5);
    expect(seen[0]).toBeLessThanOrEqual(1000);
    // the top (owner 2026-12-18): what the player has and the free try's row; no «Нужно», no video offer; the words whole and on the screen
    const words = (await texts(page)).map((t) => t.text);
    expect(words).toContain("Бесплатная попытка через");
    expect(words.filter((t) => /нужно|^видео$/i.test(t))).toEqual([]);
    await readable(page, `almost ${w}`);
    expect(errors).toEqual([]);
  });
