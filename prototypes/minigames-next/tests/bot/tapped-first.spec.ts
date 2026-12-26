// What the player tapped is fetched first. The home brings the other screens' pictures while it rests (4 MB on a first visit); asked for all
// at once, they kept a quick player on a slow net waiting 25 s for «Сапёр» instead of 8. They come one by one and stop at a tap.
import { test, expect } from "@playwright/test";
import { home, installTelegram, mockServer, openGame, stateBody, tapText, texts } from "./tg";

test("«Сапёр» tapped while the home fetches ahead: one picture at most is on its way before its own, and none is asked for till they are in", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ sapper: true }));
  const going = new Set<string>(), after: string[] = [];
  let tapped: string[] | null = null, came = false, begun = "";
  // the sheet the home was fetching at the tap: its list, its first page, and only after that page its second one
  const sheet = (name: string) => name.replace(/(-\d+)?-.{10}(@2x)?\.webp(\.json)?$/, "");
  page.on("request", (r) => {
    const name = /\/assets\/((?:win|shop|night|room|portal|streak)\/[^/]+\.webp(?:\.json)?)$/.exec(new URL(r.url()).pathname)?.[1];
    if (name && !tapped) begun = sheet(name);
  });
  // a slow net for all that comes after the start
  await page.route(/\/assets\/(win|shop|night|room|portal|streak|sapper)\/[^/]+\.webp$/, async (r) => {
    const name = new URL(r.request().url()).pathname.split("/assets/")[1]!, own = name.startsWith("sapper/");
    if (own) tapped ??= [...going];
    else if (tapped && !came) after.push(name);
    if (!own) going.add(name);
    // its own come slower: what the home would ask for meanwhile has the time to show
    await new Promise((ok) => setTimeout(ok, own ? 5000 : 1500));
    going.delete(name);
    if (own) came = true;
    await r.continue();
  });
  await openGame(page);
  await home(page);
  await expect.poll(() => going.size, { timeout: 20_000, intervals: [50] }).toBeGreaterThan(0);
  await tapText(page, /^Сапёр$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), { timeout: 30_000 }).toBe(true);
  expect(tapped, "its pictures were not there yet").not.toBeNull();
  expect(tapped!.length, `on their way before it: ${tapped!.join(", ")}`).toBeLessThanOrEqual(1);
  // what was begun is brought to its end: the tap may come between the two pages of one sheet, with none of them on its way (CI 2026-12-26)
  expect(after.filter((name) => sheet(name) !== begun), `asked for while the player waits (begun: ${begun})`).toEqual([]);
});
