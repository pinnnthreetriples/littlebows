// Server client. Mock mode (?mock=1, or neither Telegram initData nor a Discord session) runs an in-memory fake server
// (mock.js) that implements the same contract, so the page works from a static server. mock.js is
// loaded only in mock mode: the players' page never downloads it, and the bot's server does not
// serve it at all (static_files.PRIVATE): mock mode is the local preview from a static server.
import { NetError, ApiError } from './errors.js';

export { NetError, ApiError };
const tg = window.Telegram && window.Telegram.WebApp;
const SESSION_KEY = 'lb_dc_session';

// Opened from Discord: the login page redirects to /#dc=<session>. The session is kept for the next
// visit, and the address is cleaned so it is not shared by accident.
function takeSession() {
  try {
    const found = /[#&]dc=([\w.-]+)/.exec(location.hash);
    if (found) {
      localStorage.setItem(SESSION_KEY, found[1]);
      history.replaceState(null, '', location.pathname + location.search);
    }
    return localStorage.getItem(SESSION_KEY) || '';
  } catch (e) { return ''; }
}
const session = takeSession();
const viaTelegram = !!(tg && tg.initData);
export const isMock = /[?&]mock=1/.test(location.search) || !(viaTelegram || session);
const authorization = () => (viaTelegram ? 'tma ' + tg.initData : 'dcs ' + session);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let mock = null;
const mockServer = () => (mock = mock || import('./mock.js'));

async function call(method, path, body) {
  if (isMock) return (await mockServer()).mockCall(method, path, body);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    let r;
    try {
      r = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: authorization() },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
    } catch (e) { throw new NetError('network'); }
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (r.status === 401 && !viaTelegram) { try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* private mode */ } }
    if (!r.ok) throw new ApiError(r.status, data || {});
    return data;
  } finally { clearTimeout(timer); }
}

export const getState = () => call('GET', '/api/state');
export const lastPlay = () => call('GET', '/api/plays/last');
// The prize is on the screen: the bot may send to the chat now the videos of the order, or the
// screen of the discount the play won.
export const shown = (orderId, playId) => call('POST', '/api/play/shown', { order_id: orderId, play_id: playId });
// The payment link of `count` tries (1, 5 or 10) for `method` ("stars" or "cryptobot"): {url, method}.
export const buyTries = (count, method) => call('POST', '/api/tries/buy', { count, method });
// «Пробники»: {samples: [{id, title, description, video, cover}], buy_url}.
export const samples = () => call('GET', '/api/samples');

// The owner's editor (admins only: the server answers 403 to anyone else). A change answers
// {game} or {pool} (the prizes of every game) as it is now; the settings answer {tries, reminder_enabled}.
export const admin = {
  editor: () => call('GET', '/api/admin/editor'),
  module: () => call('GET', '/api/admin/module'), // {url}: where the editor's code is imported from
  addPrize: body => call('POST', '/api/admin/prizes', body), // to the prize pool of every game
  setEnabled: (gameId, enabled) => call('PATCH', `/api/admin/games/${gameId}`, { enabled }),
  editPrize: (id, body) => call('PATCH', `/api/admin/prizes/${id}`, body),
  deletePrize: id => call('DELETE', `/api/admin/prizes/${id}`),
  movePrize: (id, direction) => call('POST', `/api/admin/prizes/${id}/move`, { direction }),
  settings: body => call('PATCH', '/api/admin/settings', body),
  // The secret room's star wheel: {sectors[{id, stars, weight, chance}], spin_price, packs, limits}.
  room: () => call('GET', '/api/admin/room'),
  saveRoom: body => call('PUT', '/api/admin/room', body), // {sectors[{stars, weight}] × 4..12, packs, spin_price only if changed}
  addScenario: body => call('POST', '/api/admin/scenarios', body),
  editScenario: (id, body) => call('PATCH', `/api/admin/scenarios/${id}`, body),
  copyScenario: id => call('POST', `/api/admin/scenarios/${id}/copy`),
  deleteScenario: id => call('DELETE', `/api/admin/scenarios/${id}`),
  // «Пробники»: a change answers with the whole list; the wait makes the bot ask for a file.
  sampleWait: (kind, id) => call('POST', '/api/admin/samples/wait', kind === 'new' ? { kind } : { kind, id }),
  editSample: (id, body) => call('PATCH', `/api/admin/samples/${id}`, body),
  moveSample: (id, direction) => call('POST', `/api/admin/samples/${id}/move`, { direction }),
  deleteSample: id => call('DELETE', `/api/admin/samples/${id}`),
};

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
