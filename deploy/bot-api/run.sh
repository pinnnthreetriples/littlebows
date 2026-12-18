#!/bin/sh
# Starts the Telegram Bot API server (installed as /opt/littlebows/bin/telegram-bot-api-run).
# The systemd unit gives it the server's .env: TG_API_ID and TG_API_HASH (from my.telegram.org)
# are passed on in the names the program reads; nothing else of .env reaches it, and the values
# never appear on a command line.
set -eu
: "${TG_API_ID:?TG_API_ID is not set in .env}"
: "${TG_API_HASH:?TG_API_HASH is not set in .env}"
base=/opt/littlebows/bot-api
mkdir -p "$base/data" "$base/tmp"
exec env -i PATH=/usr/bin:/bin TELEGRAM_API_ID="$TG_API_ID" TELEGRAM_API_HASH="$TG_API_HASH" \
  /opt/littlebows/bin/telegram-bot-api --local \
  --http-port=8088 --http-ip-address=127.0.0.1 \
  --dir="$base/data" --temp-dir="$base/tmp" --verbosity=1
