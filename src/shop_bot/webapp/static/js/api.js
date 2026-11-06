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
    this.need_cents = data.need_cents;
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
export const topup = (method, amount_cents) => call('POST', '/api/topup', { method, amount_cents });

// Same request_id is reused on every retry, so the server never charges twice.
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

const RW = [50, 30, 15, 5];
const TIERS = [['Бронза', 100], ['Серебро', 300], ['Золото', 1000]];
const NAMES = {
  wheel: [
    [['Стикерпак', 40, 0], ['Обои 4K', 50, 0], ['Пресет', 70, 1], ['Шрифт', 60, 0], ['Иконки', 90, 1], ['Гайд PDF', 120, 2], ['Шаблон', 50, 0], ['Мини-курс', 300, 3]],
    [['Курс Lite', 150, 0], ['3D-пак', 200, 0], ['Плагин', 300, 1], ['LUT-пак', 180, 0], ['Аудиокнига', 250, 1], ['Шаблоны PRO', 500, 2], ['Пак 8K', 220, 0], ['Подписка 1м', 900, 3]],
    [['Курс PRO', 600, 0], ['Мега-пак', 800, 0], ['Ключ Pro', 1200, 1], ['Бандл', 700, 0], ['Менторство', 1800, 2], ['VIP-доступ', 1000, 1], ['Подписка 6м', 900, 0], ['Подписка 1г', 4000, 3]],
  ],
};
NAMES.dice = NAMES.wheel;
NAMES.mines = NAMES.wheel;
const KINDS = [['wheel', 'Колесо фортуны'], ['dice', 'Кости'], ['mines', 'Сапёр']];
const SUM_RANGE = [[2, 6], [7, 8], [9, 10], [11, 12]];

function buildGames() {
  let tid = 1, pid = 1;
  return KINDS.map(([kind, title], gi) => ({
    id: gi + 1, kind, title, free_available: true,
    free_prize: { name: 'Гайд PDF', price_cents: 120 },
    tiers: TIERS.map(([tt, price], ti) => {
      const list = NAMES[kind][ti];
      const tot = list.reduce((s, x) => s + RW[x[2]], 0);
      return {
        id: tid++, level: ti + 1, title: tt, price_cents: price,
        prizes: list.map(([name, p, r]) => ({ product_id: pid++, name, price_cents: p, chance: RW[r] / tot, rarity: r })),
      };
    }),
  }));
}

const M = { balance: 500, games: buildGames(), seen: new Map() };
const WHO = ['Аня', 'Макс', 'Ира', 'Дима', 'Лера', 'Олег', 'Катя', 'Саша'];
const WINS = [...Array(10)].map((_, i) => ({ who: WHO[i % WHO.length] + '***', product_name: NAMES.wheel[i % 3][(i * 3) % 8][0] }));
let mockPlayId = 0;

function mockPlay(b) {
  if (M.seen.has(b.request_id)) return M.seen.get(b.request_id);
  const game = M.games.find(x => x.id === b.game_id);
  if (!game) throw new ApiError(400, { error: 'notice', message: 'Игра не найдена' });
  const free = b.tier_id == null;
  const tier = free ? game.tiers[0] : game.tiers.find(t => t.id === b.tier_id);
  if (!tier) throw new ApiError(400, { error: 'notice', message: 'Ставка не найдена' });
  if (free && !game.free_available) throw new ApiError(400, { error: 'notice', message: 'Бесплатная попытка уже использована' });
  if (!free && M.balance < tier.price_cents) throw new ApiError(402, { error: 'shortfall', need_cents: tier.price_cents - M.balance });
  let idx, prize;
  if (free) {
    idx = -1;
    prize = { name: game.free_prize.name, price_cents: game.free_prize.price_cents, rarity: 2 };
    game.free_available = false;
  } else {
    let r = Math.random();
    idx = tier.prizes.findIndex(p => (r -= p.chance) <= 0);
    if (idx < 0) idx = 0;
    prize = tier.prizes[idx];
    M.balance -= tier.price_cents;
  }
  const rarity = prize.rarity;
  let params;
  if (game.kind === 'wheel') params = { segment: idx };
  else if (game.kind === 'mines') params = { gems: rarity };
  else {
    const [lo, hi] = SUM_RANGE[rarity], s = lo + Math.floor(Math.random() * (hi - lo + 1));
    const a = Math.max(1, s - 6) + Math.floor(Math.random() * (Math.min(6, s - 1) - Math.max(1, s - 6) + 1));
    params = { dice: [a, s - a] };
  }
  const res = {
    play_id: ++mockPlayId, game_id: game.id, tier_id: free ? null : tier.id, order_id: 100 + mockPlayId, product_name: prize.name, price_cents: prize.price_cents,
    stake_cents: free ? 0 : tier.price_cents, free, rarity, params, wallet_cents: M.balance,
  };
  M.seen.set(b.request_id, res);
  return res;
}

async function mockCall(method, path, body) {
  await sleep(250);
  if (path === '/api/state') {
    return { wallet_cents: M.balance, star_usd_cents: 1.3, games: JSON.parse(JSON.stringify(M.games)), recent_wins: WINS };
  }
  if (path === '/api/plays/last') return null;
  if (path === '/api/play') return mockPlay(body);
  if (path === '/api/topup') {
    setTimeout(() => { M.balance += body.amount_cents; }, 1500);
    return { pay_url: 'https://t.me/mock_pay' };
  }
  throw new ApiError(404, { error: 'notice', message: 'Не найдено' });
}
