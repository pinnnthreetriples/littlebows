// «БАРАБАНЫ» of the owner's editor as the server answers them (src/shop_bot/webapp/admin_reels.py, services/games/reels/page.py): a small
// table that refuses what adds up to more than 100 % and a bought ticket that gives too much. The numbers are invented.
import { json } from "./tg";
import type { Route } from "@playwright/test";
import type { ReelRow, ReelSpinRow, ReelSpins, ReelsReport, ReelsState, Side, Verdict } from "../../src/services/reelsTable";

const row = (id: number, kind: ReelRow["kind"], amount: number, symbol: string | null, free: number, bought: number, length = 3, rows = 1): ReelRow => ({ id, kind, amount, symbol, length, rows, free, bought });
export const REELS: Omit<ReelsState, "verdict" | "main_admin"> = {
  units: 100_000,
  prizes: [row(1, "empty", 0, null, 60_000, 50_000), row(2, "stars", 5, "🐴 Лошадь", 20_000, 15_000), row(3, "stars", 100, "🎩 Шляпа", 0, 5_000, 4), row(4, "coupon", 20, "🃏 Джокер", 19_500, 29_000), row(5, "videos", 5, "🔮 Шар", 500, 1_000, 4, 2)],
  settings: { reels_enabled: false, reels_gears_enabled: true, reels_week_stars_cap: 100, reels_week_video_cap: 3, reels_day_tries_cap: 0, reels_big_stars: 500, reels_fund_pct: 50 },
  ranges: { reels_week_stars_cap: [0, 100_000], reels_week_video_cap: [0, 10_000], reels_day_tries_cap: [0, 10_000], reels_big_stars: [0, 100_000], reels_fund_pct: [0, 100] },
  terms: { price: 25, cents: 50, key_stars: 120.9 },
  fund: -340,
  week: { free: 300, bought: 200, income: 5_000, given: 3_250 },
};
export const REFUSAL = "Нельзя: купленная попытка вернула бы больше 85% своей цены.";
/** what a bought ticket gives here: a percent of its price for each percent of «100 звёзд», and forty more */
const back = (p: ReelRow[]): number => 0.4 + p.find((x) => x.id === 3)!.bought / 100_000;

export const MOVED = "Шансы тем временем изменили в другом месте, ничего не записано. Проверьте, что получится, и сохраните ещё раз.";
export const GONE = "Призы тем временем изменили в боте, ничего не записано.";
export const LIMITED = "Лимиты тем временем изменили в другом месте, ничего не записано. Проверьте, что получится, и сохраните ещё раз.";
interface Chance { id: number; free: number; bought: number }
type Settings = Partial<ReelsState["settings"]>;
interface Body { prizes: Chance[]; settings: Settings; was?: { prizes: (Chance & Pick<ReelRow, "kind" | "amount">)[]; settings: Settings } }
/** `spins`: how many were made so far */
export interface ReelsMock { state: typeof REELS; spins: { made: number }; answer(r: Route, path: string, main: boolean): Promise<void> }
export function reelsServer(): ReelsMock {
  const state = structuredClone(REELS), log = { made: 23 };
  /** what of the prizes is others than it is here */
  const others = (given: object[] | undefined, ...keys: (keyof ReelRow)[]): boolean => {
    const of = (rows: object[]): string => JSON.stringify(rows.map((r) => keys.map((key) => (r as ReelRow)[key])));
    return !given || of(given) !== of(state.prizes.filter((p) => p.kind !== "empty"));
  };
  const apply = (b: Body): ReelRow[] => state.prizes.map((p) => {
    const rest = (side: Side): number => state.units - b.prizes.reduce((a, x) => a + x[side], 0);
    return p.kind === "empty" ? { ...p, free: rest("free"), bought: rest("bought") } : { ...p, ...b.prizes.find((x) => x.id === p.id) };
  });
  const verdict = (prizes: ReelRow[], settings: ReelsState["settings"]): Verdict => {
    if (prizes[0].free < 0 || prizes[0].bought < 0) return { sides: null, refusal: "Нельзя: шансы призов вместе больше 100%.", never: {}, dollars: null };
    const b = back(prizes), over = b + 0.01 > 0.85, cap = settings.reels_week_video_cap;
    const side = (hit: number, plain: number, limit: number, past: boolean) => ({ hit, back: plain, most: settings.reels_gears_enabled ? plain + 0.01 : plain, limit, over: past });
    return { sides: { free: side(1 - prizes[0].free / state.units, 0.12, 0.25, false), bought: side(1 - prizes[0].bought / state.units, b, 0.85, over) }, refusal: over ? REFUSAL : null, never: cap && cap < 5 && prizes.some((p) => p.id === 5 && p.free) ? { 5: "cap" } : {}, dollars: null };
  };
  const now = (main: boolean): ReelsState => ({ ...state, verdict: verdict(state.prizes, state.settings), main_admin: main });
  const spin = (id: number): ReelSpinRow => ({ id, at: 1_790_000_000 + id * 60, player: id % 2 ? "@lucky" : "Анна", ticket: id % 2 ? "bought" : "bonus", kind: id === 23 ? "stars" : "empty", amount: id === 23 ? 100 : 0, cost: id % 2 ? 25 : 0, gears: id === 23 ? 8 : null, added: id === 23 });
  const spins = (before: number): ReelSpins => {
    const from = before ? before - 1 : log.made, ids = Array.from({ length: Math.min(20, from) }, (_, i) => from - i);
    return { spins: ids.map(spin), next: from > 20 ? ids[19] : null };
  };
  const report = (days: number): ReelsReport => ({
    days, players: 12, spins: 500, bought: 200, hits: { fact: 0.48, plan: 0.44, early: true }, back: { fact: 0.61, plan: 0.45, stray: 0.23, early: true },
    prizes: [{ kind: "stars", amount: 5, came: 88, plan: 90, early: false }, { kind: "stars", amount: 100, came: 12, plan: 10, early: false }, { kind: "videos", amount: 5, came: 1, plan: 3.5, early: true }, { kind: "videos", amount: 10, came: 0, plan: 0.02, early: true }],
  });
  return {
    state,
    spins: log,
    async answer(r, path, main) {
      const url = new URL(r.request().url()), body = r.request().postDataJSON() as Body | null;
      if (path === "reels/spins") return json(r, spins(Number(url.searchParams.get("before") ?? 0)));
      if (path === "reels/report") return json(r, report(Number(url.searchParams.get("days"))));
      if (!body) return json(r, now(main));
      const other = (message: string) => json(r, { error: "reels_changed", message }, 409);
      if (others(body.prizes, "id")) return other(GONE);
      if (path === "reels") {
        const old = body.was?.settings, limits = Object.keys(body.settings) as (keyof Settings)[];
        if (others(body.was?.prizes, "id", "kind", "amount")) return other(GONE);
        if (others(body.was?.prizes, "id", "free", "bought")) return other(MOVED);
        if (limits.some((key) => ![old?.[key], body.settings[key]].includes(state.settings[key]))) return other(LIMITED);
      }
      const prizes = apply(body), settings = { ...state.settings, ...body.settings }, said = verdict(prizes, settings);
      if (path === "reels/check") return json(r, said);
      if (said.refusal) return json(r, { error: "notice", message: said.refusal }, 400);
      Object.assign(state, { prizes, settings });
      return json(r, now(main));
    },
  };
}
