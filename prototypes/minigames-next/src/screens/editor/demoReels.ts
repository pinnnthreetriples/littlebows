// The demo's «БАРАБАНЫ»: a table in memory with a rough count of what a ticket gives (the real one is the server's alone,
// services/games/reels/). It refuses the two mistakes the owner makes most: more than 100 % and a ticket that gives too much.
import { ApiError } from "../../services/api";
import { REELS_CHECK, REELS_REPORT, REELS_SPINS, type ReelRow, type ReelSpins, type ReelsReport, type ReelsState, type Side, type SideFigures, type Verdict } from "../../services/reelsTable";
import type { Method } from "../../services/admin";

// demo data: a string holds the numbers (they are a fixture, not a look)
const STATE = JSON.parse(
  '{"units":100000,"prizes":[{"id":1,"kind":"empty","amount":0,"symbol":null,"length":3,"rows":1,"free":53800,"bought":40900},{"id":2,"kind":"stars","amount":5,"symbol":"🐴 Лошадь","length":3,"rows":1,"free":13000,"bought":13000},{"id":3,"kind":"stars","amount":25,"symbol":"🐴 Лошадь","length":4,"rows":1,"free":4000,"bought":4000},{"id":4,"kind":"stars","amount":15,"symbol":"❤️ Сердце","length":3,"rows":1,"free":4000,"bought":8000},{"id":5,"kind":"stars","amount":100,"symbol":"🎩 Шляпа","length":4,"rows":1,"free":500,"bought":3200},{"id":6,"kind":"stars","amount":1000,"symbol":"7️⃣ Семёрка","length":4,"rows":1,"free":0,"bought":50},{"id":7,"kind":"tries","amount":1,"symbol":"⌚ Часы","length":3,"rows":1,"free":9000,"bought":11000},{"id":8,"kind":"discount","amount":25,"symbol":"♠️ Карты","length":3,"rows":1,"free":7000,"bought":11000},{"id":9,"kind":"coupon","amount":20,"symbol":"🃏 Джокер","length":3,"rows":1,"free":8499,"bought":8000},{"id":10,"kind":"videos","amount":1,"symbol":"🔮 Шар","length":3,"rows":1,"free":200,"bought":840},{"id":11,"kind":"videos","amount":10,"symbol":"🔮 Шар","length":4,"rows":2,"free":1,"bought":10}],"settings":{"reels_enabled":false,"reels_gears_enabled":true,"reels_week_stars_cap":100,"reels_week_video_cap":3,"reels_day_tries_cap":3,"reels_big_stars":500,"reels_fund_pct":50},"ranges":{"reels_week_stars_cap":[0,100000],"reels_week_video_cap":[0,10000],"reels_day_tries_cap":[0,10000],"reels_big_stars":[0,100000],"reels_fund_pct":[0,100]},"terms":{"price":25,"cents":50,"key_stars":120.9},"fund":740,"week":{"free":2210,"bought":1563,"income":39075,"given":23520},"main_admin":true}',
) as ReelsState;
/** the limits, about what the gears add, and what is invented of the spins: so many a day, so many in the list, a page of it, the
 *  gears in every fourth spin of a player */
const D = JSON.parse(
  '{"free":0.25,"bought":0.85,"geared":{"free":1.15,"bought":1.06},"aDay":540,"players":40,"paid":0.41,"list":45,"page":20,"apart":400,"every":4,"few":5,"many":1000,"back":{"fact":0.47,"plan":0.452,"stray":0.08},"hits":{"fact":0.531,"plan":0.519}}',
) as Record<Side | "aDay" | "players" | "paid" | "list" | "page" | "apart" | "every" | "few" | "many", number> & { geared: Record<Side, number>; back: { fact: number; plan: number; stray: number }; hits: { fact: number; plan: number } };
const NAMES = ["@anna_k", "Сергей Петров", "@lucky", "—"];

const refuse = (message: string): never => {
  throw new ApiError(message, "notice", 400); // not-look: HTTP status
};
interface Body { prizes: { id: number; free: number; bought: number }[]; settings: Partial<ReelsState["settings"]> }

function sides(prizes: ReelRow[], geared: boolean): Record<Side, SideFigures> {
  const one = (side: Side): SideFigures => {
    const mean = (kind: string): number => prizes.reduce((a, p) => a + (p.kind === kind ? (p.amount * p[side]) / STATE.units : 0), 0);
    const back = (mean("stars") + mean("videos") * STATE.terms.key_stars) / (1 - mean("tries")) / STATE.terms.price, most = geared ? back * D.geared[side] : back;
    return { hit: 1 - prizes[0][side] / STATE.units, back, most, limit: D[side], over: most > D[side] };
  };
  return { free: one("free"), bought: one("bought") };
}
/** the table of a draft and what is said of it */
function judged(b: Body): { prizes: ReelRow[]; verdict: Verdict } {
  const at = new Map(b.prizes.map((p) => [p.id, p])), settings = { ...STATE.settings, ...b.settings };
  const rest = (side: Side): number => STATE.units - b.prizes.reduce((a, p) => a + p[side], 0);
  const prizes = STATE.prizes.map((p) => (p.kind === "empty" ? { ...p, free: rest("free"), bought: rest("bought") } : { ...p, ...at.get(p.id) }));
  if (prizes[0].free < 0 || prizes[0].bought < 0) return { prizes, verdict: { sides: null, refusal: "Нельзя: шансы призов вместе больше 100%.", never: {}, dollars: null } };
  const found = sides(prizes, settings.reels_gears_enabled), over = found.free.over || found.bought.over;
  const cap = { stars: settings.reels_week_stars_cap, videos: settings.reels_week_video_cap, tries: settings.reels_day_tries_cap } as Record<string, number>;
  const never = Object.fromEntries(prizes.filter((p) => p.free && cap[p.kind] && p.amount > cap[p.kind]).map((p) => [p.id, "cap" as const]));
  return { prizes, verdict: { sides: found, refusal: over ? "Нельзя: попытка отдавала бы больше разрешённого." : null, never, dollars: null } };
}

function report(days: number): ReelsReport {
  const spins = days * D.aDay, bought = Math.round(spins * D.paid), by = (p: ReelRow): number => Math.round((p.free * (spins - bought) + p.bought * bought) / STATE.units);
  return {
    days, players: days * D.players, spins, bought, hits: { ...D.hits, early: spins < D.many }, back: { ...D.back, early: bought < D.many },
    prizes: STATE.prizes.map((p, i) => ({ kind: p.kind, amount: p.amount, came: Math.max(0, by(p) + (i % 3) - 1), plan: by(p), early: by(p) < D.few })),
  };
}
function spins(before: number): ReelSpins {
  const from = before ? before - 1 : D.list, ids = Array.from({ length: Math.min(D.page, from) }, (_, i) => from - i), last = ids[ids.length - 1];
  return {
    spins: ids.map((id) => {
      const p = STATE.prizes[id % 4 ? 0 : (id / 4) % STATE.prizes.length], ticket = (["free", "bought", "bonus"] as const)[id % 3];
      return { id, at: Date.now() / 1000 - (D.list - id) * D.apart, player: NAMES[id % NAMES.length], ticket, kind: p.kind, amount: p.amount, cost: ticket === "bought" ? STATE.terms.price : 0, gears: Math.floor(id / NAMES.length) % D.every === id % D.every ? D.every : null, added: false };
    }),
    next: last > 1 ? last : null,
  };
}

export function demoReels(method: Method, path: string, body: unknown): unknown {
  const query = Number(path.split("=")[1] ?? 0);
  if (path.startsWith(REELS_REPORT)) return report(query);
  if (path.startsWith(REELS_SPINS)) return spins(query);
  const b = (body ?? { prizes: STATE.prizes.filter((p) => p.kind !== "empty"), settings: {} }) as Body, { prizes, verdict } = judged(b);
  if (path === REELS_CHECK) return verdict;
  if (method === "PUT") {
    if (verdict.refusal) refuse(verdict.refusal);
    STATE.prizes = prizes;
    Object.assign(STATE.settings, b.settings);
  }
  return { ...STATE, verdict };
}
