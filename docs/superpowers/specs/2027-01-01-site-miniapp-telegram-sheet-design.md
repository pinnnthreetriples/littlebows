# Site Mini App → Telegram Redirect Sheet

## Intent & Why

Website visitors (`/w/`) previously entered the PixiJS Mini App via `POST /w/api/play` with a site-issued `dcs` session token, landing inside the game as an anonymous web guest (`ON_SITE` read-only showcase mode). We want website visitors to **never enter the Mini App from the site at all**: tapping any Mini App button in the web chat should immediately show an in-chat sheet prompting them to continue in the Telegram bot.

## Goals & Non-Goals

- **Goal:** Tapping any `web_app` button in `/w/` («Играть», «Пробники», «Вывести», broadcast play buttons) immediately opens a Telegram redirect sheet (`#ov-play`) over the web chat — no Mini App tab opens, no PixiJS assets load, and no site game session is created.
- **Goal:** The sheet explains the transition and links directly to `https://t.me/<bot>?start=play_web_<guest>...` (merging guests on arrival) or `?start=play` (signed-in web users) to land on the bot's editable `web_play` screen.
- **Goal:** Close the server-side `dcs` Mini App session path (`/w/api/play` returns `403 telegram_only`, `webapp/middleware.py` accepts Telegram `tma` `initData` only) so stale browser tabs with `lb_dc_session` cannot enter the Mini App as site anons either.
- **Goal:** Optimize the animated bot avatar (`avatar.webp` + CSS layer isolation) so the animation plays smoothly without frame-decode stutters.
- **Non-goal:** Modifying or rebuilding `prototypes/minigames-next/` in this PR (the unused client-side `telegramOnly.ts` sheet can be cleaned up separately without needing a game build PR).

## Approaches Considered

1. **Direct redirect on click:** Tap «Играть» opens `t.me/<bot>?start=play_web_...` immediately. Fewest clicks, but jarring when Telegram is blocked/unavailable (no explanation).
2. **Editable bot message in chat (like `web_video`):** Tap sends a message into the feed with «Открыть в Telegram». Consistent with video delivery, but clutters chat history and adds a network round-trip.
3. **In-chat bottom sheet / modal card (`#ov-play`, selected):** Uses existing `.ov` + `.sheet.ask` styling in `webchat`. Instant (0 ms), keeps chat feed clean, uses a native `<a target="_blank">` CTA (iOS Safari safe), and adapts copy for `play` / `video` / `withdraw`.

## Design Summary

- `src/shop_bot/webapp/site_gate.py`: exposes `PLAY_IN_TELEGRAM` and `play_url(username, token, user_id)`.
- `src/shop_bot/webchat/routes.py`: `/w/api/me` includes `play_url`; `POST /w/api/play` refuses with `403 telegram_only`.
- `src/shop_bot/webapp/middleware.py` & `api.py`: accept Telegram `tma` `initData` only; remove `dcs` web sessions (`webapp/web_session.py`, `ON_SITE`).
- `src/shop_bot/webchat/static/` (`index.html`, `chat.css`, `chat.js`, `i18n.js`, `avatar.webp`): add `#ov-play` sheet triggered synchronously by `openApp(button)` with contextual copy, direct `<a id="play-go">` Telegram deep-link, and close/Escape/backdrop dismissal; optimize `avatar.webp` with independent keyframes and isolate `.ava.bot::after` onto its own compositor layer.
