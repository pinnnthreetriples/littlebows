// The server of the owner's editor for tests/bot, and the old address of «🎞 Пробники»: the bodies copy what
// src/shop_bot/webapp/admin_scenarios.py and services/games/admin_view.py answer.
import { expect, type Page } from "@playwright/test";
import { HASH, QUERY, installTelegram, isReady, json, mockServer, stateBody } from "./tg";

/** Opens the game at the address of the old «🎞 Пробники» buttons in the chats (`?p=samples`). */
export async function openSamples(page: Page): Promise<void> {
  await page.goto(`next/${QUERY}&p=samples${HASH}`);
  await expect.poll(() => isReady(page), { timeout: 60_000 }).toBe(true);
}

const prize = (id: number, videos: number, tries: number, discount: number, weight: number, active = true) =>
  ({ id, videos, tries, discount, weight, paid_weight: weight, title: id === 1 ? "Приз дня" : null, name: "", active, chance: active ? weight / 100 : 0, rarity: 1 });
const POOL = {
  min_sectors: 4, sectors_max: 8, sectors_over: 0, average: 0.4, tries_per_play: 0.25, per_free_try: 0.53, endless: false, paid_average: 0.89, stock: 37, playable: true,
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
  sectors: [0, 5, 10, 50].map((stars, i) => ({ stars, weight: 40 - i * 10 })), spin_price: 25, packs: [50, 100], withdraw_days: 21, withdraw_min: 100,
  limits: { stars_max: 10000, weight_max: 1000, price_max: 1000, pack_max: 5000, packs_max: 6, sectors_min: 3, sectors_max: 8, withdraw_days_max: 365, withdraw_min_max: 100000 },
};

/** The server of the owner. `files`: the query of every request for the owner's file. */
export async function adminServer(page: Page, state = stateBody({ admin: true })): Promise<{ files: string[] }> {
  const files: string[] = [];
  page.on("request", (r) => new URL(r.url()).pathname.includes("/owner/") && files.push(new URL(r.url()).search));
  await installTelegram(page);
  await mockServer(page, state);
  const pool = structuredClone(POOL);
  await page.route("**/api/admin/**", (r) => {
    const path = new URL(r.request().url()).pathname.slice("/api/admin/".length);
    const body = (r.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (path === "module") return json(r, { key: "test-key" });
    if (path === "editor") return json(r, { games: [{ id: 1, kind: "wheel", title: "Колесо", enabled: true, week_plays: 412, week_videos: 96 }], sectors_over: 0, pool, scenarios: SCENARIOS, ...SETTINGS });
    if (/^prizes\/\d+$/.test(path)) {
      Object.assign(pool.prizes.find((p) => path === `prizes/${p.id}`) ?? {}, body);
      return json(r, { pool });
    }
    if (path === "room") return json(r, r.request().method() === "PUT" ? { ...ROOM, ...body } : ROOM);
    if (path === "settings") return json(r, { ...SETTINGS, ...body });
    if (path.startsWith("scenarios/")) return json(r, { scenarios: SCENARIOS.map((s) => (path === `scenarios/${s.id}` ? { ...s, ...body } : s)) });
    return json(r, { error: "notice", message: `not mocked: ${path}` }, 400);
  });
  return { files };
}
