# Parity map: the old game (reference) → the new version

**Reference = only what `shell/v3.html` reaches** (on the stand: `/proto/<ver>/shell/v3.html?secret=1`). Pictures:
`old/<name>.png` (filmed by `tools/parity-old.mjs`, demo mode, 390×844), `new/<name>.png` (`tools/parity-new.mjs`),
side by side in `pairs/<name>.jpg`, contact sheets `pairs-sheet-*.jpg` (`tools/pairs.py`).

Verdicts: **same** · **close** (same composition, timing/demo data differ) · **differs** · **missing** · **invented**.

| Screen | Old source (reference) | First pass (2026-12-13) | Now (2026-12-14) |
|---|---|---|---|
| home | `shell/v3.html`, `home.js`, `home.css`, `home/*.css`; wheel `index.html?home=1` | same | **same** (Кости/Сапёр cards got their gold frame back, name lifted as in the old) |
| home-more: «СУПЕР-ПРИЗ», «ПОЛНЫЙ ДОСТУП» | `v3.html #more`, `scales.js`, `home/scales.css` | missing | **same** (the home scrolls; bars without the running stripes) |
| shop-tries «ПОПЫТКИ» | `v3.html #shop`, `buy.js`, `home/sheets.css` | invented | **same** |
| stars-tap → «ПОЧТИ ХВАТАЕТ» | `home.js` → `funnel/almost.html`, `funnel/sheets.js` | invented | **same** (ribbon raised to the old place; «5 ПОПЫТОК» no longer runs into its price) |
| offer «ЛИЧНАЯ СКИДКА» | `v3.html #offerSheet`, `home.js` | invented | **same** |
| game (wheel opened) | `shell/game.js`, `index.html`, `wheel/*` | differs (no pedestal) | **same** |
| spin, turbo, spin-win | `wheel/input.js`, `spin.js`, `turbo.js`, `tick.js` | close | close (random demo prize, timing) |
| win-0 video «ОБЫЧНЫЙ» | `win.js` | same | **same** |
| win-1 tries «РЕДКИЙ» | `win.js` | close | **same** once its entrance ends (the filming waited too little before) |
| win-2 discount «СКИДКА» | `win.js` | differs | **same** (timer, 1/3/5/10, prices) |
| win-3 miss «НЕ ПОВЕЗЛО» | `win.js` | close | close: line bigger, button higher |
| profile | `shell/profile.html`, `profile.js`, `profile/*.css` | invented | **same** (ribbon tails a little shorter) |
| topup «ПОПОЛНИТЬ» | `profile.js`, `profile/wallet.js` | invented | **same** |
| almost (no tries, too few stars, spin pressed) | `wheel/wallet.js` → `funnel/almost.html` | invented | **same** (it opened «ПОПЫТКИ» here before) |
| nokeys «НУЖЕН КЛЮЧ» | `funnel/nokeys.html`, `room/nokeys.js` | missing | **same** |
| editor «РЕДАКТОР» (owner, gear in profile) | `admin/editor.html`, `admin/*.js` | missing (gear left the app) | **inside the app** (lazy, same address, Back works); lock plate for non-owners as in the old; kind pictures missing |
| chest opening | `funnel/chest.html`, `chest.js`, `chest/opening.js` | close | close |
| deck | `funnel/chest/deck.js` | differs | **swipe deck** as the owner asked: drag left = «ПРОДАНО», right = tick, piles on top, «1 ИЗ N»; the old buttons replaced by the swipe hints |
| deck summary «ТВОЙ ВЫБОР», «К КОЛЕСУ» / «В КОМНАТУ» | `funnel/chest/deck-end.js` | not reached | **same** (title and the two buttons ported; «В КОМНАТУ» opens the room) |
| first key scene | `room/reveal.js` | to film | not filmed |
| home-door | `shell/door.js`, `room/door.js` | same | **same** |
| room | `index.html?set=star&night=1`, `wheel/night.*` | close | **differs**: old has a green «КРУТИТЬ» in the hub, a pointing hand and «ЖМИ!»/«УДАЧИ!» under the spinning wheel; new has a bottom «КРУТИТЬ» button, a title and the cost line |

**Not a reference** (other generations in `prototypes/minigames/`): `funnel/chest/spread.js` (the older button spread,
used only without `?secret`), the newcomer funnel pages (`funnel/index.html`, `funnel/home.html`), `report/`, and any
page `v3.html` does not reach. The root wheel page `index.html` (+ `wheel/*`, `win.js`) IS a reference: v3 shows it in
its frame.
