// The server of the previews and of the owner's editor for tests/bot: the bodies copy what src/shop_bot/webapp/samples_api.py,
// admin_samples.py, admin_scenarios.py and services/games/admin_view.py answer.
import { expect, type Page } from "@playwright/test";
import { reelsServer, type ReelsMock } from "./reelsServer";
import { go, HASH, QUERY, installTelegram, isReady, json, mockServer, settle, stateBody, texts } from "./tg";

const file = (id: number, name: string) => `/media/samples/signed/${id}/${name}`;
export const SAMPLES = [
  { id: 1, title: "Первый", description: "Описание первого", video: file(1, "a.mp4"), cover: file(1, "a.jpg") },
  { id: 2, title: "Второй", description: "", video: file(2, "b.mp4"), cover: null },
];
export const samplesBody = (over: Record<string, unknown> = {}) => ({ samples: SAMPLES, buy_url: "https://t.me/bottest?start=videos", lang: "ru", admin: false, game: true, ...over });

/** Opens the previews the way the bot's button does. */
export async function openSamples(page: Page, query = ""): Promise<void> {
  // a cover the size of nothing and no video behind the address: what is asked for matters here, not what is in it
  await page.route("**/media/samples/**", (r) => (r.request().url().endsWith(".jpg")
    ? r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#e05a9c"/><stop offset="1" stop-color="#4a2a9c"/></linearGradient></defs><rect width="16" height="9" fill="url(#g)"/></svg>' })
    : r.fulfill({ status: 404, body: "" })));
  await page.goto(`next/${QUERY}&p=samples${query}${HASH}`);
  await expect.poll(() => isReady(page), { timeout: 60_000 }).toBe(true);
}

const prize = (id: number, videos: number, tries: number, discount: number, weight: number, active = true) =>
  ({ id, videos, tries, discount, weight, paid_weight: weight, title: id === 1 ? "Приз дня" : null, name: "", active, chance: active ? weight / 100 : 0, rarity: 1 });
const POOL = {
  min_sectors: 4, sectors_max: 8, sectors_over: 0, average: 0.4, tries_per_play: 0.25, per_free_try: 0.53, endless: false, paid_average: 0.89, stock: 37, payout: { rtp: 0.473, hit: 0.246, preset: null, presets: { hard: [40, 40], balance: [50, 45], generous: [60, 50] }, ranges: { rtp: [10, 85], hit: [5, 95] }, first: { plays: 0, boost: 180, plays_max: 10, boost_range: [100, 300] }, stoploss: { enabled: false, factor: 1, min_plays: 2500, days: 7, last: [] } }, playable: true,
  prizes: [prize(1, 1, 0, 0, 30), prize(2, 0, 1, 0, 25), prize(3, 0, 0, 10, 20), prize(4, 5, 0, 0, 5, false), prize(5, 0, 0, 0, 20)],
};
const SETTINGS = {
  tries: { price_stars: 25, price_cents: 50 }, reminder_enabled: true, reminder_hour: 18, streak_enabled: false, sapper_enabled: false,
  limits: { week_video_cap: 3, day_bonus_cap: 5, week_video_budget: 200 },
};
const SCENARIOS = [
  { id: 1, title: "Первый день", steps: ["try1", "try3", "empty", "video"], enabled: true, started: 184, finished: 121, locked: true },
  { id: 2, title: "Короткий", steps: ["try1", "video"], enabled: false, started: 0, finished: 0, locked: false },
];
const ROOM = {
  sectors: [0, 5, 10, 50].map((stars, i) => ({ stars, weight: 40 - i * 10 })), spin_price: 25, packs: [50, 100], withdraw_days: 21, withdraw_min: 100, top_deposit: 200, free_cap: 350,
  gift_super_stars: 1000, gift_super_videos: 50, gift_full_stars: 3000, gift_full_tariff: 0, gift_tariffs: [{ id: 1, name: "Архив" }],
  limits: { stars_max: 10000, weight_max: 1000, price_max: 1000, pack_max: 5000, packs_max: 6, sectors_min: 3, sectors_max: 8, withdraw_days_max: 365, withdraw_min_max: 100000 },
};

/** The editor is drawn on the canvas: its texts are read through the probe. */
export const shows = async (page: Page, re: RegExp): Promise<boolean> => (await texts(page)).some((t) => re.test(t.text));
/** from the home: the profile, its gear (it has no text: its place, 37 px from the screen's end), the editor with its tabs */
export async function openEditor(page: Page): Promise<void> {
  await go(page, "profile");
  await settle(page);
  await page.waitForTimeout(1000);
  await page.mouse.click(page.viewportSize()!.width - 37, 41);
  await expect.poll(() => shows(page, /^НАСТРОЙКИ$/), { timeout: 30_000, message: "the editor's tabs" }).toBe(true);
  await settle(page);
}

/** The server of the owner. `who`: whether this admin is the main one (`{}`: a server that does not say). `files`: the query of
 *  every request for the owner's file. `room`, `reels`: the room and «Барабаны» as the server has them now, `spins`: those made there. A whole set (admin_set.py)
 *  changes the wheel, the room and the limits the other answers tell of. */
export async function adminServer(page: Page, state = stateBody({ admin: true }), who: { main_admin?: boolean } = { main_admin: true }): Promise<{ files: string[]; room: typeof ROOM; reels: ReelsMock["state"]; spins: ReelsMock["spins"] }> {
  const files: string[] = [], reels = reelsServer();
  page.on("request", (r) => new URL(r.url()).pathname.includes("/owner/") && files.push(new URL(r.url()).search));
  await installTelegram(page);
  await mockServer(page, state);
  const samples = SAMPLES.map((s) => ({ ...s, visible: true }));
  const pool = structuredClone(POOL), room = structuredClone(ROOM), limits = { ...SETTINGS.limits };
  const setNow = () => ({
    sectors: room.sectors, top_deposit: room.top_deposit, free_cap: room.free_cap, week_video_cap: limits.week_video_cap, first_plays: pool.payout.first.plays, first_boost: pool.payout.first.boost,
    prizes: pool.prizes.map(({ videos, tries, discount, weight, paid_weight }) => ({ videos, tries, discount, weight, paid_weight })),
  });
  let before: ReturnType<typeof setNow> | null = null;
  await page.route("**/api/samples", (r) => json(r, samplesBody({ admin: true, samples })));
  await page.route("**/api/admin/**", (r) => {
    const path = new URL(r.request().url()).pathname.slice("/api/admin/".length);
    const body = (r.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (path.startsWith("reels")) return reels.answer(r, path, who.main_admin !== false);
    if (path === "module") return json(r, { key: "test-key" });
    if (path === "editor") return json(r, { games: [{ id: 1, kind: "wheel", title: "Колесо", enabled: true, week_plays: 412, week_videos: 96 }], sectors_over: 0, pool, scenarios: SCENARIOS, ...SETTINGS, limits, ...who });
    if (path === "set") {
      if (r.request().method() === "PUT") {
        const next = body as unknown as ReturnType<typeof setNow>;
        before = structuredClone(setNow());
        for (const p of next.prizes) Object.assign(pool.prizes.find((x) => x.videos === p.videos && x.tries === p.tries && x.discount === p.discount)!, p);
        Object.assign(room, { sectors: next.sectors, top_deposit: next.top_deposit, free_cap: next.free_cap });
        Object.assign(pool.payout.first, { plays: next.first_plays, boost: next.first_boost });
        limits.week_video_cap = next.week_video_cap;
      }
      return json(r, { set: setNow(), before });
    }
    if (/^prizes\/\d+$/.test(path)) {
      Object.assign(pool.prizes.find((p) => path === `prizes/${p.id}`) ?? {}, body);
      return json(r, { pool });
    }
    if (path === "room") return json(r, r.request().method() === "PUT" ? { ...room, ...body, ...who } : { ...room, ...who });
    if (path === "settings") return json(r, { ...SETTINGS, ...body });
    if (path.startsWith("scenarios/")) return json(r, { scenarios: SCENARIOS.map((s) => (path === `scenarios/${s.id}` ? { ...s, ...body } : s)) });
    if (path === "samples/wait") return json(r, { ok: true });
    if (path.startsWith("samples/")) return json(r, { samples: samples.map((s) => (path === `samples/${s.id}` ? Object.assign(s, body) : s)) });
    return json(r, { error: "notice", message: `not mocked: ${path}` }, 400);
  });
  return { files, room, reels: reels.state, spins: reels.spins };
}
