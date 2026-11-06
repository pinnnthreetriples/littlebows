// Server client. Mock mode (?mock=1 or no Telegram initData) runs an in-memory fake server
// that implements the same contract, so the page works from a static server.
const tg = window.Telegram && window.Telegram.WebApp;
export const isMock = /[?&]mock=1/.test(location.search) || !(tg && tg.initData);

export class NetError extends Error {}
export class ApiError extends Error {
  constructor(status, data) {
    super(data.message || data.error || 'error');
    this.status = status;
    this.error = data.error;
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(method, path, body) {
  if (isMock) return mockCall(method, path, body);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    let r;
    try {
      r = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'tma ' + tg.initData },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
    } catch (e) { throw new NetError('network'); }
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (!r.ok) throw new ApiError(r.status, data || {});
    return data;
  } finally { clearTimeout(timer); }
}

export const getState = () => call('GET', '/api/state');
export const lastPlay = () => call('GET', '/api/plays/last');
// The bot puts the payment screen of `count` tries (1, 5 or 10) in the player's chat.
export const buyTries = count => call('POST', '/api/tries/buy', { count });
export const setReminder = on => call('POST', '/api/reminder', { on });

// Same request_id is reused on every retry, so the server never plays twice.
export async function play(body) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call('POST', '/api/play', body);
    } catch (e) {
      if (!(e instanceof NetError) || attempt >= 3) throw e;
      await sleep(400 * 2 ** attempt);
    }
  }
}

// The mock server below has the same contract as the bot's /api; its prizes are numbers of videos.
const POOLS = {
  wheel: [[0, 50], [1, 22], [1, 12], [2, 6], [2, 4], [3, 3], [5, 2], [10, 1]],
  dice: [[0, 50], [1, 30], [2, 12], [3, 5], [5, 2], [10, 1]],
  mines: [[0, 55], [1, 32], [3, 11], [10, 2]],
};
const KINDS = [['wheel', 'Колесо фортуны'], ['dice', 'Кости'], ['mines', 'Сапёр']];
const SUM_RANGE = [[2, 6], [7, 8], [9, 10], [11, 12]];
const nameOf = v => (v ? v + ' видео' : 'Пусто');

function buildGames() {
  let pid = 1;
  return KINDS.map(([kind, title], gi) => {
    const pool = POOLS[kind], total = pool.reduce((s, p) => s + p[1], 0);
    return {
      id: gi + 1, kind, title, free_available: true, free_resets_in: 3 * 3600 + 25 * 60,
      tiers: [{
        id: gi + 1, level: 1, title: 'Призы',
        prizes: pool.map(([videos, weight], i) => ({
          id: pid++, videos, name: nameOf(videos), price_cents: videos * 100, chance: weight / total,
          rarity: Math.min(3, Math.floor(i / Math.max(1, pool.length - 1) * 4)),
        })),
      }],
    };
  });
}

const PRICE = { cents: 50, stars: 25 };
const M = {
  games: buildGames(), seen: new Map(), tries: 2, reminder: true,
};
const WHO = ['Аня', 'Макс', 'Ира', 'Дима', 'Лера', 'Олег', 'Катя', 'Саша'];
const WINS = [...Array(10)].map((_, i) => ({ who: WHO[i % WHO.length] + '***', product_name: nameOf([1, 2, 1, 3, 1, 5, 2, 1, 10, 1][i]) }));
let mockPlayId = 0;

const mockState = () => ({
  games: JSON.parse(JSON.stringify(M.games)),
  tries: {
    balance: M.tries, price_cents: PRICE.cents, price_stars: PRICE.stars,
    packs: [1, 5, 10].map(n => ({ count: n, cents: n * PRICE.cents, stars: n * PRICE.stars })),
  },
  reminder: { on: M.reminder, enabled: true },
  recent_wins: WINS,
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
  if (!game) throw new ApiError(400, { error: 'notice', message: 'Игра не найдена' });
  const free = game.free_available;
  if (!free && M.tries <= 0) throw new ApiError(400, { error: 'no_tries', message: 'Попытки закончились. Бесплатная обновится в 00:00 по Москве — или купите ещё.' });
  if (free) game.free_available = false; else M.tries--;
  const tier = game.tiers[0];
  let r = Math.random(), idx = tier.prizes.findIndex(p => (r -= p.chance) <= 0);
  if (idx < 0) idx = 0;
  const prize = tier.prizes[idx];
  const res = {
    play_id: ++mockPlayId, game_id: game.id, tier_id: tier.id, order_id: prize.videos ? 100 + mockPlayId : null,
    videos: prize.videos, product_name: prize.name, price_cents: prize.price_cents, free,
    tries: M.tries, rarity: prize.rarity, params: mockParams(game.kind, idx, prize.rarity),
  };
  M.seen.set(b.request_id, res);
  return res;
}

async function mockCall(method, path, body) {
  await sleep(250);
  if (path === '/api/state') return mockState();
  if (path === '/api/plays/last') return null;
  if (path === '/api/play') return mockPlay(body);
  if (path === '/api/tries/buy') { M.tries += body.count; return { sent: true }; }
  if (path === '/api/reminder') { M.reminder = body.on; return { on: body.on }; }
  throw new ApiError(404, { error: 'notice', message: 'Не найдено' });
}
