// The demo's server for the editor: the owner's answers from memory, with the same refusals as the real one (in Russian, as it speaks).
// ?lock in the address makes it answer 403 (the «Только для владельца» plate); ?down makes the first answers fail (the retry screen).
import { ApiError, dev } from "../../services/api";
import { editorLook } from "../../design/parts/editor";
import type { DeleterState, EconomyReport, EditorState, Limit, Method, PeekItem, Pool, Prize, RoomState } from "../../services/admin";
import { DEFAULT_LIMITS } from "../../services/peekClips";
import type { EconomySet, SetAnswer } from "../../services/economySet";
import { demoReels } from "./demoReels";
import { REELS_PATH } from "../../services/reelsTable";
import { noTriesAt, type Scenario } from "../../services/scenarios";

// demo data: a string holds the numbers (they are a fixture, not a look)
const POOL = JSON.parse(
  '{"sectors_max":12,"min_sectors":2,"average":0.4,"paid_average":0.89,"per_free_try":0.53,"tries_per_play":0.25,"endless":false,"stock":37,"playable":true,"payout":{"rtp":0.473,"hit":0.246,"preset":null,"presets":{"hard":[40,40],"balance":[50,45],"generous":[60,50]},"ranges":{"rtp":[10,85],"hit":[5,95]},"first":{"plays":0,"boost":180,"plays_max":10,"boost_range":[100,300]},"stoploss":{"enabled":false,"factor":0.86,"min_plays":2500,"days":7,"last":[{"at":"2026-12-20T09:00:00Z","plays":3120,"spent":62400,"paid_out":36200,"fact":0.58,"target":0.5,"factor":0.86}]}},"prizes":[{"id":1,"videos":1,"tries":0,"discount":0,"weight":30,"paid_weight":20,"active":true,"title":"Приз дня"},{"id":2,"videos":0,"tries":1,"discount":0,"weight":25,"paid_weight":0,"active":true},{"id":3,"videos":0,"tries":0,"discount":10,"coupon":false,"weight":20,"paid_weight":15,"active":true},{"id":4,"videos":2,"tries":0,"discount":0,"weight":5,"paid_weight":10,"active":false},{"id":5,"videos":0,"tries":0,"discount":0,"weight":20,"paid_weight":0,"active":true},{"id":6,"videos":0,"tries":0,"discount":25,"coupon":true,"weight":4,"paid_weight":2,"active":true}]}',
) as Pool;
const ROOM = JSON.parse(
  '{"sectors":[{"stars":0,"weight":40},{"stars":5,"weight":30},{"stars":10,"weight":20},{"stars":50,"weight":8},{"stars":200,"weight":2}],"spin_price":25,"packs":[50,100,250,500],"top_deposit":200,"free_cap":350,"withdraw_days":21,"withdraw_min":100,"gift_super_stars":1000,"gift_super_videos":50,"gift_full_stars":3000,"gift_full_tariff":0,"gift_tariffs":[{"id":1,"name":"Архив 100 ГБ"},{"id":2,"name":"Архив 30 ГБ"}],"limits":{"stars_max":10000,"weight_max":1000,"price_max":1000,"pack_max":5000,"packs_max":6,"sectors_min":3,"sectors_max":8,"withdraw_days_max":365,"withdraw_min_max":100000}}',
) as RoomState;

const REST = JSON.parse(
  '{"games":[{"id":1,"kind":"wheel","enabled":true,"week_plays":412,"week_videos":96}],"tries":{"price_stars":25,"price_cents":50},"reminder_enabled":true,"reminder_hour":18,"streak_enabled":false,"sapper_enabled":false,"limits":{"week_video_cap":3,"day_bonus_cap":5,"week_video_budget":200},"scenarios":[{"id":1,"title":"Первый день","enabled":true,"locked":true,"steps":["try1","try3","empty","video"],"started":184,"finished":121},{"id":2,"title":"Короткий","enabled":false,"locked":false,"steps":["try1","video"],"started":0,"finished":0}]}',
) as Omit<EditorState, "pool">;

const MONEY = JSON.parse(
  '{"days":7,"money":{"bought":18400,"payers":61,"new_payers":22,"repeat_payers":34,"account_tries":145,"account_stars":3180,"spent":31260,"chest_tries":184,"won":14980,"return":0.479,"taken":2600,"cash_out":0.141,"waiting":700,"held":9120,"held_out":4310},"paid":{"plays":1563,"players":88,"hit":0.452,"video":47,"tries":412,"discount":248,"empty":856},"free":{"plays":2210,"players":640,"hit":0.71,"video":20,"tries":1180,"discount":370,"empty":640},"room":{"spins":118,"stars":14980,"average":126.9},"discounts":{"won":618,"used":41},"gifts":{"stars":5200,"tries":240,"keys":38,"coupons":96,"used":11},"sale":{"given":402,"sold":57,"videos":118,"tries":236}}',
) as EconomyReport;

const refuse = (message: string): never => {
  throw new ApiError(message, "notice", 400); // not-look: HTTP status
};
const sectors = (p: Pool): number => new Set(p.prizes.map((x) => `${x.videos}/${x.tries}/${x.discount}/${x.discount > 0 && x.coupon}`)).size;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let failures = dev("down") ? 2 : 0;

/** Checks a pool the way the server does and keeps it. */
function keep(next: Pool): { pool: Pool } {
  if (sectors(next) > POOL.sectors_max) refuse(`Секторов не больше ${POOL.sectors_max}`);
  POOL.prizes = next.prizes;
  return { pool: copy(POOL) };
}

function scenarios(method: Method, path: string, b: Partial<Scenario>): { scenarios: Scenario[] } {
  const all = REST.scenarios;
  const id = Number(path.split("/")[4]);
  const at = all.findIndex((s) => s.id === id);
  const fresh = (title: string, steps: Scenario["steps"]): Scenario => ({ id: Math.max(0, ...all.map((s) => s.id)) + 1, title, enabled: false, locked: false, steps: [...steps], started: 0, finished: 0 });
  if (method === "PATCH" && b.steps && noTriesAt(b.steps)) refuse("Не останется попыток");
  if (method === "PATCH") Object.assign(all[at], b);
  else if (method === "DELETE") all.splice(at, 1);
  else if (path.endsWith("/copy")) all.push(fresh(`${all[at].title} (копия)`, all[at].steps));
  else all.push(fresh(b.title ?? "", b.steps ?? []));
  return { scenarios: copy(all) };
}
function settings(b: Record<string, number | boolean>): unknown {
  for (const [k, v] of Object.entries(b)) {
    if (k in REST.limits) REST.limits[k as Limit] = v as number;
    else if (k === "price_cents") REST.tries.price_cents = v as number;
    else Object.assign(REST, { [k]: v });
  }
  return copy(REST);
}

/** «НАБОР ЦЕЛИКОМ»: the numbers that were there before the last one */
let before: EconomySet | null = null;
const economySet = (): EconomySet => ({
  sectors: ROOM.sectors, top_deposit: ROOM.top_deposit, free_cap: ROOM.free_cap,
  prizes: POOL.prizes.map(({ videos, tries, discount, weight, paid_weight }) => ({ videos, tries, discount, weight, paid_weight })),
  week_video_cap: REST.limits.week_video_cap, first_plays: POOL.payout.first.plays, first_boost: POOL.payout.first.boost,
});
function wholeSet(method: Method, next: EconomySet): SetAnswer {
  if (method === "PUT") {
    const was = copy(economySet()), gives = (p: EconomySet["prizes"][number]): string => `${p.videos}/${p.tries}/${p.discount}`;
    const at = new Map(next.prizes.map((p) => [gives(p), p]));
    if (at.size !== POOL.prizes.length || !POOL.prizes.every((p) => at.has(gives(p)))) refuse("Призы в наборе и на колесе разные.");
    for (const p of POOL.prizes) Object.assign(p, at.get(gives(p)));
    Object.assign(ROOM, { sectors: next.sectors, top_deposit: next.top_deposit, free_cap: next.free_cap });
    REST.limits.week_video_cap = next.week_video_cap;
    POOL.payout.first = { ...POOL.payout.first, plays: next.first_plays, boost: next.first_boost };
    before = was;
  }
  return copy({ set: economySet(), before });
}

const DEMO_PEEKS: PeekItem[] = JSON.parse(
  '[{"id":101,"role":"regular","state":"ready","manual":false,"duration":30,"size":4200000,"video_url":null,"strip_url":null,"peek_url":null,"clips":[],"blur":3,"frames":24,"can_delete":true,"error":"В демо-режиме видео с сервера недоступно."},{"id":102,"role":"regular","state":"ready","manual":true,"duration":25,"size":3100000,"video_url":null,"strip_url":null,"peek_url":null,"clips":[{"start":2,"end":5,"frames":30}],"blur":4,"frames":30,"can_delete":true,"error":"В демо-режиме видео с сервера недоступно."}]',
) as PeekItem[];

function demoPeeks(method: Method, path: string, b: Record<string, unknown>): unknown {
  const counts = () => ({
    total: DEMO_PEEKS.length,
    manual: DEMO_PEEKS.filter((x) => x.state === "ready" && x.manual).length,
    auto: DEMO_PEEKS.filter((x) => x.state === "ready" && !x.manual).length,
    missing: DEMO_PEEKS.filter((x) => x.state !== "ready" && x.state !== "off").length,
    off: DEMO_PEEKS.filter((x) => x.state === "off").length,
  });
  if (method === "GET" && (path.endsWith("/peeks") || path.includes("/peeks?"))) {
    return { filter: "all", ids: DEMO_PEEKS.map((x) => x.id), counts: counts(), limits: DEFAULT_LIMITS };
  }
  const id = Number(path.split("/")[4]);
  const at = DEMO_PEEKS.findIndex((x) => x.id === id);
  if (method === "DELETE") {
    if (at >= 0) DEMO_PEEKS.splice(at, 1);
    return { deleted: true, counts: counts() };
  }
  const found = DEMO_PEEKS[at >= 0 ? at : 0];
  if (!found) throw new Error("Видео не найдено в архиве.");
  if (method === "POST") {
    const cut = path.endsWith("/cut");
    found.manual = cut;
    found.state = b.action === "off" ? "off" : "ready";
    found.blur = Number(b.blur ?? DEFAULT_LIMITS.blur_default);
    found.clips = (b.clips as PeekItem["clips"]) ?? [];
    return { cutting: false };
  }
  return { ...copy(found), preparing: false, cutting: false, cut_error: "", counts: counts() };
}

const DEMO_DELETER = JSON.parse(
  '{"main_admin":true,"api_ready":true,"source":"none","account":null,"pending":null,"channel_status":null,"expires":300,"uid":900123456}',
) as DeleterState & { expires: number; uid: number };
const demoAccount = () => ({
  tg_user_id: DEMO_DELETER.uid,
  username: "tech_deleter",
  name: "Tech Account",
  phone_mask: DEMO_DELETER.pending?.phone_mask || "+7 •••• 1234",
  connected_at: "2026-12-28T01:00:00Z",
  last_error: "",
});
const demoChannelOk = () => ({ ok: true, code: "ok" as const, message: "" });
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `+${digits.slice(0, 1) || "7"} •••• ${digits.slice(-4) || "0000"}`; // not-look: phone mask format
}
function demoDeleter(method: Method, path: string, b: Record<string, unknown>): unknown {
  if (method === "GET" && path.endsWith("/deleter")) {
    const { main_admin, api_ready, source, account, pending, channel_status } = DEMO_DELETER;
    return copy({ main_admin, api_ready, source, account, pending, channel_status });
  }
  if (method === "POST" && path.endsWith("/deleter/start")) {
    const phone = String(b.phone ?? "").trim();
    if (!phone) refuse("Введи номер телефона.");
    DEMO_DELETER.pending = { step: "code", phone_mask: maskPhone(phone), expires_in: DEMO_DELETER.expires };
    return copy(DEMO_DELETER.pending);
  }
  if (method === "POST" && path.endsWith("/deleter/verify")) {
    const pending = DEMO_DELETER.pending;
    if (!pending) return refuse("Нет активного входа.");
    if (!String(b.code ?? "").trim()) refuse("Неверный код.");
    const next = { ...pending, step: "password" as const };
    DEMO_DELETER.pending = next;
    return { connected: false, step: "password", phone_mask: next.phone_mask, expires_in: next.expires_in };
  }
  if (method === "POST" && path.endsWith("/deleter/password")) {
    if (!DEMO_DELETER.pending) refuse("Нет активного входа.");
    if (!String(b.password ?? "")) refuse("Неверный пароль.");
    DEMO_DELETER.account = demoAccount();
    DEMO_DELETER.source = "db";
    DEMO_DELETER.pending = null;
    DEMO_DELETER.channel_status = demoChannelOk();
    return copy({ connected: true, account: DEMO_DELETER.account, channel_status: DEMO_DELETER.channel_status });
  }
  if (method === "POST" && path.endsWith("/deleter/cancel")) {
    DEMO_DELETER.pending = null;
    return { ok: true };
  }
  if (method === "POST" && path.endsWith("/deleter/check")) {
    if (DEMO_DELETER.source === "none") {
      return { channel_status: { ok: false, code: "bad_session", message: "Аккаунт для удаления из канала не настроен." }, account: null, source: "none" };
    }
    DEMO_DELETER.channel_status = demoChannelOk();
    return copy({ channel_status: DEMO_DELETER.channel_status, account: DEMO_DELETER.account, source: DEMO_DELETER.source });
  }
  if (method === "DELETE" && path.endsWith("/deleter")) {
    DEMO_DELETER.account = null;
    DEMO_DELETER.source = "none";
    DEMO_DELETER.channel_status = null;
    return { ok: true, source: "none" };
  }
  return refuse("Неизвестный вызов");
}

export async function demoCall<T>(method: Method, path: string, body?: unknown): Promise<T> {
  await new Promise((go) => setTimeout(go, editorLook.demoMs));
  if (failures > 0 && method === "GET") {
    failures -= 1;
    throw new ApiError("network", "network");
  }
  if (dev("lock") !== null) throw new ApiError("forbidden", "forbidden", 403); // not-look: HTTP status
  const b = (body ?? {}) as Record<string, number>;
  if (method === "GET" && path.endsWith("/room")) return copy(ROOM) as T;
  if (method === "GET" && path.includes("/economy")) return { ...copy(MONEY), days: Number(path.split("days=")[1]) } as T;
  if (method === "GET" && path.endsWith("/editor")) return { pool: copy(POOL), ...copy(REST) } as T;
  if (path.startsWith(REELS_PATH)) return copy(demoReels(method, path, body)) as T;
  if (path.endsWith("/set")) return wholeSet(method, body as EconomySet) as T;
  if (path.includes("/scenarios")) return scenarios(method, path, body as Partial<Scenario>) as T;
  if (path.includes("/peeks")) return demoPeeks(method, path, (body ?? {}) as Record<string, unknown>) as T;
  if (path.includes("/deleter")) return demoDeleter(method, path, (body ?? {}) as Record<string, unknown>) as T;
  if (path.endsWith("/settings")) return settings(b) as T;
  if (path.includes("/games/")) return { game: copy(Object.assign(REST.games[0], b)) } as T;
  if (method === "PUT" && path.endsWith("/room")) {
    if (new Set(ROOM.packs).size !== ROOM.packs.length) refuse("Пакеты повторяются");
    const next = body as RoomState;
    if (next.sectors.reduce((a, s) => a + s.weight, 0) === 0) refuse("Сумма весов должна быть больше нуля");
    Object.assign(ROOM, { sectors: next.sectors, spin_price: next.spin_price, packs: next.packs, withdraw_days: next.withdraw_days, withdraw_min: next.withdraw_min, top_deposit: next.top_deposit, free_cap: next.free_cap, gift_super_stars: next.gift_super_stars, gift_super_videos: next.gift_super_videos, gift_full_stars: next.gift_full_stars, gift_full_tariff: next.gift_full_tariff });
    return copy(ROOM) as T;
  }
  if (method === "PUT" && path.endsWith("/payout") && "first_plays" in b) {
    POOL.payout.first = { ...POOL.payout.first, plays: b.first_plays, boost: b.first_boost };
    return { pool: copy(POOL) } as T;
  }
  if (method === "PUT" && path.endsWith("/payout") && "stoploss" in b) {
    POOL.payout.stoploss = { ...POOL.payout.stoploss, enabled: !!b.stoploss };
    return { pool: copy(POOL) } as T;
  }
  if (method === "PUT" && path.endsWith("/payout")) {
    // the demo counts no weights: it shows the numbers asked for
    const preset = (Object.entries(POOL.payout.presets).find(([, v]) => v[0] === b.rtp && v[1] === b.hit)?.[0] ?? null) as Pool["payout"]["preset"];
    POOL.payout = { ...POOL.payout, rtp: b.rtp / 100, hit: b.hit / 100, preset };
    return { pool: copy(POOL) } as T;
  }
  const id = Number(path.split("/")[4]);
  const prizes = copy(POOL.prizes);
  const at = prizes.findIndex((x) => x.id === id);
  if (method === "POST" && path.endsWith("/prizes")) {
    const fresh: Prize = { id: Math.max(0, ...prizes.map((x) => x.id)) + 1, videos: b.videos ?? 0, tries: 0, discount: 0, coupon: false, weight: b.weight ?? 1, paid_weight: b.weight ?? 1, active: true }; // as the server: a bought try draws it with its weight
    return keep({ ...POOL, prizes: [...prizes, fresh] }) as T;
  }
  if (at < 0) refuse("Такого приза нет");
  if (method === "DELETE") {
    if (prizes.length <= POOL.min_sectors) refuse(`Призов не меньше ${POOL.min_sectors}`);
    prizes.splice(at, 1);
    return keep({ ...POOL, prizes }) as T;
  }
  if (method === "POST" && path.endsWith("/move")) {
    // as the server: every prize keeps its place (its id), two neighbours swap what they hold; at an end nothing moves
    const to = (body as { direction: string }).direction === "up" ? at - 1 : at + 1;
    if (prizes[to]) {
      const { id: mine, ...held } = prizes[at];
      const { id: theirs, ...other } = prizes[to];
      prizes[at] = { ...other, id: mine };
      prizes[to] = { ...held, id: theirs };
    }
    return keep({ ...POOL, prizes }) as T;
  }
  if (method === "PATCH") {
    Object.assign(prizes[at], b);
    return keep({ ...POOL, prizes }) as T;
  }
  return refuse("Неизвестный вызов");
}
