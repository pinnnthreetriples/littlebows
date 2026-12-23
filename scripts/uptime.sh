#!/usr/bin/env bash
# Is LittleBows up, seen from outside (.github/workflows/uptime.yml)? Prints the failures, exits 1 on any.
#  - the games page /next/ answers 200 with the loading screen in it (Cloudflare's tunnel, aiohttp, the build);
#  - /healthz answers 200: the bot's database reads, its Telegram polling and the Stars bot's run, its background job
#    and its video dispatcher take their turns (webapp/health.py).
# Each address is tried 3 times, 20 s apart: one slow answer is not an outage.
set -uo pipefail
base=${GAMES_URL:-https://games.noxxshop.com}
bad=()
fetch() { curl -sS --max-time 15 --retry 2 --retry-delay "${UPTIME_RETRY_DELAY:-20}" --retry-all-errors -A "littlebows-uptime" "$@"; }

page=$(fetch -w '\n%{http_code}' "$base/next/") || page=$'\ncurl failed'
code=${page##*$'\n'}
if [ "$code" != "200" ]; then bad+=("/next/: $code")
elif ! grep -q 'id="lb-boot"' <<<"$page"; then bad+=("/next/: 200 without the game page")
fi

health=$(fetch -w '\n%{http_code}' "$base/healthz") || health=$'\ncurl failed'
code=${health##*$'\n'}
[ "$code" = "200" ] || bad+=("/healthz: $code ${health%$'\n'*}")

if [ ${#bad[@]} -gt 0 ]; then
  printf '%s\n' "${bad[@]}"
  exit 1
fi
echo "up: $base/next/ and /healthz"
