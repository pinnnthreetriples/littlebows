// The mock server (?mock=1 or no Telegram initData): the same contract as the bot's /api, kept in
// memory, so the page runs from any static server. Prizes are numbers of videos, tries (the third
// number of a POOL row) or a discount (the fourth); every game shares the one pool, and the
// editor's endpoints work on it, so an edit changes every game at once.
import { ApiError } from './errors.js';
import { problem } from './scenarios.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = [[0, 28], [1, 5], [0, 50, 1], [0, 5, 3], [0, 8, 0, 25], [0, 3, 0, 50], [5, 1]];
const KINDS = [['wheel', 'Колесо фортуны'], ['dice', 'Кости'], ['mines', 'Сапёр']];
const SUM_RANGE = [[2, 6], [7, 8], [9, 10], [11, 12]];
const nameOf = (v, tries = 0, discount = 0) => (discount ? 'Скидка ' + discount + '%' : v ? v + ' видео' : tries > 1 ? '🎟 Попытки ×' + tries : tries ? '🎟 Попытка' : 'Пусто');
const bad = message => new ApiError(400, { error: 'notice', message });

let pid = 1;
const PRIZES = POOL.map(([videos, weight, tries = 0, discount = 0]) => ({ id: pid++, videos, tries, discount, weight, paid_weight: weight, title: null }));
const M = {
  // every game holds the same array: the pool
  games: KINDS.map(([kind, title], i) => ({ id: i + 1, kind, title, enabled: true, free: true, prizes: PRIZES })),
  pool: { prizes: PRIZES },
  seen: new Map(), tries: 2, reminder: true, hour: 11, streak: true, stars: 25, cents: 50,
  limits: { week_video_cap: 1, day_bonus_cap: 3, week_video_budget: 20 },
  scenarios: [
    { id: 1, title: 'Сценарий А', steps: ['try1', 'try3', 'empty', 'empty', 'video'], enabled: true, started: 120, finished: 52 },
    { id: 2, title: 'Сценарий Б', steps: ['try3', 'empty', 'empty', 'video'], enabled: true, started: 0, finished: 0 },
    { id: 3, title: 'Сценарий В', steps: ['try1', 'try1', 'video'], enabled: false, started: 0, finished: 0 },
  ],
};
let sid = 4;
const WHO = ['Аня', 'Макс', 'Ира', 'Дима', 'Лера', 'Олег', 'Катя', 'Саша'];
const WINS = [...Array(10)].map((_, i) => ({ who: WHO[i % WHO.length] + '***', product_name: nameOf([1, 2, 1, 3, 1, 5, 2, 1, 10, 1][i]) }));
let mockPlayId = 0;
// The newbie's offer (services/newbie_offer.py): made by the first win of videos; ?offer=1 starts
// with it running, for the lobby's badge.
const OFFER_S = 24 * 3600;
let offerAt = /[?&]offer=1/.test(location.search) ? Date.now() - 19 * 60 * 1000 : 0;
// A discount won in a game (services/game_discount_offer.py): the counts and their prices.
const VIDEO = 60, COUNTS = [5, 10, 15, 25], stars = v => Math.round(v) + '⭐';
let wonPct = 0, wonAt = 0;
const wonJson = () => ({
  percent: wonPct, left: Math.max(0, OFFER_S - Math.round((Date.now() - wonAt) / 1000)), won: true,
  options: COUNTS.map(n => ({ count: n, price: stars(n * VIDEO * (100 - wonPct) / 100), was: stars(n * VIDEO), hot: n === 5, url: '' })),
  tip: { one: stars(VIDEO * wonPct / 100), many: stars(5 * VIDEO * wonPct / 100), count: '5' }, videos_url: 'mock',
});
const offerJson = () => (wonPct ? wonJson() : offerAt ? {
  percent: 50, left: Math.max(0, OFFER_S - Math.round((Date.now() - offerAt) / 1000)),
  pack: { count: 5, stars: 5 * M.stars, cents: 5 * M.cents }, videos_url: '',
} : null);

const total = g => g.prizes.reduce((s, p) => s + p.weight, 0);
// rarity 0..3 by the place of the prize among the pool's by videos, as the server does it
// A discount is outside that order (the other prizes keep their rarity): under 50% rare, else epic.
function rarityOf(g, p) {
  if (p.discount) return p.discount >= 50 ? 2 : 1;
  const value = q => q.videos * 2 + (q.tries ? 1 : 0);
  const order = g.prizes.filter(q => !q.discount).sort((a, b) => value(a) - value(b) || a.id - b.id);
  const n = order.length, rank = order.indexOf(p);
  return Math.min(3, Math.floor((n > 1 ? rank / (n - 1) : .5) * 4));
}
const prizeJson = (g, p) => ({
  id: p.id, videos: p.videos, tries: p.tries, discount: p.discount || 0, weight: p.weight, title: p.title, name: p.title || nameOf(p.videos, p.tries, p.discount),
  price_cents: p.videos * 100, chance: p.weight / total(g), rarity: rarityOf(g, p),
});
const publicGame = g => ({
  id: g.id, kind: g.kind, title: g.title, free_available: g.free, free_resets_in: 3 * 3600 + 25 * 60,
  tiers: [{ id: g.id, level: 1, title: 'Призы', prizes: g.prizes.map(p => prizeJson(g, p)) }],
});

const mockState = () => ({
  games: M.games.filter(g => g.enabled).map(publicGame),
  tries: {
    balance: M.tries, price_cents: M.cents, price_stars: M.stars,
    packs: [1, 5, 10].map(n => ({ count: n, cents: n * M.cents, stars: n * M.stars })),
    methods: ['stars', 'cryptobot'],
  },
  recent_wins: WINS, admin: true, lang: 'ru', ui: null, offer: offerJson(),
});

function mockParams(kind, idx, rarity) {
  if (kind === 'wheel') return { segment: idx };
  if (kind === 'mines') return { gems: rarity };
  const [lo, hi] = SUM_RANGE[rarity], s = lo + Math.floor(Math.random() * (hi - lo + 1));
  const a = Math.max(1, s - 6) + Math.floor(Math.random() * (Math.min(6, s - 1) - Math.max(1, s - 6) + 1));
  return { dice: [a, s - a] };
}

function mockPlay(b) {
  if (M.seen.has(b.request_id)) return M.seen.get(b.request_id);
  const game = M.games.find(x => x.id === b.game_id);
  if (!game) throw bad('Игра не найдена');
  const free = game.free;
  if (!free && M.tries <= 0) throw new ApiError(400, { error: 'no_tries', message: 'Попытки закончились. Бесплатная обновится в 00:00 по Москве — или купите ещё.' });
  if (free) game.free = false; else M.tries--;
  let r = Math.random() * total(game), idx = game.prizes.findIndex(p => (r -= p.weight) < 0);
  if (idx < 0) idx = 0;
  // Preview: `window.lbMockPrize = i` makes the next play land on prize i.
  if (window.lbMockPrize != null) { idx = window.lbMockPrize; delete window.lbMockPrize; }
  const prize = prizeJson(game, game.prizes[idx]);
  M.tries += prize.tries;
  const res = {
    play_id: ++mockPlayId, game_id: game.id, tier_id: game.id, order_id: prize.videos ? 100 + mockPlayId : null,
    videos: prize.videos, won_tries: prize.tries, discount: prize.discount, product_name: prize.name, price_cents: prize.price_cents, free,
    tries: M.tries, rarity: prize.rarity, params: mockParams(game.kind, idx, prize.rarity),
    streak_bonus: 0, streak_days: 0, offer: null,
  };
  if (prize.videos && !offerAt) {
    offerAt = Date.now();
    res.offer = offerJson();
  }
  if (prize.discount) { // the bigger of the won ones stays in force
    if (prize.discount >= wonPct) { wonPct = prize.discount; wonAt = Date.now(); }
    res.offer = offerJson();
  }
  M.seen.set(b.request_id, res);
  return res;
}

// The editor below follows the rules of services/games/editor.py.
// The averages as services/games/economics.py counts them.
const averages = g => {
  const q = g.prizes.reduce((s, p) => s + p.weight * p.videos, 0) / total(g);
  const m = g.prizes.reduce((s, p) => s + p.weight * (p.tries || 0), 0) / total(g);
  const paid = g.prizes.reduce((s, p) => s + p.paid_weight, 0);
  const pq = paid ? g.prizes.reduce((s, p) => s + p.paid_weight * p.videos, 0) / paid : 0;
  return { average: q, tries_per_play: m, per_free_try: m < 1 ? q / (1 - m) : null, endless: m >= 1, paid_average: pq };
};
const gameJson = g => ({ id: g.id, kind: g.kind, title: g.title, enabled: g.enabled, week_plays: 0, week_videos: 0 });
const poolJson = () => ({
  min_sectors: 2, ...averages(M.pool), stock: 1000, playable: true,
  prizes: M.pool.prizes.map(p => { const j = prizeJson(M.pool, p); delete j.price_cents; j.active = true; j.paid_weight = p.paid_weight; return j; }),
});
const editorJson = () => ({
  games: M.games.map(gameJson), pool: poolJson(), tries: { price_stars: M.stars, price_cents: M.cents }, reminder_enabled: M.reminder, reminder_hour: M.hour, streak_enabled: M.streak,
  limits: { ...M.limits }, scenarios: scenariosJson(),
});
const playable = () => M.pool.prizes.some(p => p.videos > 0) && M.pool.prizes.some(p => !p.videos && !p.tries && !p.discount);
const anyOn = () => M.games.some(g => g.enabled);
const ONE_KIND = 'Приз даёт или видео, или попытку, или скидку — что-то одно.';
const range = (v, lo, hi, label) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw bad(`${label}: целое число от ${lo} до ${hi}.`);
  return v;
};
const findPrize = id => {
  const p = M.pool.prizes.find(x => x.id === id);
  if (!p) throw bad('Приз не найден.');
  return p;
};
const cleanTitle = t => {
  if (t == null) return null;
  if (typeof t !== 'string' || t.trim().length > 40) throw bad('Название — не длиннее 40 символов.');
  return t.trim() || null;
};

function editPrize(p, b) {
  const keep = { ...p };
  if ('videos' in b) p.videos = range(b.videos, 0, 100, 'Видео');
  if ('tries' in b) p.tries = range(b.tries, 0, 100, 'Попытка');
  if ('discount' in b) p.discount = range(b.discount, 0, 90, 'Скидка');
  if (!!p.videos + !!p.tries + !!p.discount > 1) {
    Object.assign(p, keep);
    throw bad(ONE_KIND);
  }
  if ('weight' in b) p.weight = range(b.weight, 1, 100, 'Вес');
  if ('paid_weight' in b) p.paid_weight = range(b.paid_weight, 0, 100, 'Вес для купленных попыток');
  if ('title' in b) p.title = cleanTitle(b.title);
  if (anyOn() && !playable()) { Object.assign(p, keep); throw bad('Нельзя: в включённой игре должен остаться приз с видео и пустой приз.'); }
}

// The newbies' scenarios as services/games/scenario_rules.py edits them.
const scenariosJson = () => M.scenarios.map(s => ({ ...s, steps: [...s.steps], locked: s.started > 0 }));
const checked = (title, steps) => {
  const found = Array.isArray(steps) && typeof title === 'string' ? problem(title, steps) : 'Некорректный запрос.';
  if (found) throw bad(found);
};
const missing = steps => (anyOn() ? [1, 3] : [])
  .filter(n => steps.includes(n === 1 ? 'try1' : 'try3') && !M.pool.prizes.some(p => p.tries === n && !p.videos && p.weight > 0))
  .map(n => `Нельзя включить: в призах игр нет приза «${nameOf(0, n)}».`)[0];
function scenarioCall(method, path, b) {
  if (path === '/api/admin/scenarios') {
    checked(b.title, b.steps);
    M.scenarios.push({ id: sid++, title: b.title.trim(), steps: [...b.steps], enabled: false, started: 0, finished: 0 });
    return { scenarios: scenariosJson() };
  }
  const m = path.match(/^\/api\/admin\/scenarios\/(\d+)(\/copy)?$/);
  const s = m && M.scenarios.find(x => x.id === +m[1]);
  if (!s) throw bad('Сценарий не найден.');
  if (m[2]) M.scenarios.push({ ...s, id: sid++, title: s.title.slice(0, 56) + ' (копия)', enabled: false, started: 0, finished: 0 });
  else if ('enabled' in b) {
    if (b.enabled && missing(s.steps)) throw bad(missing(s.steps));
    s.enabled = b.enabled;
  } else if (s.started) throw bad('У сценария есть статистика: его можно только копировать.');
  else if (method === 'DELETE') M.scenarios.splice(M.scenarios.indexOf(s), 1);
  else {
    checked(b.title ?? s.title, b.steps ?? s.steps);
    if (s.enabled && missing(b.steps ?? s.steps)) throw bad(missing(b.steps ?? s.steps));
    Object.assign(s, { title: (b.title ?? s.title).trim(), steps: [...(b.steps ?? s.steps)] });
  }
  return { scenarios: scenariosJson() };
}

// The secret room's star wheel (services/games/room_editor.py): 4 to 12 sectors, the spin price is the
// try's price in Stars, the packs of stars.
const ROOM = { sectors: [[100, 1], [0, 30], [5, 25], [20, 10], [2, 30], [30, 6], [10, 15], [50, 3]], packs: [50, 100, 250, 500] };
const LIMITS = { sectors_min: 4, sectors_max: 12, stars_max: 100000, weight_max: 100000, price_max: 100000, pack_max: 10000, packs_max: 8 };
const roomJson = () => {
  const total = ROOM.sectors.reduce((a, [, w]) => a + w, 0);
  const sectors = ROOM.sectors.map(([stars, weight], i) => ({ id: i + 1, stars, weight, chance: Math.round(weight * 10000 / total) / 100 }));
  return { sectors, spin_price: M.stars, packs: [...ROOM.packs], limits: { ...LIMITS } };
};
function roomCall(method, b) {
  if (method === 'GET') return roomJson();
  if (!Array.isArray(b.sectors) || b.sectors.length < LIMITS.sectors_min || b.sectors.length > LIMITS.sectors_max) throw bad('У колеса комнаты от 4 до 12 секторов.');
  const sectors = b.sectors.map(x => [range(x.stars, 0, LIMITS.stars_max, 'Звёзды сектора'), range(x.weight, 0, LIMITS.weight_max, 'Вес сектора')]);
  if (!sectors.some(([, w]) => w > 0)) throw bad('Сумма весов должна быть больше 0, иначе ничего не выпадет.');
  const price = b.spin_price === undefined ? M.stars : range(b.spin_price, 1, LIMITS.price_max, 'Цена прокрута');
  const packs = Array.isArray(b.packs) ? b.packs : [];
  if (!packs.length || packs.length > LIMITS.packs_max || packs.some((n, i) => !Number.isInteger(n) || n < 1 || n > LIMITS.pack_max || (i && n <= packs[i - 1]))) {
    throw bad(`Пакеты звёзд: от 1 до ${LIMITS.packs_max} целых чисел от 1 до ${LIMITS.pack_max}, по возрастанию.`);
  }
  Object.assign(ROOM, { sectors, packs: [...packs] });
  M.stars = price;
  return roomJson();
}

function editorCall(method, path, b) {
  if (path === '/api/admin/room') return roomCall(method, b);
  if (path.startsWith('/api/admin/scenarios')) return scenarioCall(method, path, b);
  let m;
  if (path === '/api/admin/prizes') {
    const prize = { id: pid++, videos: range(b.videos, 0, 100, 'Видео'), tries: range(b.tries || 0, 0, 100, 'Попытка'), discount: range(b.discount || 0, 0, 90, 'Скидка'), weight: range(b.weight, 1, 100, 'Вес'), title: cleanTitle(b.title) };
    prize.paid_weight = 'paid_weight' in b ? range(b.paid_weight, 0, 100, 'Вес для купленных попыток') : prize.weight;
    if (!!prize.videos + !!prize.tries + !!prize.discount > 1) throw bad(ONE_KIND);
    M.pool.prizes.push(prize);
    return { pool: poolJson() };
  }
  if ((m = path.match(/^\/api\/admin\/games\/(\d+)$/))) {
    const g = M.games.find(x => x.id === +m[1]);
    if (b.enabled && !playable()) throw bad('Нельзя включить: добавьте хотя бы один приз с видео.');
    g.enabled = b.enabled;
    return { game: gameJson(g) };
  }
  if ((m = path.match(/^\/api\/admin\/prizes\/(\d+)(\/move)?$/))) {
    const p = findPrize(+m[1]), L = M.pool.prizes;
    if (m[2]) {
      const i = L.indexOf(p), j = i + (b.direction === 'up' ? -1 : 1);
      if (L[j]) [L[i], L[j]] = [L[j], L[i]];
    } else if (method === 'DELETE') {
      if (L.length <= 2) throw bad('Нельзя: в играх должно остаться не меньше 2 призов.');
      L.splice(L.indexOf(p), 1);
      if (anyOn() && !playable()) { L.push(p); throw bad('Нельзя: в включённой игре должен остаться приз с видео и пустой приз.'); }
    } else editPrize(p, b);
    return { pool: poolJson() };
  }
  if (path === '/api/admin/settings') {
    if ('price_stars' in b) M.stars = range(b.price_stars, 1, 100000, 'Цена в Stars');
    if ('price_cents' in b) M.cents = range(b.price_cents, 1, 10000000, 'Цена в центах');
    if ('reminder_enabled' in b) M.reminder = b.reminder_enabled;
    if ('reminder_hour' in b) M.hour = b.reminder_hour;
    if ('streak_enabled' in b) M.streak = b.streak_enabled;
    for (const key of Object.keys(M.limits)) if (key in b) M.limits[key] = range(b[key], 0, 10000, key);
    return { tries: { price_stars: M.stars, price_cents: M.cents }, reminder_enabled: M.reminder, reminder_hour: M.hour, streak_enabled: M.streak, limits: { ...M.limits } };
  }
  return null;
}

export async function mockCall(method, path, body) {
  await sleep(250);
  if (path === '/api/state') return mockState();
  if (path === '/api/plays/last') return null;
  if (path === '/api/samples') return { samples: [], buy_url: '' };  // the preview's empty page
  if (path === '/api/play') return mockPlay(body);
  if (path === '/api/play/shown') return { ok: true };
  if (path === '/api/tries/buy') { M.tries += body.count; return { url: 'mock', method: body.method }; }  // paid at once
  if (path === '/api/admin/editor') return editorJson();
  const done = path.startsWith('/api/admin/') ? editorCall(method, path, body || {}) : null;
  if (done) return done;
  throw new ApiError(404, { error: 'notice', message: 'Не найдено' });
}
