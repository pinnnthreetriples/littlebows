# Old minigames: server API, demo mode, prize kinds, Telegram adapter

Source of truth: `prototypes/minigames/` (client, plain JS modules, many HTML pages) and server branch
`feature/stand-build-flex` (`src/shop_bot/webapp/*.py`, `src/shop_bot/services/games/*.py`). All paths are
same-origin and relative (`fetch("/api/...")`). Nothing was run; everything is read from code.

Pages of the old game (each its own document; they sit in each other's iframes and talk by `postMessage`):
`index.html` (the wheel; `?home` = the small wheel in the home frame, `?set=star&night=1` = secret-room wheel),
`shell/v3.html` (home), `shell/profile.html` (wallet), `funnel/chest.html` (deck of won videos),
`funnel/almost.html` ("almost enough" sheet), `funnel/nokeys.html` ("a key is needed" sheet), `admin/editor.html` (owner editor).

---

## 1. Authentication, demo mode, server-down screen

### 1.1 Telegram initData (net/mode.js)
- Found by `findInitData()`: walk this window and every same-origin parent (`up()`), first hit of
  `w.Telegram?.WebApp?.initData` **or** `new URLSearchParams(w.location.hash.slice(1)).get("tgWebAppData")`.
  A cross-origin parent throws and ends the walk with `""`.
- Cached in `sessionStorage["lbTma"]`; that cache is the fallback. Exported as `TMA` (string, `""` in demo).
- Sent on **every** call as an HTTP header `Authorization: tma <initData>` (literal prefix `tma `, then the raw initData query string).
  No cookie, no body field, no query param (`net/live.js call()`, `admin/api.js api()`).
- Server (`webapp/middleware.py api_guard`, every `/api/*` path): header must start with `tma `; HMAC check (`webapp/auth.py`, secret `WebAppData` + bot token),
  `auth_date` max age 24 h (future skew 5 min), no repeated fields. The server also accepts `Authorization: dcs <session>` (web chat) - the game never sends it.
  Unknown user is auto-created (source "webapp"). Reply language = user's `lang`, else guessed from initData `language_code`.
- Auth failures: `401 {"error":"unauthorized","message":"Откройте игры из бота."}`; blocked/banned: `403 {"error":"blocked","message":...}`;
  non-admin on `/api/admin/*`: `403 {"error":"forbidden","message":"Это доступно только администраторам."}`. Admin right comes only from initData (`admins.is_admin`).
- Telegram script: `<script src="https://telegram.org/js/telegram-web-app.js">` in `v3.html`, `profile.html`, `editor.html`, and lazily from `net/tg.js` for wheel/chest pages
  (only if `location.hash` has `tgWebAppData=` or `lbTma` is stored; never in a frame). Pages call `Telegram.WebApp.ready()` and `.expand()` inline.
- Name/avatar: `Telegram.WebApp.initDataUnsafe.user.first_name / photo_url` (home `#me` button, profile card; fallback first letter, name "Игрок").

### 1.2 Demo mode (net/mode.js) - exact rules
```
LOCAL = hostname in [localhost, 127.0.0.1, [::1]] or endsWith(".localhost")
asked = any same-origin page up the window chain has ?demo      (then sessionStorage.lbDemo = "1")
TMA   = asked ? "" : findInitData()
DEMO  = asked || (!TMA && (LOCAL || sessionStorage.lbDemo === "1"))
dev(name) = DEMO && URLSearchParams.has(name)                    // developer switches, ONLY in demo
ON    = !DEMO                                                    // net/live.js: "plays for real"
```
- Real by default. Inside Telegram (TMA present) the only way into demo is `?demo`. A normal browser on a non-local host with no initData is **not** demo:
  it calls the server, gets 401 and ends on the "Нет связи" screen.
- Dev switches (demo only): `?still` (no timers/animation, for tests), `?tp` (home badge variant), `?empty` (empty history), `?touch`, `?fresh` (clear room storage), `?keys=N`, `?found=0|1`,
  `?show=<sector>` (open its win window), `?to=<sector>` (spin to it), `?ord=video|try` (almost-sheet order), `?set=reg|star` (other sets), `?n=4..12` (demo wheel with n sectors), `?bal=`, `?tr=`, `?have=`, `?v=lll` (chest demo cards).
  `?set=star` is also honoured outside demo (real room wheel). `?secret`, `?night`, `?arrive`, `?home`, `?in=1`, `?calm=1`, `?room`, `?kind=normal`, `?from=shop`, `?st=open` are plain navigation params, not demo-only.
- Demo = no network from net/live.js (`STATE = null`, `lastPlay()` resolves `null`, `play()` unreachable because `REAL = live.ON && !SET` is false).

### 1.3 Server down (net/down.js)
- `needed(get)`: runs `get()`; on **any** throw (network, timeout, *and* HTTP errors like 401/500, also a failing `playable()` check) it shows a full-screen "no connection" screen and retries by button; the original promise resolves when a retry works.
  Texts: title `Нет связи`, line `Проверьте интернет и попробуйте ещё раз`, button `ПОВТОРИТЬ` (green lamp button, sprite letters, backdrop radial pink-2 -> violet-10 -> violet-13).
  `role="alert"`, `z-index: var(--z-flash)`, adds `ready` class to `<html>` (hides the loading spinner).
- In the home's frame (`?home` and `OURS`): the frame draws nothing; it posts `parent.postMessage({type:"net-down"}, origin)` and waits forever; the home shows its own screen whose button does `location.reload()`; frames that reported while the screen was up are reloaded when it clears.
- Used for: first `/api/state` (net/live.js `ask`), held play `/api/plays/last` for the deck (`lastPlay(true)`), the owner-editor load (`admin/editor.js load()`).
- Never a demo fallback.
- net/down.js also does `location.reload()` on `pageshow` with `event.persisted` (bfcache restore); `net/fresh.js` is the same 4-line listener. Reason: a restored page holds a played win window / sold deck.
- Small non-blocking error `say(e)` (net/live.js): `<div class="netmsg">` for 3.2 s with `e.status ? e.message : "Нет связи. Попробуйте ещё раз"`.

### 1.4 Low-level call (net/live.js `call(path, body)`)
- Method `POST` if `body` is given else `GET`. Header `Authorization: tma <TMA>`; `Content-Type: application/json` only with body; body `JSON.stringify(body)`.
- Timeout 10 s (`AbortController`) -> rejects with AbortError (no `status`).
- Response parsed with `await r.json().catch(() => null)`. If `!r.ok` throws `Error(data?.message || "Ошибка <status>")` with `.code = data?.error`, `.status = r.status`. A rejection **without** `.status` = "no answer".
- Error body shape: `{"error": "<code>", "message": "<text in the player's language>"}`. Codes: `notice` (generic 400, and 500 with "Что-то пошло не так, попробуйте ещё раз"), `no_tries`, `no_stars`, `no_keys` (all 400), `unauthorized` 401, `forbidden`/`blocked` 403.
  Throttle: 3 s cooldown per user+action (`web_play`, `web_room`, `web_buy`) -> 400 notice "Слишком часто. Подождите пару секунд и нажмите ещё раз." (a replayed known `request_id` is exempt).
- Admin editor has its own `api(method, path, body)` (admin/api.js): same header/timeout/errors, any method.
- sessionStorage hand-off (speed only): `lbState` = {t,v} newest `/api/state` (valid 60 s), `lbHeld` = {t,v} held play (valid 30 s, taken once), `lbHop` (time of leaving a page), `lbReload`, `lbTma`, `lbDemo`;
  localStorage: `lbOwner` ("1"/"0"), `lbRoom` (`{keys, found}`).
  Every POST wipes `lbState` (and `lbHeld`, except for `/api/play/shown`) before and after the request; a counter `epoch` stops an answer asked before a wipe from being stored.
  After a successful POST (except `LINKS = ["/api/tries/buy","/api/wallet/topup","/api/play/shown"]`) a fresh `GET /api/state` is fired 300 ms later to refill the cache.
  A page paints from the cached state (<= 60 s old) but asks `/api/state` anyway; if `sig = [stars, keys, tries.balance, won_total, wheel.free_available]` differs it calls the `onFresh` subscribers in place
  (only when the wheel `shape` = tier prize ids + sectors (index, prize_ids) is unchanged), else reloads the page once (`lbReload` throttle 5 s, never after the user touched the page).
  The home's wheel frame (`?home`) reuses the parent's `window.__lbState` promise (<= 30 s old) instead of asking.

---

## 2. Every server call

| # | Method + path | Screen / when | Body or query | Success response |
|---|---|---|---|---|
| 1 | `GET /api/state` | every page at start (net/live.js top-level await), after payments (`refreshState`, profile `refresh`), 300 ms after any POST, stale-copy check | - | state (2.1) |
| 2 | `GET /api/plays/last` | deck page start (`lastPlay(true)`), home/wheel `reopenDeck` | - | play object (2.2) or JSON `null` |
| 3 | `POST /api/play` | wheel spin (`wheel/spin.js` -> `live.play`) | `{game_id, tier_id, request_id, deck:true, pay?:"stars"}` | play object (2.2) |
| 4 | `POST /api/play/shown` | wheel win window opens for a non-held prize (`wheel/wallet.js prizeRes`) | `{order_id, play_id}` (either may be null) | `{"ok":true}` (ignored) |
| 5 | `POST /api/play/choose` | deck page, once all cards are decided | `{play_id, sell:[card ids]}` | `{keys, sold, kept}` |
| 6 | `POST /api/room/spin` | star wheel of the secret room | `{request_id}` | `{spin_id, prize_id, index, stars, keys, stars_balance}` |
| 7 | `POST /api/tries/buy` | tries shop sheet (`shell/buy.js`), almost-sheet | `{count, method}`; method `"stars"` or `"cryptobot"` | `{url, method}` |
| 8 | `POST /api/wallet/topup` | profile top-up sheet, almost-sheet | `{stars}` | `{url}` |
| 9 | `GET /api/wallet/history[?before=<id>]` | profile history list | query `before` = decimal id cursor | `{items:[{id,kind,amount,at}], next}` |
| 10 | `GET /api/admin/room` | profile (owner probe via `live.call`), editor start | - | room editor body (2.7) |
| 11 | `PUT /api/admin/room` | editor tab КОМНАТА, save | `{sectors:[{stars,weight}], spin_price, packs:[...]}` | room editor body |
| 12 | `GET /api/admin/editor` | editor start | - | editor state (2.8) |
| 13 | `POST /api/admin/prizes` | editor "+ ПРИЗ" | `{videos:1, weight:10}` | `{pool}` |
| 14 | `PATCH /api/admin/prizes/{id}` | editor row field / kind change | partial `{videos\|tries\|discount\|weight\|paid_weight\|title}` | `{pool}` |
| 15 | `DELETE /api/admin/prizes/{id}` | editor remove (after confirm) | - | `{pool}` |
| 16 | `POST /api/admin/prizes/{id}/move` | editor up/down | `{direction:"up"\|"down"}` | `{pool}` |

Server routes that exist but the game never calls: `POST /api/reminder {on}`, `PATCH /api/admin/games/{id}`, `PATCH /api/admin/settings`, `/api/admin/scenarios*`, `/api/admin/samples*`, `/api/samples`, `/api/admin/module`.
State fields present but never read by the client: `free_resets_in`, `reminder`, `recent_wins`, `offer`, `admin`, `lang`, `ui`, `tries.price_cents`, `level`/`title` of games/tiers.

### 2.1 `GET /api/state` (webapp/api.py `get_state` + services/games/view.py `state`)
```jsonc
{
  "games": [{
    "id": 1, "kind": "wheel", "title": "Колесо фортуны",
    "free_available": true,               // today's free try not yet used (client uses it)
    "free_resets_in": 12345,              // seconds to 00:00 shop time (unused)
    "tiers": [{
      "id": 1, "level": 1, "title": "...",
      "prizes":  [ { "id": 11, "videos": 1, "tries": 0, "discount": 0, "name": "1 видео", "price_cents": 100, "chance": 0.25, "rarity": 0 } ],
      "sectors": [ { "index": 0, "videos": 1, "tries": 0, "discount": 0, "name": "1 видео", "price_cents": 100, "chance": 0.25, "rarity": 0, "prize_ids": [11, 12] } ]
    }]
  }],
  "tries": { "balance": 2, "price_cents": 50, "price_stars": 25,
             "packs": [ {"count":1,"cents":50,"stars":25}, {"count":5,"cents":250,"stars":125}, {"count":10,"cents":500,"stars":250} ],
             "methods": ["stars", "cryptobot"] },            // only the methods switched on
  "keys": 0, "stars": 0, "won_total": 0,
  "room": { "prizes": [ {"id":1,"stars":100}, {"id":2,"stars":0} ] },   // star wheel sectors in order, stars 0 = empty
  "spin_price": 25,                                           // game stars per paid spin (= tries.price_stars)
  "topup": { "packs": [50, 100, 250, 500] },
  "reminder": { "on": false, "enabled": true },
  "recent_wins": [ { "who": "А***", "product_name": "3 видео" } ],
  "offer": null, "admin": false, "lang": "ru", "ui": { }
}
```
- Types and meaning: `rarity` int 0..3 (rank of the prize by value in the pool, 4 buckets); `chance` float 0..1 (weights; a sector's chance = sum of its prizes); `price_cents` = videos * setting `video_price_cents` (default 100), 0 for tries/empty/discount;
  `name` = owner's title or default (`Пусто`, `N видео`, `🎟 Попытка`, `🎟 Попытки ×N`, `Скидка N%`); `prizes` are the *drawable* ones, `sectors` come from all prizes of the tier (prizes with the same `{videos,tries,discount}` share one sector; name/rarity of the first; chance 0 if undrawable);
  `tries.balance` = won + bought tries, **excluding** today's free one; pack counts are fixed `(1, 5, 10)`; `topup.packs` = owner's `game_star_packs` (default `"50,100,250,500"`); `spin_price` default 25; `try price cents` default 50.
- Client reads (net/live.js): `game = STATE.games.find(g => g.kind === "wheel")`, `tier = game.tiers[0]` (only the first tier). `PRIZES = tier.prizes`. `SECTORS = tier.sectors` sorted by `index`, accepted only if 4..12 long. `WHEEL = SECTORS.length ? SECTORS : PRIZES`.
  `playable(state)` throws (-> down screen) if there is no wheel tier, `sectors.length || prizes.length` is 0 or > 12, or for `?set=star` the room has 0 or > 12 prizes.
  `free = !!game.free_available` (module-level, exported live binding). `tries(balance = STATE.tries.balance) = balance + (free ? 1 : 0)` = "spins the player has".
  `ROOM = STATE.room.prizes`. `refreshState()` -> `{ stars: s.stars ?? 0, tries: tries(s.tries?.balance ?? 0) }` and re-reads `free`.
  Direct reads elsewhere: `STATE.stars`, `STATE.keys`, `STATE.won_total`, `STATE.spin_price`, `STATE.tries.{price_stars, packs, methods}`, `STATE.topup.packs`.
  Spin price used everywhere: `STATE.tries.price_stars ?? STATE.spin_price ?? 20`.
- Shop packs (shell/home.js): `STATE.tries.packs -> [{n: count, stars, usd: cents/100}]`, default pick index `min(1, len-1)`; pay buttons for methods absent from `tries.methods` are hidden; if the list is empty a "no way to pay" line (`#shopNone`) shows.
- Home scales ("СУПЕР-ПРИЗ" `SUPER = 200`, "ПОЛНЫЙ ДОСТУП" `FULL = 900`, shell/scales.js): client-only maths on `STATE.stars`, constants hard-coded.

### 2.2 `POST /api/play` (wheel spin) and the play object
Request (built once; the same body is re-sent on network failure):
```json
{ "game_id": 1, "tier_id": 1, "request_id": "uuid-v4", "deck": true, "pay": "stars" }
```
- `request_id`: `crypto.randomUUID()` or fallback `${Date.now()}-${random base36 10 chars}` (server regex `[A-Za-z0-9-]{8,64}`).
- `deck: true` always: a prize with videos is *held* for the sell/keep choice. `pay` is sent only when the player has 0 tries and `stars >= price` (`payStars() = REAL && WAL.tries <= 0 && WAL.stars >= COST`); server accepts only `"stars"` or absent. With `pay` the page also sends `price`: the stars it showed for the play; when the play costs more now (the owner raised the price), the server spends nothing and answers 409 `price_changed` with a message, and the page reads the state again.
- Server spends in order: today's free try -> won tries (`bonus_tries`) -> bought tries (`game_tries`) -> if none and `pay:"stars"`: `price_stars` game stars (ledger kind `spin`).
- Errors (HTTP 400): `{"error":"no_tries","message":"Попытки закончились. Бесплатная обновится в 00:00 по Москве — или купите ещё."}`, `{"error":"no_stars","message":"Не хватает звёзд на попытку. Пополните счёт."}`, bad body `{"error":"notice","message":"Некорректный запрос."}`.
  Client `wheel/wallet.js refuse(e)`: `no_tries`/`no_stars` -> opens `funnel/almost.html?have=<stars>` in an iframe `#almost`; `no_keys` -> nokeys sheet; anything else -> `say(e)`. While a request runs `asking = true` (a second press is ignored).
- Response (`play_json`; same body for the play and for every replay):
```jsonc
{
  "play_id": 55, "prize_id": 12, "order_id": 90,        // order_id null when no videos
  "game_id": 1, "tier_id": 1,
  "videos": 3,                  // videos won
  "won_tries": 0,               // tries the prize added; NOTE `tries` below is the BALANCE
  "discount": 0,                // percent off, 0 none
  "product_name": "3 видео",    // name recorded with the play
  "price_cents": 300,
  "free": true,                 // this play used the day's free try
  "tries": 2,                   // won+bought tries balance NOW (excluding today's free one)
  "rarity": 1,                  // 0..3
  "params": { "segment": 4 },   // wheel: index in tier.prizes
  "sector": 3,                  // index in tier.sectors; null if not a wheel / prize since edited away
  "streak_bonus": 0, "streak_days": 0,     // unused by client
  "stars_balance": 40,          // game stars NOW (a paid spin's price is already taken)
  "held": true,                 // ONLY when videos wait for the player's choice
  "cards": [ { "id": 801, "name": "Видео №1" } ],   // only with held; id = the video's issue id
  "offer": null                 // personal discount offer (unused)
}
```
- Client `play()` returns `{...res, index}`; `index` = sector to stop on: with sectors `SECTORS.findIndex(s => res.sector == null ? s.prize_ids.includes(res.prize_id) : s.index === res.sector)`; without sectors `PRIZES.findIndex(p => p.id === res.prize_id)`; if -1 -> `res.params.segment`.
  It sets `free = false` if `res.free`, stores `lastWon()`, calls every `onAnswer` listener (the chest page is pre-loaded at +700 ms), and puts held plays with cards into `sessionStorage.lbHeld`.
- Numbers taken from the answer: before the wheel starts `WAL.tries = tries(res.tries - res.won_tries)`, `WAL.stars = res.stars_balance` (the try is already taken); after landing `WAL.tries = tries(res.tries)`; a ticket win shows `Всего попыток: tries(res.tries)`.
- Server side effects: videos not held -> the bot sends them after `play/shown` or after 30 s (`REVEAL_WAIT`); a discount -> the bot sends the discount screen to the chat on shown/30 s; a held deck waits `HOLD_TIMEOUT` = 15 min, then is delivered in full with 0 keys.

### 2.3 `GET /api/plays/last`
Same body as `play_json` (plus `offer`) for the player's latest play if it is a held deck still waiting (any age < 15 min) or younger than 10 min (`REPLAY_WINDOW`); otherwise JSON `null` (valid 200).
- Deck page (`funnel/chest/page.js`): `HELD = await lastPlay(true).then(p => p?.held && p.cards?.length ? p : null)`. `lastPlay(true)` first tries `lbHeld` (< 30 s, consumed once), else `needed(() => call("/api/plays/last"))`.
  With no HELD in real mode the page does `location.replace("../index.html")` and never invents cards.
- `reopenDeck(url)` (shell/home.js and wheel.js, only when `REAL` and not `?home`): `lastPlay()` (errors -> null); if `p?.held` -> `location.replace("funnel/chest.html?kind=normal&from=shop&secret=1&st=open")` (home passes `../funnel/chest.html?...`).
- Demo: `lastPlay()` resolves `null`.

### 2.4 `POST /api/play/shown`
`{order_id: res.order_id ?? null, play_id: res.play_id ?? null}`, fire and forget (`.catch(() => {})`), called when the win window opens for a play that is not held (`if (!S.won.held) shown(S.won)`).
Server: releases the order (videos may go to the chat) and wakes the delayed delivery / discount screen. A held deck never calls it (delivery waits for `choose`). It does not wipe `lbHeld`. Answer `{"ok": true}`.

### 2.5 `POST /api/play/choose` (sell/keep the deck)
Request `{ "play_id": HELD.play_id ?? HELD.id, "sell": [<card id>, ...] }` - ids of the SOLD cards (`HELD.cards[i].id`); the rest are kept (sent to the chat). Sent once, when every card is decided (`deck-end.js send(c)`, ~2.15 s into the summary timeline).
Response `{ "keys": <keys total now>, "sold": n, "kept": m }`. Each sold video = +1 key (`users.game_keys`) and is removed from the order; a fully sold order is cancelled; kept videos go to the chat in the background.
- Idempotent: a repeat for a settled play returns the same counts (`keys` = the balance now) and changes nothing.
- Errors (400 notice): "Этот выбор недоступен.", "Время выбора вышло: видео уже отправлены в чат.", "Такой карточки в этом выигрыше нет.", "Некорректный запрос.".
- Client failure handling: `say(e)` toast, then the button row is replaced by one lamp button `ПОВТОРИТЬ` which sends the same request again until accepted.
- After the answer: piles show `r.sold` / `r.kept`; `room.earn(n, r.keys)` (real: `held = r.keys`) and `room.find()`. `sold == 0` -> "none" screen (`none(c, r.keys > 0)`). Demo (no HELD): `n = done.s.length`, keys kept in `localStorage.lbRoom`.

### 2.6 `POST /api/room/spin` (star wheel, 1 key)
Request `{request_id}` via `once()`. Response
```json
{ "spin_id": 7, "prize_id": 3, "index": 2, "stars": 50, "keys": 1, "stars_balance": 190 }
```
`index` = 0-based place of the sector on the wheel (position of `prize_id` among `room.prizes` ids; fallback `min(prize_id, len) - 1`); `stars` = what this spin paid (0 = empty sector); `keys` keys left; `stars_balance` total game stars.
The client stops the wheel at `res.index` directly, then `room.set(res.keys)`, `WAL.stars = res.stars_balance`, win window shows `res.stars`.
- Error: `400 {"error":"no_keys","message":"Нет ключей. Продайте выигранное видео — каждое даёт ключ."}` -> `noKeys()` sheet (`funnel/nokeys.html`). Replaying a `request_id` returns the same spin at no cost; another user's id -> notice "Этот запрос уже использован.".
- Used when `ROOM_REAL = SET === "star" && 0 < live.ROOM.length <= 12`. After the last key (`room.keys <= 0`) the window button says `ДАЛЬШЕ` instead of `КРУТИТЬ ЕЩЁ`.

### 2.7 Payments (described only), history
- `POST /api/tries/buy {count, method}`: `count` one of 1/5/10 (else notice "Выберите пакет: 1, 5 или 10 попыток."), `method` `"stars"`|`"cryptobot"`. Answer `{url, method}`: a Telegram Stars invoice link or a CryptoBot pay link. Tries arrive after the payment settles server-side.
- `POST /api/wallet/topup {stars}`: `stars` must be one of the owner's packs (else notice "Выберите пакет звёзд из списка."). Answer `{url}` (Stars invoice). Telegram only. 1 Telegram Star = 1 game star.
- Opening the link: `net/frame.js openPay(url, invoice)`: `app = UP.Telegram?.WebApp ?? window.Telegram?.WebApp`; invoice and `app.openInvoice` -> `app.openInvoice(url, status => resolve(status === "paid"))` (`payBusy()` true meanwhile so the page does not go to rest);
  else `https://t.me/...` -> `app.openTelegramLink(url)`; else `app.openLink(url)`; else `location.href = url`. Non-invoice resolves `false` (paid out of sight).
  `shell/profile/wallet.js topup(stars)`: `call("/api/wallet/topup")` then `app.openInvoice(url, cb)` resolving `true` only for status `"paid"`; else `openTelegramLink`, else `location.href`, resolves `false`.
- Shop sheet (`shell/buy.js buy(method)`, single-flight): `was = S.balance + (free ? 1 : 0)`; `buyTries(S.packs[S.pick].n, method)`; Stars paid -> `arrived(was)`: `refreshState()`; if `now.tries !== was` set `S.balance = now.tries - (free ? 1 : 0)`, `S.stars`, close sheet, toast `Готово! Попыток: N`.
  CryptoBot: toast `Попытки придут после оплаты`, and on the next `visibilitychange` to visible -> `arrived(was)`. Errors -> `#shopErr`: `e.status ? e.message : "Нет связи. Попробуйте ещё раз"`. Demo: `S.balance += pack.n` at once.
- Profile top-up (`shell/profile.js`): packs = `STATE.topup.packs.slice(0, 6)` (demo `[50,100,250,500]`), default pick index `min(1, len-1)`; pay -> `topup(n)`; paid -> `refresh(W)` (GET state: stars, keys, tries, won), re-render, reload history (`history(true)`), toast `+N звёзд`. Demo: `W.stars += n`, toast `+N звёзд`.
- Almost sheet (`funnel/sheets.js almost`): offers `try1` (price `tries.price_stars ?? spin_price`), `try5` (`tries.packs.find(count === 5).stars ?? 5 * one`); the `video` offer is demo-only (the server has no video star price). Row affordable and `count === 1` -> `parent.postMessage("almost-spin")` (page spins paid in stars);
  affordable pack of 5 -> `openPay((await buyTries(5, "stars")).url, true)`; not affordable -> `topup(smallest pack >= missing, else the largest)`. After paid: `parent.postMessage({type:"almost-paid", stars, tries}, origin)` from `refreshState()`. Titles `ПОЧТИ ХВАТАЕТ` / `ХВАТАЕТ`.
- `GET /api/wallet/history?before=<id>`: 30 per page (`HISTORY_PAGE`), newest first (`id` desc); `before` must be decimal else notice. Response
  `{ "items": [ {"id": 12, "kind": "topup"|"spin"|"win", "amount": 100, "at": "<iso>"} ], "next": <last id of the page or null> }`. `amount` signed (spin negative); `kind` set `("topup","spin","win")`.
  Client `loadHistory(before, real, forceEmpty)`: demo -> fixed list (section 3); real + any error -> `{items: [], next: null}` (never an error screen). Labels `Пополнение` / `Вращение колеса` / `Выигрыш в комнате` (unknown kind -> win); sign shown `+`/`−`.
  Infinite scroll by IntersectionObserver (`rootMargin 120px`) -> `loadHistory(next)`. `at` may be ISO string or epoch s/ms (`when()` handles all), formatted `toLocaleString("ru", {day, month short, hour, minute})`.
  Re-shown in the home's frame: numbers refreshed in place; history reloaded if numbers changed or > 30 s old.

### 2.8 Owner: who, gear, editor
- **Who is the owner**: server `admins.is_admin(uow, config, user_id)` (bot admin/owner), from Telegram initData only. The client never reads `state.admin`.
- **Gear**: profile page does `call("/api/admin/room")` (GET via net/live.js `call`, real mode only). Resolve -> `localStorage.lbOwner = "1"`, gear shows with a pop-in (scale 0, rotation -90); reject (401/403 *or* no answer) -> `lbOwner = "0"`, gear removed. If `lbOwner === "1"` from last time the gear shows at once before the answer.
  Gear = `<a class="ib gold gear" href="../admin/editor.html<location.search>" target="_top" aria-label="Редактор колёс">` in header slot `.gslot` (top-level navigation, never inside the home's frame). Editor back arrow goes to `../shell/profile.html<search>`.
- **Editor start** (`admin/editor.js`): `needed(load)`, `load() = Promise.all([GET /api/admin/room, GET /api/admin/editor])`; 401/403 -> `null` -> lock plate "Только для владельца" / "Этот раздел открывается только владельцу бота."; any other error -> down screen with retry. Tabs `КОЛЕСО` (wheel prizes) and `КОМНАТА` (star wheel), ribbon `РЕДАКТОР`.
- `/api/admin/room` body (GET and PUT answer):
```jsonc
{ "sectors": [ {"id": 1, "stars": 100, "weight": 5, "chance": 4.76} ],      // chance in PERCENT, 2 decimals
  "spin_price": 25, "packs": [50, 100, 250, 500],
  "limits": { "sectors_min": 4, "sectors_max": 12, "stars_max": 100000, "weight_max": 100000, "price_max": 100000, "pack_max": 10000, "packs_max": 8 } }
```
  PUT: exactly keys `sectors`, `spin_price`, `packs`, else notice "Некорректный запрос.". `sectors` 4..12 of `{stars: int 0..100000, weight: int 0..100000}` (optional `id` must equal place 1..N), total weight > 0; `spin_price` int 1..100000 (same setting as the try's Stars price);
  `packs` 1..8 ints 1..10000, strictly ascending and unique. A refusal is `400 {"error":"notice","message":"<Russian>"}` and nothing is written; the editor shows the text in a red line verbatim.
  Client: save button enabled only if valid and dirty (`JSON.stringify(snapshot) !== saved`), labels `СОХРАНЯЮ`/`СОХРАНИТЬ`, toast `Сохранено`, leaving with unsaved changes asks sheet "ВЫЙТИ?" / "Изменения не сохранены. Выйти?". Client checks new pack 1..pack_max, no duplicate, `<= packs_max`; rows within `sectors_min..sectors_max`; removing a sector with stars asks "УБРАТЬ СЕКТОР?". Preview maths client-side: chance = weight/sum, average per key = sum(stars * chance) shown `В среднем за ключ: N звёзд`.
- `GET /api/admin/editor` -> `{games:[{id,kind,title,enabled,week_plays,week_videos}], sectors_over, pool, scenarios, tries:{price_stars,price_cents}, reminder_enabled, reminder_hour, streak_enabled, limits:{week_video_cap,day_bonus_cap,week_video_budget}}`. The client uses only `pool`:
```jsonc
"pool": { "min_sectors": 4, "sectors_max": 12, "sectors_over": 0, "average": 0.9, "tries_per_play": 0.4, "per_free_try": 1.5, "endless": false,
          "paid_average": 0.7, "stock": 120, "playable": true,
          "prizes": [ { "id": 11, "videos": 1, "tries": 0, "discount": 0, "weight": 10, "paid_weight": 10, "title": null,
                        "name": "1 видео", "active": true, "chance": 0.25, "rarity": 0 } ] }
```
  (`chance` here is 0..1 among active prizes; `paid_weight` 0 = never drops with a bought try; `active = false` = the archive cannot pay it, hidden from players.)
- Mutations all answer `{ "pool": <pool> }` and the client redraws every row from it (adds, removes with fade, reorders, repaints):
  - `POST /api/admin/prizes {videos:1, weight:10}` (server also takes `tries`, `discount`, `paid_weight`, `title`; requires `videos` and `weight`).
  - `PATCH /api/admin/prizes/{id}`: kind switch sends `patchFor(kind, n) = {videos: kind==="videos"?n:0, tries: kind==="tries"?n:0, discount: kind==="discount"?n:0}`; kind defaults videos 1 (max 100), tries 1 (max 100), discount 10 (UI max 90), empty 0. Also `{weight: n}` (UI 1..100; server 1..100), `{paid_weight: n}` (UI/server 0..100). Server ranges: videos 0..100, tries 0..100, discount 0..90 (DISCOUNT_MIN is 1 in the service). Server messages like "Видео: целое число от 0 до 100.".
  - `DELETE /api/admin/prizes/{id}` (client confirm "УБРАТЬ ПРИЗ?" / "Приз пропадёт с колеса.").
  - `POST /api/admin/prizes/{id}/move {direction}`.
  - Row UX: field saves on commit; row busy at least 300 ms; refusal -> row repainted from last known server state + red line with the message; success toast `Сохранено`. Sector counter `Секторов: N из sectors_max` with N = distinct `videos/tries/discount` triples. Chance preview = weight / sum of active weights.
  - Kind icons: `ic_video`, `ic_ticket`, `ic_discount`, `ic_empty`; kind labels `Видео`, `Попытки`, `Скидка`, `Пусто`; amount labels `ВИДЕО`, `ПОПЫТОК`, `СКИДКА, %`; fields `ВЕС`, `ПЛАТНЫЙ ВЕС`.

### 2b. Idempotency, held play, retries
- `once(path, body)` (used by `play` and `roomSpin` only): `call()`; on a throw **without** `.status` and `n < 2` retry with the **same body (same `request_id`)** - up to 3 attempts; any error with `status` is rethrown at once. The server is idempotent by `request_id` (`game_plays.request_id`, `room_spins.request_id`): a repeat returns the original and charges nothing. Other POSTs are single-shot (`choose` has the manual `ПОВТОРИТЬ` button).
- Held play: `play()` stores the answer in `sessionStorage.lbHeld` when `res.held && res.cards?.length`; the deck page opens from it at once (30 s, once); otherwise it waits for `/api/plays/last`. Any other POST wipes `lbHeld` (not `play/shown`). A player who closed the page mid-deck gets the deck re-opened by `reopenDeck` (server keeps the hold 15 min).
- net/hop.js (speed only): on `pagehide` of a top page `sessionStorage.lbHop = Date.now()`; after ready + 2 s idle prefetches the next pages (HTML + their module/CSS, decodes first pictures): `v3.html` -> profile.html, ../index.html; `profile.html` -> v3.html; `index.html` -> funnel/chest.html, shell/v3.html; `chest.html` -> ../index.html, ../shell/v3.html. Skipped in frames, webdriver, `?still`, saveData.
- Navigation hand-offs use `location.replace` (wheel -> chest -> home) so Back never returns to a played win. `net/frame.js leaveTo(url)`: top page replaces; a framed page posts `{type:"leave", url}` to the parent (which replaces itself) with a 1.2 s fallback steering `UP.location`.
- Spin guard `wheel/guard.js`: spins start only from a deliberate press on the dome/bar.

---

## 3. Demo data (what the game shows without a server)

Active per section 1.2. Where each piece lives:

| What | Where | Content |
|---|---|---|
| Demo wheel (8 sectors) | `wheel/config.js` `PRIZES` default branch | `video ×1`, `ticket ×3`, `discount 20%`, `empty`, `video ×5`, `ticket ×1`, `discount 50%`, `video ×10`; rig `r` = slot index 0..7 |
| `?set=reg` wheel | same | `ticket ×1 (r5)`, `empty (r3)`, `ticket ×3 (r1)`, `startry (r8)`, `ticket ×1`, `empty`, `chest (r7)`, `ticket ×1` |
| `?set=star` demo room wheel | same | `stars 100 (r12)`, `empty`, `stars 5 (r9)`, `stars 20 (r10)`, `stars 2 (r9)`, `chest (r7)`, `stars 10 (r10)`, `stars 50 (r11)` |
| Spin outcome in demo | `wheel/spin.js`, `wheel.js` | `randomPrize() = Math.floor(Math.random() * PRIZES.length)`; `?to=<i>` forces a sector; `?show=<i>` opens its win window; the demo also draws a row of buttons under the stage (`1 видео`, `5 видео`, `10 видео`, `попытки`, `скидка`, `пусто`) that open win windows |
| Win numbers | `wheel/config.js resOf0` | video n from `num`, rarity n>=10:3, >=5:2, >=2:1, else 0, name `Обычное видео`/`Редкий набор`/`Эпический набор`/`Легендарный набор`, price `n * 3.99`; ticket rarity n>=3 ? 1 : 0, `tries = n + 2`; discount rarity n>=50 ? 2 : 1; startry rarity 2; chest n 2 rarity 3; stars rarity >=100:3, >=50:2, >=10:1 else 0, `have = n + 15`; empty rarity 0 |
| Wallet in the wheel | `wheel/wallet.js WAL` | tries `?tr` (default 2; in the night room = `room.keys`), stars `?bal` (default 15), `COST = 20`. Demo spin: takes a try, else `COST` stars if `stars >= 20`, else opens the almost sheet; star set takes a "try" per spin; night takes a key (`room.spend()`), no key -> nokeys sheet; ticket prize adds n tries, stars prize adds stars; `r.again = {cost, ok}` when paid |
| Home numbers | `shell/home.js S` | `balance 2, free true, stars 15 (state() fallback), packs [{n:1,stars:25,usd:0.5},{n:5,stars:125,usd:2.5},{n:10,stars:250,usd:5}], pick 1, offer 86381 s (23:59:41), wait 18764 s`; demo buy adds tries instantly |
| Winners ticker | `shell/home.js WINS` | **hard-coded even in real mode**: `Дима 3 видео ic_vstack`, `Лера скидку 50% ic_discount`, `Макс 2 видео ic_video`, `Аня 3 попытки ic_ticket`, `Ира 10 видео ic_vchest`, `Олег 1 видео ic_video` (list doubled for the scroll) |
| Home scales | `shell/scales.js` | demo `stars === null`: super prize `20/200`, full-access credit `240/900` |
| Profile wallet | `shell/profile.js W` | `stars 15, keys room.keys (0), tries 2, won 340, price 25`; packs `[50,100,250,500]`; demo top-up adds locally |
| History | `shell/profile/wallet.js AGO` | `[kind, amount, minutes ago]`: `topup +100 (40)`, `spin -25 (95)`, `win +60 (96)`, `spin -25 (400)`, `spin -25 (1300)`, `topup +250 (2900)`, `win +30 (4300)`, `spin -25 (8700)`; one page (`next: null`); `?empty` -> empty |
| Keys / room found | `room/keys.js` | `localStorage.lbRoom = {keys, found}`; `earn(n)`, `spend()`, `find()`; `?keys`, `?found`, `?fresh`. Real: keys from `STATE.keys`, `choose.keys`, `roomSpin.keys`; "found" = stored flag or keys > 0. `SECRET = ?secret || ?night || REAL` |
| Deck cards | `funnel/chest/page.js` | no HELD: `st = (?v || (WEL ? "ll" : "lll")).split("")` -> 2 cards for the welcome chest (no `?kind`, ribbon `ПЕРВЫЙ СУНДУК`, only one may be kept: `canKeep = !(WEL && st.includes("g"))`) or 3 for `?kind=normal` (`ТВОЙ СУНДУК`). Real cards get `title = HELD.cards[i].name` |
| Almost sheet | `funnel/sheets.js DEMO` | `ПОПЫТКА 20`, `5 ПОПЫТОК 90 (hot, tag ВЫГОДНО)`, `ВИДЕО 60`; `have` = `?have` or 15; rows not clickable in demo |
| Chest top bar | `funnel/chest/page.js` | `topbar(app, {stars: +?bal || 0, tries: +?tr || 0, ...})` |
| Discount window | `win/content.js`, `win/discount.js` | timer 86399 s counting down on the client; chips `[1,3,5,10]` (default 3); old price `3.99 * n`, new `3.99 * (1 - pct/100) * n`; button `КУПИТЬ` (data-a `""`: it only closes the window) |

In real mode the client still uses these invented values: the `WINS` ticker, `SUPER`/`FULL` scale constants, the discount window's fake timer and `3.99` unit price, `COST = 20` as a last-resort price.

---

## 4. Prize kinds catalogue

### 4.1 Wheel prizes the server can return
A server prize is `{videos, tries, discount}` with one non-zero (the editor enforces it with `patchFor`) or all zero (empty). Client classification (`wheel/config.js sector(p)`; the order of tests matters):

| Server content | Client `kind` | `num` on sector | Rig `r` | Win window (`win/content.js`) |
|---|---|---|---|---|
| `videos > 0` | `video` | `×N` | `videos>=10 ? 7 : videos>=5 ? 4 : 0` | tone by rarity; title `Обычный/Редкий/Эпический/Легендарный`; value `+N ВИДЕО`; name = `product_name`; line `Цена в магазине` + `$<price_cents/100>`; sent line `Видео ждут в сундуке`; button `ОТКРЫТЬ` (hands over to the chest/deck page) |
| else `tries > 0` | `ticket` | `×N` | `tries>=3 ? 1 : 5` | title by rarity; value `+N` + `ПОПЫТКА` (1) / `ПОПЫТКИ` (2..4) / `ПОПЫТОК`; line `Всего попыток: N` (= `tries(res.tries)`); sent `Попытки уже на балансе`; close cross; button `КРУТИТЬ ЕЩЁ` (`ЕЩЁ ЗА <price>` + star if the next spin is paid; `ДАЛЬШЕ` if it was the last key) |
| else `discount > 0` | `discount` | `N%` | `discount>=50 ? 6 : 2` | tone `legend`, title `Скидка`, value `−N%`, line `Сгорит через 23:59:59` (fake), chips `Сколько видео?` 1/3/5/10, struck old price and new price, button `КУПИТЬ`, cross |
| else | `empty` | none | `3` | tone `empty`, title `Не повезло`, line `Повезёт в следующий раз!`, button `КРУТИТЬ ЕЩЁ`, cross; no win show (`won = false`, tier -1) |

- The window is built from the **play answer**, not the sector: `resOf(p)` uses `lastWon()` mapped to `{videos, tries: won_tries, discount, rarity, name: product_name, price_cents}`. Server `rarity` (0..3) is used for ticket/discount/empty; for **videos** rarity is derived from the count (>=10:3, 5..9:2, 2..4:1, 1:0), while `name` and price (`price_cents/100`) come from the answer.
- Win show grade by rarity (`ds/shows.js GRADE[0..3]`): charge 0/0/0.6/1.9 s, flash 0/0.2/0.34/0.75, coins 8/22/38/80, confetti 0/14/32/70, rain 0/0/14/50, count 0.45/0.9/1.5/2.6 s, shake 0/3/5/12 px, salvo 0/0/1/5, hold 0/0.15/0.6/2 s, rays 0.5/0.8/1/1, raysS 0.6/0.86/1/1.2, rings 1/1/2/4.
- Rays picture by tone: `rays_common.jpg`, `rays_rare.jpg`, `rays_epic.jpg`; `legend` and `common` use `winrays.jpg`. Ribbon cloth tones `""` (legend), `common`, `rare`, `epic`, `empty` (`rb_band_*`, `rb_tail_l_*`, `rb_tail_r_*`).
- Big prize picture in the win window (`win/light.js reset`): video n>=10 -> `ic_vchest`; video n>=2 -> `ic_vstack`; empty -> `ic_emptybox`; else `ic_<kind>` (`ic_video`, `ic_ticket`, `ic_discount`, `ic_empty`), fallback `ic_ticket` (so `stars`, `startry`, `chest` fall back to `ic_ticket` there). `ic_vstack`, `ic_vchest`, `ic_emptybox` load late.
- On the wheel sector (`wheel/labels.js`): gold number (`×`/`%` drawn at 0.64 size) + prize drawn from rigs (`ds/rigs.js`: 0 clapper, 1 ticket with arrow, 2 tag %, 3 empty box, 4 stack of videos, 5 ticket, 6 tag big %, 7 chest, 8 star ticket, 9 one star, 10 three stars, 11 heap of star coins, 12 jackpot heap); static fallback `ic_<kind>`, `×10` -> `ic_vchest`, `×5` -> `ic_vstack`.
  Sector art `sector_{pink,cyan,amber,violet,green,blue}.webp` (`colorsFor(n)`), `rim`, `bulb_on/off`, `hub`.

### 4.2 Star wheel (secret room): `room.prizes[{id, stars}]`
| Server | Client kind | Sector | Rig | Win window |
|---|---|---|---|---|
| `stars > 0` | `stars` | num = stars | `>=100 ? 12 : >=50 ? 11 : >=10 ? 10 : 9` | rarity `>=100:3, >=50:2, >=10:1, else 0`; title `Звёзды!` (`Джекпот!` at rarity 3); value `+N` + `ЗВЕЗДА/ЗВЕЗДЫ/ЗВЁЗД` (Russian plural); line `Всего звёзд: stars_balance`; sent `Звёзды уже на балансе`; cross; button `КРУТИТЬ ЕЩЁ` (`ДАЛЬШЕ` when no keys left) |
| `stars == 0` | `empty` (rig 3) | none | 3 | `Не повезло` as above |
Art: `tks_body` (star ticket), `nt_key*`, `nt_sky.jpg`, `nt_moon`, `nt_cloud`, `st_*` (star coins), `fx_coin`, `fx_star`, `rb_star`.

### 4.3 Client-only kinds (demo sets; the server never sends them)
- `startry`: title `Редкий приз`, value `ЗВЁЗДНАЯ ПОПЫТКА`, line `Призы до 100 звёзд`, tone epic, button `К ЗВЁЗДАМ` -> `index.html?set=star`, rig 8.
- `chest`: title `Сундук!`, value `ВНУТРИ N ВИДЕО`, line `Весь выигрыш — в одном сундуке. Открой и выбери, что забрать`, tone legend, button `ОТКРЫТЬ` -> `funnel/chest.html?kind=normal&v=ll&st=open`, rig 7.
- In real mode a `video` prize leads to the deck: `funnel/chest.html?kind=normal&from=shop&bal=<stars>&v=<"l" x n>&secret=1&st=open` (`v` is ignored when HELD exists; cards come from the held play); inside the room add `&room=1`.

### 4.4 Related client texts
- Keys: 1 sold video = +1 key; art `nt_key.webp` (+ `nt_key_gem`, `_xl`). "НУЖЕН КЛЮЧ" sheet: `Ключ открывает секретную комнату.` / `Продай видео из колоды — за каждое получишь ключ.` (button `К КОЛЕСУ`, or `ПОНЯТНО` with `?home`).
- Deck: sold pile `+1  КЛЮЧ` (before the room is found `+  СЮРПРИЗ`), kept pile `ВИДЕО  В  ЧАТ`; buttons `ПРОДАТЬ` / `ОСТАВИТЬ`, `ПОВТОРИТЬ`; card stamp `ПРОДАНО`; end buttons `КРУТИТЬ  ДАЛЬШЕ` (in room), `К  КОЛЕСУ` (`../index.html?secret=1`), `В  КОМНАТУ` (`../index.html?set=star&night=1&arrive=1`).
- Sheet `ЗАЧЕМ ПОПЫТКИ?` (static odds icons `emp, s2, s10, s50, s100, chest`; text "Продал видео — получил звёздную попытку. На звёздном колесе призы до 100 звёзд.").
- Home badge under the wheel (`shell/home.js state()`): `БЕСПЛАТНО` if `free`; else `×balance` if balance > 0; else `ЗА <spin_price>` if `!free && !balance && spin_price > 0 && stars >= spin_price`; else `×0` (greyed). Wheel centre button: `КРУТИТЬ`, or `КРУТИТЬ` over `<price>` + star when the spin is paid in stars.
- Profile: stars (large) `звёзды на счету`, `ПОПОЛНИТЬ`, `1 вращение = <price>★`, mini cards `попытки`, `ключи`, `выиграно` (= `won_total`), `ИСТОРИЯ`, `КАК ЭТО РАБОТАЕТ` ("Крути колесо" -> "Выиграй видео" -> "Продай видео — получи ключ"; "1 видео = 1 ключ. Ключ открывает секретную комнату.").

---

## 5. Telegram integration (net/tg.js) and related

`tg()` = the WebApp object: in a frame of ours the parent's `window.parent.Telegram.WebApp`; else `window.Telegram?.WebApp`; else `window.top.Telegram?.WebApp`; `null` on a foreign parent (Telegram Web) or outside Telegram. Not cached (the script may load late).
`can(v) = !!tg()?.isVersionAtLeast?.(v)`. Every call is silent outside Telegram or on an old client. `whenThere(fn)` runs now, else once on window `load`.

| Function | Telegram calls | Version | Used by |
|---|---|---|---|
| `tgInit()` once per app start | `disableVerticalSwipes()` (swipe down must not close the app mid-spin); `setHeaderColor(c)` + `setBackgroundColor(c)`; `setBottomBarColor(c)`; `c` = CSS token `--violet-13` (`"r g b"`) -> `#RRGGBB` (skipped if unreadable) | 7.7; 6.1; 7.10 | `shell/home.js`, `shell/profile.js` |
| `tgBack(handler)` | `BackButton.offClick(prev)`, `.onClick(handler)`, `.show()`; `tgBack(null)` -> `.hide()`. No-op when the page is in a frame of ours (the outermost page owns the button); one handler at a time | 6.1 | home `tgBack(null)`; game open `tgBack(() => history.back())` (cleared on close, `shell/game.js`); profile layer same (`shell/pages.js`); `profile.js` (clicks the arrow); `funnel/kit.js` (clicks `.bk`); `wheel/night.js tgBack(leave)` when not framed |
| `tgAwake(onSleep, onWake)`, `isAway()` | `document.hidden` + `visibilitychange`, plus `app.onEvent("deactivated")` -> sleep, `app.onEvent("activated")` -> wake (removed on `pagehide`); fires only on a real change | events need 8.0 | `shell/home.js nap`, `wheel.js`, `funnel/chest/embed.js` (`sleepFor/wakeFor("away")`) |
| lazy script loader | appends `https://telegram.org/js/telegram-web-app.js` (async) after first paint for pages without it | only when the tab was opened by Telegram (hash `tgWebAppData=` or `lbTma`), never in a frame | wheel and chest pages |

Other Telegram calls outside net/tg.js:
- `Telegram.WebApp.ready()` and `.expand()` inline in the `<head>` of v3.html, profile.html, editor.html.
- Haptics `ds/fx.js hap(kind)`: `tg()?.HapticFeedback`: `success`/`warning` -> `notificationOccurred(kind)`; `select` -> `selectionChanged()`; others (`light, medium, heavy, rigid, soft`) -> `impactOccurred(kind)`. Outside Telegram: `navigator.vibrate(VIB[kind])` only after user activation (`light 8, medium 14, heavy 26, rigid 12, soft 8, select 4, success [12,40,18], warning [22,60,22]` ms). `pressable()` buttons fire `hap(weight)` on pointerdown, landing fires `heavy`, quantity chips `select`.
- Payments: `openInvoice(url, cb)`, `openTelegramLink(url)`, `openLink(url)` (2.7).
- `initDataUnsafe.user.{first_name, photo_url}`.
- The wheel's own swipe-to-spin is `setupSwipe()` in `wheel/hints.js` (pointer events), unrelated to Telegram's swipe lock.
- Not used: `MainButton`, `SecondaryButton`, `CloudStorage`, `themeParams`, `close()`, `viewportChanged`, `showPopup/showConfirm` (confirms are own sheets).

---

## 6. Unclear points / decisions for the rewrite

1. net/live.js `needed()` treats **any** failure (even 401 "Откройте игры из бота.") as "Нет связи". A browser outside Telegram on a non-local host is neither demo nor authenticated and sticks on the retry screen.
2. The client ignores `state.recent_wins` (ticker hard-coded), `free_resets_in`, `reminder`, `offer` (the discount win's `КУПИТЬ` only closes the window; the bot sends the discount message after `play/shown`), `streak_*`, `lang`/`ui` (all client texts are hard-coded Russian; the server can send translated `ui`, unused; error messages come in the user's language), `admin`.
3. `GET /api/plays/last` may be called on every home/wheel load by `reopenDeck`; a `null` body is a valid 200.
4. `tries.balance` excludes today's free try; the client adds `+1` while `free_available` (module-level `free`, mutated by `play()` and `refreshState()`).
5. Server code read is the branch `feature/stand-build-flex` (aiohttp, `webapp/api.py`, `api_room.py`, `admin_api.py`, `admin_room.py`, services/games/*). How the stand serves `/api/*` for a new build (same origin vs proxy) was not checked. The web chat has its own `POST /w/api/play` that the game does not use.
6. `/api/state` may hold several tiers and other game kinds (`dice`, `mines`); the minigames use only the `wheel` game's first tier.
7. Exact format of history `at` (server `iso()`) was not read; the client accepts ISO strings and epoch s/ms.
8. A CryptoBot payment cannot be observed in the page; the client re-reads `/api/state` on the next return to visible.
9. Several client files (home/pages/warm/door/rigs/win/*) were read only for API/demo/prize facts, not for their layout and animation logic.
