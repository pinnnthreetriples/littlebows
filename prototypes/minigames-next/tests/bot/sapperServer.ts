// «Сапёр» and the wheel against a server that remembers the plays made, as the real one does: the balance has a play's won
// tries at once, the last play (and a play by its id) follows the choices, a second paid play is one more in the list.
import { expect, type Page } from "@playwright/test";
import { errors, installTelegram, json, mockServer, openGame, playBody, stateBody, stillness, tapText, texts, watch } from "./tg";

export type Prize = "video" | "tries" | "sale" | "bomb" | "coupon";
export const LONG = { timeout: 60_000 };
export const SHOP = "https://t.me/shop_test_bot?start=videos";
const OFFER = { percent: 20, left: 86_400, scope: "video", won: true, options: [], tip: null, videos_url: SHOP };
const SALE = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
const NOTHING = { videos: 0, held: false, cards: undefined, order_id: null, product_name: "" };
const PRIZES: Record<Prize, Record<string, unknown>> = {
  video: { videos: 1, held: true, cards: undefined, chests: { count: 3, price: 6, left: 840 }, product_name: "1 видео" },
  tries: { ...NOTHING, won_tries: 2 },
  sale: { ...NOTHING, discount: 20, sale: SALE },
  bomb: { ...NOTHING, product_name: "Пусто" },
  coupon: { ...NOTHING, discount: 20, coupon: true, offer: OFFER },
};
/** the hats of «Сапёр» by their sector (0 video, 1 tries, 2 discount, 3 bomb): the shortest games, a hat takes seconds to open */
const REVEAL: Record<Prize, number[]> = { video: [0, 0, 0], tries: [1, 1, 1], sale: [2, 2, 2], bomb: [0, 3], coupon: [2, 2, 2] };
/** the sector of the wheel that shows the prize */
const WHEEL: Record<Prize, number> = { video: 0, tries: 1, sale: 2, coupon: 3, bomb: 4 };
type Body = Record<string, unknown> & { play_id: number; game_id: number; chests?: unknown; held?: boolean; sale?: typeof SALE | { state: string } };

export interface Server {
  w: ReturnType<typeof watch>;
  errs: string[];
  tries: number;
  stars: number;
  made: Body[];
  /** what the next plays of «Сапёр» and of the wheel win, in turn */
  sapper: Prize[];
  wheel: Prize[];
  /** /api/plays/last does not answer */
  down: boolean;
  /** the plays are too old to be told */
  forgot: boolean;
  /** a play's answer waits for this (the play is made at once, as on the server) */
  gate: Promise<void> | null;
  /** the plays asked of «Сапёр» (3) or the wheel (1) */
  posts(game: 1 | 3): number;
  /** a round of «Сапёр» a page before this one left unseen: made, and stored on the device */
  seed(prize: Prize): Promise<void>;
}

export async function sapperServer(page: Page, over: { sapper?: Prize[]; wheel?: Prize[]; tries?: number; stars?: number } = {}): Promise<Server> {
  const w = watch(page), errs = errors(page);
  const s: Server = {
    w, errs, tries: over.tries ?? 3, stars: over.stars ?? 100, made: [], sapper: over.sapper ?? [], wheel: over.wheel ?? [], down: false, forgot: false, gate: null,
    posts: (game) => w.of("/api/play").filter((h) => h.body?.game_id === game).length,
    seed: async (prize) => {
      const { play_id } = make(3, prize);
      await page.addInitScript((id) => {
        if (sessionStorage.getItem("seeded")) return; // a reload keeps what the page made of it
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("lbUnseen", JSON.stringify({ 3: id }));
      }, play_id);
    },
  };
  /** one play, as the server makes it */
  const make = (game: 1 | 3, prize: Prize): Body => {
    const won = (PRIZES[prize].won_tries as number | undefined) ?? 0;
    if (s.tries > 0) s.tries += won - 1;
    else [s.stars, s.tries] = [s.stars - 25, s.tries + won];
    const reveal = REVEAL[prize], sector = game === 3 ? reveal[reveal.length - 1] : WHEEL[prize];
    const body = playBody({ ...PRIZES[prize], play_id: 41 + s.made.length, game_id: game, tier_id: game, sector, free: false, tries: s.tries, stars_balance: s.stars, params: game === 3 ? { reveal, bomb: prize === "bomb" } : { segment: sector } }) as unknown as Body;
    s.made.push(body);
    return body;
  };
  const state = () => {
    const b = stateBody({ sapper: true, tries: s.tries, stars: s.stars, free: false });
    b.games.forEach((g) => (g.free_available = false));
    for (const list of [b.games[0].tiers[0].sectors, b.games[0].tiers[0].prizes]) {
      Object.assign(list[0], { videos: 1, name: "1 видео" });
      Object.assign(list[1], { videos: 0, tries: 2, name: "2 попытки" });
      Object.assign(list[2], { videos: 0, discount: 20, name: "Скидка 20%" });
      Object.assign(list[3], { videos: 0, discount: 20, coupon: true, name: "Купон 20%" });
    }
    const mines = b.games.find((g) => g.kind === "mines")!.tiers[0];
    mines.sectors = mines.sectors.map((x) => (x.index === 0 ? { ...x, videos: 1 } : x));
    // a coupon once won is the player's discount
    return s.made.some((p) => p.coupon) ? { ...b, offer: OFFER } : b;
  };
  await installTelegram(page);
  await mockServer(page, state());
  await page.route("**/api/state", (r) => json(r, state()));
  await page.route("**/api/play", async (r) => {
    const game = (r.request().postDataJSON() as { game_id: 1 | 3 }).game_id;
    const prize = (game === 3 ? s.sapper : s.wheel).shift();
    if (!prize) return json(r, { error: "notice", message: "a play the scenario did not expect" }, 400);
    const answer = structuredClone(make(game, prize));
    await s.gate;
    return json(r, answer);
  });
  await page.route("**/api/plays/last**", (r) => {
    if (s.down) return json(r, { error: "x" }, 503);
    const id = new URL(r.request().url()).searchParams.get("play");
    const p = id ? s.made.find((x) => x.play_id === Number(id)) : s.made.at(-1);
    return json(r, s.forgot ? null : (p ?? null));
  });
  const chosen = () => {
    for (const p of s.made) if (p.chests) Object.assign(p, { held: false, chests: undefined });
  };
  await page.route("**/api/play/chest", (r) => (chosen(), json(r, { outcome: "one", chest: 1, keys: 1, tries: s.tries, rest: null })));
  await page.route("**/api/play/sale", (r) => {
    const id = (r.request().postDataJSON() as { play_id: number }).play_id;
    const p = s.made.find((x) => x.play_id === id)!;
    p.sale = { ...SALE, state: "done" };
    return json(r, { ...p.sale, tries: s.tries });
  });
  return s;
}

type Probe = { __probe: { depth(): number; busy(): boolean; back(): void; hook(n: string): unknown; stage(): Node } };
interface Node { label?: string; visible: boolean; children: Node[] }
export interface Sapper { busy: boolean; win: boolean; quiet: boolean; hats: { x: number; y: number; state: string }[] }
const hook = <T>(page: Page, name: string) => page.evaluate((n) => (window as unknown as Partial<Probe>).__probe?.hook(n), name) as Promise<T | undefined>;
export const sapper = (page: Page) => hook<Sapper>(page, "sapper");
export const trio = (page: Page) => hook<{ chests: { x: number; y: number }[]; outcome: string | null }>(page, "trio");
export const sale = (page: Page) => hook<{ cross: { x: number; y: number }; tags: { shown: boolean }[]; asking: boolean }>(page, "sale");
export const depth = (page: Page) => page.evaluate(() => (window as unknown as Probe).__probe.depth());
export const back = (page: Page) => page.evaluate(() => (window as unknown as Probe).__probe.back());
export const sees = (page: Page, re: RegExp) => async () => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
export const idle = (page: Page) => expect.poll(() => page.evaluate(() => (window as unknown as Probe).__probe.busy()), LONG).toBe(false);
export const hats = async (page: Page) => (await sapper(page))!.hats.map((h) => h.state);
export const OPEN_CHESTS = /^Открыть( сундук[иа]?)?$/i;

/** which nests under the field hold a prize */
export const nests = (page: Page) => page.evaluate(() => {
  const find = (n: Node): Node | null => (n.label === "nests" ? n : n.children.map(find).find(Boolean) ?? null);
  return find((window as unknown as Probe).__probe.stage())!.children.map((n) => n.children.at(-1)!.visible);
});
/** the stars and the tries in the top line */
export const counters = async (page: Page) => (await texts(page)).filter((t) => !t.off && t.y < 70 && /^\d+$/.test(t.text)).sort((a, b) => a.x - b.x).map((t) => Number(t.text));

/** The home takes a tap: its parts have come in. Not `home()`: its wait for every text to hold still costs seconds a time,
 *  and a tap on a word waits for that word anyway. */
export const ready = (page: Page) => expect.poll(() => page.evaluate(() => {
  const p = (window as unknown as Partial<Probe> & { __probe?: { texts(): unknown[] } }).__probe;
  return document.documentElement.classList.contains("ready") && !document.getElementById("lb-boot") && !!p && !p.busy() && p.texts().length > 0 && ((p.hook("homeEntrance") as { aura: number } | undefined)?.aura ?? 1) === 1;
}), LONG).toBe(true);
export async function boot(page: Page): Promise<void> {
  await openGame(page);
  await ready(page);
}
/** The hats stand: they take a tap. */
async function hatsStill(page: Page): Promise<void> {
  await idle(page);
  const still = stillness(page, async () => JSON.stringify((await sapper(page))!.hats.map((h) => [Math.round(h.x), Math.round(h.y)])), (a, b) => a === b);
  await expect.poll(still, { ...LONG, intervals: [150], message: "the hats holding still" }).toBe(true);
}
/** From the home into «Сапёр». `rules`: nothing waits, so «КАК ИГРАТЬ» opens first. */
export async function into(page: Page, rules = false): Promise<void> {
  // tapped again while the home is still there, as a player does: its tile already stands in its place for half a second
  // before the game before it is gone, and takes no tap till then (CI 2026-12-24)
  await expect.poll(async () => {
    if (await sapper(page)) return true;
    if ((await depth(page)) === 1) await tapText(page, /^Сапёр$/);
    return false;
  }, { ...LONG, intervals: [1000] }).toBe(true);
  if (rules) {
    await tapText(page, /^Играть$/, 40_000);
    await expect.poll(sees(page, /^КАК ИГРАТЬ$/), LONG).toBe(false);
  }
  await hatsStill(page);
}
export async function tap(page: Page, i: number): Promise<void> {
  const h = (await sapper(page))!.hats[i];
  await page.mouse.click(h.x, h.y);
}
export async function open(page: Page, i: number): Promise<void> {
  await tap(page, i);
  await expect.poll(async () => ((s) => s.hats[i].state === "open" && (!s.busy || s.win))((await sapper(page))!), LONG).toBe(true);
}
export const winUp = (page: Page) => expect.poll(async () => (await sapper(page))?.win, LONG).toBe(true);
/** the field is new: every hat closed, and the game before is over */
export const fresh = (page: Page) => expect.poll(async () => ((s) => !s.busy && s.quiet && s.hats.every((h) => h.state === "closed"))((await sapper(page))!), LONG).toBe(true);
/** the chests stand: one is taken (their entrance takes no tap: tapped until one does) */
export async function chooseChest(page: Page): Promise<void> {
  await expect.poll(async () => {
    const t = await trio(page);
    if (t && !t.outcome) await page.mouse.click(t.chests[1].x, t.chests[1].y);
    return t?.outcome;
  }, { ...LONG, intervals: [400] }).toBe("one");
}
/** one chest is taken, and their way out leads back */
export async function takeChest(page: Page, out: RegExp = /^К сапёру$/): Promise<void> {
  await chooseChest(page);
  await tapText(page, out, 40_000);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(false);
}
/** a sale's chests stand with their prices; its cross, then «ЗАКРЫТЬ» */
export async function closeSale(page: Page): Promise<void> {
  await expect.poll(async () => (await sale(page))?.tags.every((t) => t.shown), LONG).toBe(true);
  const c = (await sale(page))!.cross;
  await page.mouse.click(c.x, c.y);
  await tapText(page, /^Закрыть$/i);
  await expect.poll(async () => !!(await sale(page)), LONG).toBe(false);
}
