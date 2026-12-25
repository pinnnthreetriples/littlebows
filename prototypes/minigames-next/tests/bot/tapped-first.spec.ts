// What the player tapped is fetched first. The home brings the other screens' pictures while it rests (4 MB on a first visit); asked for all
// at once, they kept a quick player on a slow net waiting 25 s for «Сапёр» instead of 8. They come one by one and stop at a tap.
import { test, expect } from "@playwright/test";
import { home, installTelegram, mockServer, openGame, stateBody, tapText, texts } from "./tg";

test("«Сапёр» tapped while the home fetches ahead: one picture at most is on its way before its own, and none is asked for till they are in", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ sapper: true }));
  const going = new Set<string>(), after: string[] = [];
  let tapped: string[] | null = null, came = false;
  // a slow net for all that comes after the start
  await page.route(/\/assets\/(win|shop|night|room|portal|streak|sapper)\/[^/]+\.webp$/, async (r) => {
    const name = new URL(r.request().url()).pathname.split("/assets/")[1]!, own = name.startsWith("sapper/");
    if (own) tapped ??= [...going];
    else if (tapped && !came) after.push(name);
    if (!own) going.add(name);
    await new Promise((ok) => setTimeout(ok, 1500));
    going.delete(name);
    if (own) came = true;
    await r.continue();
  });
  await openGame(page);
  await home(page);
  await expect.poll(() => going.size, { timeout: 20_000, intervals: [50] }).toBeGreaterThan(0);
  await tapText(page, /^САПЁР$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
  expect(tapped, "its pictures were not there yet").not.toBeNull();
  expect(tapped!.length, `on their way before it: ${tapped!.join(", ")}`).toBeLessThanOrEqual(1);
  // the second page of a sheet comes with its first: that one was on its way already
  const sheet = (name: string) => name.replace(/-\d+-[^/]+$/, "");
  expect(after.filter((name) => !tapped!.some((t) => sheet(t) === sheet(name))), "asked for while the player waits").toEqual([]);
});
