#!/usr/bin/env bash
# Puts THIS branch's bot (with its committed game build, served at /next/) on the TEST stand
# (https://games-test.noxxshop.com, the test bot). Never production: the stand lives beside it on the same VPS
# in its own folder, database, systemd unit and port, and this script refuses to touch anything else.
#
#   bash prototypes/minigames-next/tools/stand/deploy.sh [ref]     ref: default HEAD (commit first)
#
# Steps here: the committed build (src/shop_bot/webapp/next) must be the build of the source (npm run build:bot,
# as CI checks), then the commit's tree is pushed to the stand's own git copy (only new files travel).
# Steps on the server: a backup of the stand's database, the release copied into the stand's app folder (its .env
# and data/ stay), uv sync, the owner's switch «🆕 Новая игра для всех» on, a restart of littlebows-test, a check
# that /next/ and /api/ answer, the test bot's menu button → /next/. The old Mini App stays at / (the dice and
# minesweeper tiles of the new game open it).
#
# Needs on the machine (never in git): SSH key access to root@144.31.102.56 (SHOPBOT_KEY=/path/to/key).
# The stand must already exist (created by scripts/deploy_test.sh of origin/feature/test-stand, with its .env).
set -euo pipefail

HOST="${SHOPBOT_HOST:-root@144.31.102.56}"
KEY="${SHOPBOT_KEY:-}"
URL="${LB_TEST_URL:-https://games-test.noxxshop.com}"
ROOT=/opt/littlebows-test
UNIT=littlebows-test
PORT=8082
ssh_() { ssh -o BatchMode=yes ${KEY:+-i "$KEY"} "$HOST" "$@"; }

game=$(cd "$(dirname "$0")/../.." && pwd)
repo=$(git -C "$game" rev-parse --show-toplevel)
sha=$(git -C "$repo" rev-parse "${1:-HEAD}^{commit}")

# the build the stand will serve is the build of this source (the same check as CI's `game` job)
cd "$game"
[ -d node_modules ] || npm ci
node tools/build-assets.mjs
npm run build:bot
git -C "$repo" diff --quiet "$sha" -- src/shop_bot/webapp/next prototypes/minigames-next \
  || { echo "Uncommitted changes in the game or its build: commit first" >&2; exit 1; }
diff -r -x '*.br' -x '*.gz' dist-bot "$repo/src/shop_bot/webapp/next" >/dev/null \
  || { echo "src/shop_bot/webapp/next is not the build of this source: npm run build:bot, copy dist-bot/, commit" >&2; exit 1; }
node tools/compress.mjs --check "$repo/src/shop_bot/webapp/next"
cd "$repo"

ssh_ "test -f $ROOT/app/.env && test -d $ROOT/repo.git" \
  || { echo "No test stand in $ROOT: create it with scripts/deploy_test.sh of origin/feature/test-stand" >&2; exit 1; }

echo "Test stand: $sha"
# the tree goes to the stand's git copy as a commit on top of what it has: only new files travel
tree=$(git rev-parse "$sha^{tree}")
old=$(ssh_ "git --git-dir=$ROOT/repo.git rev-parse -q --verify refs/stand/app || true")
if [ -n "$old" ] && git cat-file -e "$old^{commit}" 2>/dev/null; then
  c=$(git commit-tree -p "$old" -m "stand: bot $sha" "$tree")
else
  c=$(git commit-tree -m "stand: bot $sha" "$tree")
fi
GIT_SSH_COMMAND="ssh -o BatchMode=yes ${KEY:+-i $KEY}" git push -q --force "ssh://$HOST$ROOT/repo.git" "$c:refs/stand/app"
git update-ref refs/stand/app "$c"

ssh_ bash -s -- "$sha" "$ROOT" "$UNIT" "$PORT" "$URL" <<'REMOTE'
set -euo pipefail
sha=$1 root=$2 unit=$3 port=$4 url=$5
# never production: every path below is the stand's
case "$root" in /opt/littlebows-test) ;; *) echo "refusing: $root is not the test stand" >&2; exit 1 ;; esac
[ "$unit" = littlebows-test ] || { echo "refusing: unit $unit" >&2; exit 1; }
app=$root/app
grep -q "^WEBAPP_PORT=$port$" "$app/.env" || { echo "refusing: $app/.env is not the stand's (port)" >&2; exit 1; }
grep -q "^WorkingDirectory=$root/app" /etc/systemd/system/$unit.service \
  || { echo "refusing: $unit does not run $root/app" >&2; exit 1; }

release=$root/releases/$sha
rm -rf "$release" && mkdir -p "$release"
git --git-dir=$root/repo.git archive refs/stand/app | tar xf - -C "$release"

# the stand's database is copied before anything changes (migrations run at the start)
mkdir -p "$root/backups"
backup=$root/backups/bot-$(date +%Y%m%d-%H%M%S).db
"$app/.venv/bin/python" - "$app/data/bot.db" "$backup" <<'PY'
import sqlite3, sys
from contextlib import closing
with closing(sqlite3.connect(sys.argv[1])) as src, closing(sqlite3.connect(sys.argv[2])) as dst:
    src.backup(dst)
PY
echo "Stand database backed up: $backup"

rsync -a --delete --exclude=/.env --exclude=/data/ --exclude=/.venv/ --exclude=/DEPLOYED \
  --exclude=__pycache__/ "$release/" "$app/"
chown -R littlebows:littlebows "$app"
(cd "$app" && runuser -u littlebows -- env HOME=$root /usr/local/bin/uv sync --frozen --no-dev --inexact -q)

# the owner's switch «🆕 Новая игра для всех»: on for the stand (the bot reads it from its settings table)
"$app/.venv/bin/python" - "$app/data/bot.db" <<'PY'
import sqlite3, sys
from contextlib import closing
with closing(sqlite3.connect(sys.argv[1])) as db, db:
    db.execute("INSERT INTO settings (key, value) VALUES ('new_games_enabled', '1') "
               "ON CONFLICT (key) DO UPDATE SET value = '1'")
    # this stand-only branch also carries the newbie's chests (#199): their switch on
    db.execute("INSERT INTO settings (key, value) VALUES ('newbie_chests_enabled', '1') "
               "ON CONFLICT (key) DO UPDATE SET value = '1'")
PY

since=$(date "+%Y-%m-%d %H:%M:%S")
systemctl restart $unit
deadline=$((SECONDS + 90))
until curl -fs -o /dev/null --max-time 3 "http://127.0.0.1:$port/next/"; do
  [ "$SECONDS" -lt "$deadline" ] || { journalctl -u $unit -n 40 --no-pager >&2; echo "The stand did not come up" >&2; exit 1; }
  sleep 1
done
sleep 5
if ! systemctl is-active -q $unit || journalctl -u $unit --since "$since" --no-pager | grep -q "Main process exited"; then
  journalctl -u $unit -n 40 --no-pager >&2 || true
  echo "The stand did not come up on $sha" >&2
  exit 1
fi
api=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$port/api/state")
echo "Stand /next/: 200, /api/state without sign-in: $api (401 expected)"
echo "$sha" > "$app/DEPLOYED"
chown littlebows:littlebows "$app/DEPLOYED"
ls -1dt "$root"/releases/*/ | tail -n +4 | xargs -r rm -rf

# the test bot's menu button opens the new game
"$app/.venv/bin/python" - "$app/.env" "$url/next/" <<'PY'
import json, sys, urllib.request
env = dict(line.strip().split("=", 1) for line in open(sys.argv[1]) if "=" in line)
button = {"type": "web_app", "text": "Игры", "web_app": {"url": sys.argv[2]}}
request = urllib.request.Request(
    f"https://api.telegram.org/bot{env['BOT_TOKEN']}/setChatMenuButton",
    data=json.dumps({"menu_button": button}).encode(),
    headers={"Content-Type": "application/json"},
)
print("Menu button:", json.load(urllib.request.urlopen(request, timeout=20)).get("ok"))
PY
echo "Test stand is up on $sha: $url/next/ (logs: journalctl -u $unit)"
REMOTE
