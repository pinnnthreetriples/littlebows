// The card of «Барабаны» on the home: its picture comes by itself, the start of the game does not wait for it. However late it comes, and after it
// failed, the card is there.
import { expect, test, type Page } from "@playwright/test";
import { server } from "./reelsPage";
import { allFrames, errors, home, installTelegram, mockServer, openGame, stateBody, watch } from "./tg";

// Observe the same intermediate frames as a player. The usual test clock skips ahead during a slow frame.
async function animatedHome(page: Page): Promise<void> {
  await allFrames(page, false);
  await installTelegram(page, { playersClock: true });
  await mockServer(page, stateBody({ reels: true, free: false, tries: 2, wallet: { play: 0, out: 100 }, keys: 1 }));
}

interface Node { label?: string; children?: Node[]; x: number; alpha: number; texture?: { source: { resource: HTMLCanvasElement } } }
/** the game cards of the home, in their order */
const cards = (page: Page): Promise<string> => page.evaluate(() => {
  const all = (n: Node): string[] => [...(n.label === "reels_sq" || n.label === "mines_sq" ? [n.label] : []), ...(n.children ?? []).flatMap(all)];
  // (a card's picture has the name of its card)
  return [...new Set(all((window as unknown as { __probe: { stage(): Node } }).__probe.stage()))].join();
});
const BOTH = "reels_sq,mines_sq";

/** The frame and the neighbouring card keep their places when the local cover is repainted. */
const row = (page: Page, observe = false) => page.evaluate((observe) => {
  const find = (n: Node): Node | undefined => n.children?.some((c) => c.label === "mines_sq") && n.children.some((c) => c.label === "reels_sq") ? n : n.children?.map(find).find(Boolean);
  const games = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())!.children!;
  const art = games.map((g) => g.children!.find((c) => c.label === g.label)!);
  const widths = () => art.map((p) => p.texture!.source.resource.width);
  const x = games.map((c) => c.x), width = widths();
  const covered = () => games[0].children!.some((c) => c.label === "reelsCover");
  const probe = window as unknown as { fade?: { blended: boolean; moved: boolean } };
  if (observe) {
    const fade = { blended: false, moved: false };
    probe.fade = fade;
    const previous = art[0].texture;
    const frame = (): void => {
      if (covered() && art[0].alpha > 0 && art[0].alpha < 1) fade.blended = true;
      if (games.some((c, i) => c.x !== x[i]) || widths().some((w, i) => w !== width[i])) fade.moved = true;
      if (art[0].texture === previous || covered()) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  return { x, width, image: art[0].texture!.source.resource.toDataURL(), covered: covered(), alpha: art[0].alpha, fade: probe.fade };
}, observe);

test("the picture of «Барабаны» comes after the home: their card is there at once, the server is not asked again", async ({ page }) => {
  const wrong = errors(page), w = watch(page);
  await animatedHome(page);
  let come = (): void => {};
  const late = new Promise<void>((r) => (come = r));
  await page.route("**/assets/reelsTile/**", async (r) => {
    await late;
    await r.continue();
  });
  // History is required for boot, but the picture can already be in flight.
  const requested = page.waitForRequest("**/assets/reelsTile/**");
  await page.route("**/api/wallet/history**", async (r) => {
    await requested;
    await r.fallback();
  });
  await openGame(page);
  await home(page);
  expect(await cards(page), "both places are reserved before the picture arrives").toBe(BOTH);
  const before = await row(page, true);
  expect(before.width[0]).toBe(before.width[1]);
  expect(w.all.filter((r) => r.url().includes("/reelsTile/"))).toHaveLength(1);
  const first = w.all.indexOf(await requested);
  expect(w.all.slice(0, first).some((r) => /lb-assets-lazy|\/assets\/reels\//.test(r.url())), "no game bundle or lazy manifest for a cover").toBe(false);
  const asked = w.count("/api/state");
  come();
  await expect.poll(async () => (await row(page)).image !== before.image, { timeout: 10_000 }).toBe(true);
  await expect.poll(() => row(page)).toMatchObject({
    x: before.x, width: before.width, covered: false, alpha: 1, fade: { blended: true, moved: false },
  });
  expect(w.count("/api/state"), "not by the home's next look at the server").toBe(asked);
  expect(wrong).toEqual([]);
});

test("the picture of «Барабаны» comes while the home's parts come in: they are not cut short", async ({ page }) => {
  await animatedHome(page);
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
