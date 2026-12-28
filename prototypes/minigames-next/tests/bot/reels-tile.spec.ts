// The card of «Барабаны» on the home: its picture comes by itself, the start of the game does not wait for it. However late it comes, and after it
// failed, the card is there.
import { expect, test, type Page } from "@playwright/test";
import { server } from "./reelsPage";
import { errors, home, openGame, watch } from "./tg";

interface Node { label?: string; children?: Node[]; x: number; texture?: { source: { resource: HTMLCanvasElement } } }
/** the game cards of the home, in their order */
const cards = (page: Page): Promise<string> => page.evaluate(() => {
  const all = (n: Node): string[] => [...(n.label === "reels_sq" || n.label === "mines_sq" ? [n.label] : []), ...(n.children ?? []).flatMap(all)];
  // (a card's picture has the name of its card)
  return [...new Set(all((window as unknown as { __probe: { stage(): Node } }).__probe.stage()))].join();
});
const BOTH = "reels_sq,mines_sq";

/** The frame and the neighbouring card keep their places when the local cover is repainted. */
const row = (page: Page) => page.evaluate(() => {
  const find = (n: Node): Node | undefined => n.children?.some((c) => c.label === "mines_sq") && n.children.some((c) => c.label === "reels_sq") ? n : n.children?.map(find).find(Boolean);
  const games = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())!.children!;
  const art = games[0].children!.find((c) => c.label === "reels_sq")!.texture!.source.resource;
  return { x: games.map((c) => c.x), width: art.width, image: art.toDataURL() };
});

test("the picture of «Барабаны» comes after the home: their card is there at once, the server is not asked again", async ({ page }) => {
  const wrong = errors(page), w = watch(page);
  await server(page, { tries: 2, stars: 100, keys: 1 });
  let come = (): void => {};
  const late = new Promise<void>((r) => (come = r));
  await page.route("**/assets/reelsTile/**", async (r) => {
    await late;
    await r.continue();
  });
  await openGame(page);
  await home(page);
  expect(await cards(page), "both places are reserved before the picture arrives").toBe(BOTH);
  const before = await row(page);
  const asked = w.count("/api/state");
  come();
  await expect.poll(async () => (await row(page)).image !== before.image, { timeout: 10_000 }).toBe(true);
  expect(await row(page)).toMatchObject({ x: before.x, width: before.width });
  expect(w.count("/api/state"), "not by the home's next look at the server").toBe(asked);
  expect(wrong).toEqual([]);
});

test("the picture of «Барабаны» comes while the home's parts come in: they are not cut short", async ({ page }) => {
  await server(page, { tries: 2, stars: 100, keys: 1 });
  await page.route("**/assets/reelsTile/**", async (r) => {
    await page.waitForFunction(() => performance.getEntriesByName("lb-entrance").length > 0, null, { timeout: 60_000 });
    await r.continue();
  });
  // the light behind the wheel comes in from 0 to 1: every step of it seen, frame by frame
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { __aura: number[] }).__aura = []);
    const look = (): void => {
      const p = (window as unknown as { __probe?: { hook(n: string): { aura: number } | undefined } }).__probe?.hook("homeEntrance");
      if (p && performance.getEntriesByName("lb-entrance").length) seen.push(p.aura);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openGame(page);
  await home(page);
  await expect.poll(() => cards(page), { timeout: 10_000, message: "the card came with its picture" }).toBe(BOTH);
  const steps = await page.evaluate(() => (window as unknown as { __aura: number[] }).__aura.filter((a) => a > 0 && a < 1).length);
  expect(steps, "the light came in step by step").toBeGreaterThan(1);
});

test("the picture of «Барабаны» did not load: it is asked for again when the player is back", async ({ page }) => {
  await server(page, { tries: 2, stars: 100, keys: 1 });
  let net = false;
  await page.route("**/assets/reelsTile/**", (r) => (net ? r.continue() : r.abort("failed")));
  const failed = page.waitForEvent("requestfailed", (r) => r.url().includes("/reelsTile/"));
  await openGame(page);
  await failed;
  await home(page);
  expect(await cards(page), "a failed image leaves both games available").toBe(BOTH);
  const before = await row(page);
  net = true;
  await expect(async () => {
    // back from the background (scenes/home.ts `returned`; not heard twice within 3 s)
    await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(async () => (await row(page)).image !== before.image, { timeout: 4000 }).toBe(true);
  }).toPass({ timeout: 20_000 });
  expect(await row(page)).toMatchObject({ x: before.x, width: before.width });
});
