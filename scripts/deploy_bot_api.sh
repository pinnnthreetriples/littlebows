#!/usr/bin/env bash
# The second half of scripts/deploy.sh: puts the official Telegram Bot API server (the program of
# github.com/tdlib/telegram-bot-api, deploy/bot-api/) on the VPS. It runs after the bot is live and
# never fails the deploy: the bot talks to the public Bot API until BOT_API_URL is set in .env.
#
#   bash scripts/deploy_bot_api.sh <sha>     sha: the commit that was just deployed
#
# The program is built on GitHub, not on the 2 GB VPS (the build needs several GB): the workflow
# build-bot-api.yml publishes it as a release, deploy/bot-api/PIN holds the SHA-256 of that file,
# and only a file with exactly that hash is installed. Nothing happens while PIN has no hash,
# and nothing is downloaded when the server already has that hash.
set -euo pipefail

# The server's address is not in the repository: it is in this clone's git config.
HOST="${SHOPBOT_HOST:-$(git config littlebows.host || true)}"
: "${HOST:?set it once: git config littlebows.host root@<address>}"
KEY="${SHOPBOT_KEY:-$HOME/.ssh/gosputin_vps}"
REPO="pinnnthreetriples/littlebows"
sha=${1:?usage: deploy_bot_api.sh <sha>}
ssh_() { ssh -o BatchMode=yes -i "$KEY" "$HOST" "$@"; }

pin() { git show "$sha:deploy/bot-api/PIN" | sed -n "s/^$1=//p"; }
commit=$(pin COMMIT)
want=$(pin SHA256)
if [ -z "$want" ]; then
  echo "Telegram Bot API server: no SHA256 in deploy/bot-api/PIN yet, skipped."
  exit 0
fi

have=$(ssh_ "cat /opt/littlebows/bot-api/INSTALLED 2>/dev/null || true")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
asset=telegram-bot-api-linux-x86_64.tar.gz
if [ "$have" != "$want" ]; then
  echo "Telegram Bot API server: downloading ${commit:0:12}"
  gh release download "telegram-bot-api-${commit:0:12}" -R "$REPO" -p "$asset" -D "$work"
  got=$(sha256sum "$work/$asset" | cut -d' ' -f1)
  if [ "$got" != "$want" ]; then
    echo "Telegram Bot API server: the release file has SHA-256 $got, PIN says $want. Not installed." >&2
    exit 1
  fi
  # The verified file travels as the code does in deploy.sh: through ssh, on stdin.
  ssh_ "mkdir -p /opt/littlebows/bot-api && cat > /opt/littlebows/bot-api/incoming.tar.gz" \
    < "$work/$asset"
fi

ssh_ bash -s -- "$sha" "$want" <<'REMOTE'
set -euo pipefail
sha=$1 want=$2
src=/opt/littlebows/releases/$sha/deploy/bot-api
base=/opt/littlebows/bot-api
bin=/opt/littlebows/bin
mkdir -p "$base/data" "$base/tmp" "$bin"
chown -R littlebows:littlebows "$base"
changed=0
if [ -f "$base/incoming.tar.gz" ]; then
  [ "$(sha256sum "$base/incoming.tar.gz" | cut -d' ' -f1)" = "$want" ]
  tar xzf "$base/incoming.tar.gz" -C "$base" telegram-bot-api
  if ldd "$base/telegram-bot-api" | grep -q "not found"; then
    echo "telegram-bot-api needs libraries this server lacks:" >&2
    ldd "$base/telegram-bot-api" | grep "not found" >&2
    rm -f "$base/telegram-bot-api" "$base/incoming.tar.gz"
    exit 1
  fi
  install -m 755 -o root -g root "$base/telegram-bot-api" "$bin/telegram-bot-api.new"
  mv -f "$bin/telegram-bot-api.new" "$bin/telegram-bot-api"
  rm -f "$base/telegram-bot-api" "$base/incoming.tar.gz"
  echo "$want" > "$base/INSTALLED"
  changed=1
fi
install -m 755 "$src/run.sh" "$bin/telegram-bot-api-run"
for unit in telegram-bot-api.service telegram-bot-api-clean.service telegram-bot-api-clean.timer; do
  install -m 644 "$src/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now telegram-bot-api-clean.timer
# The server starts only when the owner has put both keys of my.telegram.org into .env (checked
# without printing them). Without them it stays off and the bot is not affected.
env=/opt/littlebows/app/.env
if grep -Eq '^TG_API_ID=.+' "$env" && grep -Eq '^TG_API_HASH=.+' "$env"; then
  systemctl enable telegram-bot-api
  if [ "$changed" = 1 ]; then systemctl restart telegram-bot-api; else systemctl start telegram-bot-api; fi
  sleep 3
  if curl -s -o /dev/null --max-time 3 http://127.0.0.1:8088/; then
    echo "Telegram Bot API server: running"
  else
    echo "Telegram Bot API server: not answering on 127.0.0.1:8088" >&2
    exit 1
  fi
else
  systemctl disable --now telegram-bot-api 2>/dev/null || true
  echo "Telegram Bot API server: installed, off (TG_API_ID / TG_API_HASH are not in .env)"
fi
REMOTE
