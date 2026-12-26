#!/usr/bin/env bash
# Deploys origin/main to the VPS once its CI has passed. The only way code reaches production.
set -euo pipefail

# The server's address is not in the repository: it is in this clone's git config.
HOST="${SHOPBOT_HOST:-$(git config littlebows.host || true)}"
: "${HOST:?set it once: git config littlebows.host root@<address>}"
KEY="${SHOPBOT_KEY:-$HOME/.ssh/gosputin_vps}"
REPO="pinnnthreetriples/littlebows"
APP=/opt/littlebows/app
# The Python the bot runs on. A server with another one is moved to it by the next deploy.
PYTHON=3.15.3
# The uv that downloads that Python: the server's own one knows only the versions older than itself.
PYTHON_UV=0.13.17
ssh_() { ssh -o BatchMode=yes -i "$KEY" "$HOST" "$@"; }
# Goes before what changes the server: two deploys at once would mix their code and backups. The
# lock is an open file of the remote shell, so it is free again however that shell ends.
LOCK='exec 9>/opt/littlebows/deploy.lock; flock -n 9 || { echo "Another deploy is running on the server: this one did not touch the bot. Try again when it ends." >&2; exit 1; }'

git fetch -q origin main
sha=$(git rev-parse origin/main)
ci=$(gh run list -R "$REPO" --workflow CI --commit "$sha" --json status,conclusion \
  --jq 'map(select(.status == "completed")) | .[0].conclusion // "none"')
if [ "$ci" != "success" ]; then
  echo "CI for $sha is '$ci'. Only main with green CI is deployed." >&2
  exit 1
fi
# A pull request of the game brings its sources alone, the build the bot serves has one of its own.
if [ "$(git show "$sha:src/shop_bot/webapp/next.source")" != "$(bash "$(dirname "$0")/game_source.sh" "$sha")" ]; then
  echo "The game in $sha is newer than its build. Run scripts/build_game.sh, merge its pull request, deploy again." >&2
  exit 1
fi
live=$(ssh_ "cat $APP/DEPLOYED 2>/dev/null || true")
if [ "$live" = "$sha" ]; then
  echo "$sha is already live."
  exit 0
fi

echo "Deploying $sha (live: ${live:-unknown})"
git -c core.autocrlf=false archive --format=tar "$sha" \
  | ssh_ "$LOCK; rm -rf /opt/littlebows/releases/$sha && mkdir -p /opt/littlebows/releases/$sha \
          && tar xf - -C /opt/littlebows/releases/$sha"

ssh_ "$LOCK; exec bash -s -- $sha $PYTHON $PYTHON_UV" <<'REMOTE'
set -euo pipefail
sha=$1
python=$2
python_uv=$3
app=/opt/littlebows/app
stamp=$(date +%Y%m%d-%H%M%S)
keep=(--exclude=/.env --exclude=/data/ --exclude=/.venv/ --exclude=/DEPLOYED
      --exclude=__pycache__/ --exclude=/.pytest_cache/ --exclude=/.ruff_cache/)

backup=/opt/littlebows/backups/app-$stamp
mkdir -p "$backup"
rsync -a "${keep[@]}" "$app/" "$backup/"
"$app/.venv/bin/python" - "$app/data/bot.db" "$backup.db" <<'PY'
import sqlite3, sys
with sqlite3.connect(sys.argv[1]) as src, sqlite3.connect(sys.argv[2]) as dst:
    src.backup(dst)
PY

# uv as the bot's user, in the current folder; `env` takes the variables given before the program.
as_bot() {
  runuser -u littlebows -- env HOME=/opt/littlebows \
    UV_PYTHON_INSTALL_DIR=/opt/littlebows/.python "$@"
}

# sync_in <code folder> <environment> <Python version> [uv options]: the packages of that code, put
# there by the bot's user. uv makes the environment anew when it is of another Python version.
sync_in() {
  local code=$1 venv=$2 version=$3
  shift 3
  (cd "$code" && as_bot UV_PROJECT_ENVIRONMENT="$venv" \
    /usr/local/bin/uv sync --frozen --no-dev --python "$version" -q "$@")
}

# A new Python is tried first in an environment of its own, while the bot works: that downloads it and
# its packages, so the real change takes seconds, and one that does not install never touches the bot.
was=$("$app/.venv/bin/python" -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')
if [ "$was" != "$python" ]; then
  echo "Python: $was -> $python"
  trial=/opt/littlebows/venv-trial
  rm -rf "$trial"
  if ! (cd "$app" && as_bot /usr/local/bin/uv tool run -q "uv@$python_uv" \
      python install -q --no-bin "$python") \
    || ! sync_in "/opt/littlebows/releases/$sha" "$trial" "$python" --no-install-project; then
    rm -rf "$trial"
    echo "Python $python does not install on the server: this deploy did not touch the bot." >&2
    exit 1
  fi
  rm -rf "$trial"
fi

# What the bot says of its parts (webapp/health.py), one flat line: `"part": true` or `false`.
health() { curl -s --max-time 3 http://127.0.0.1:8081/healthz; }
# The deploy requires the parts that are the bot's own: the database, the polling, the background job
# and the video dispatcher. Not Stars: they are silent when Telegram does not answer for that bot,
# which the old code would not cure. A part the answer does not name is no failure: the code put
# back by a rollback may be older than the part.
working() {
  local parts failed='"(db|bot|jobs|videos)": false'
  parts=$(health) || return 1
  [[ $parts == *'"ok": '* && ! $parts =~ $failed ]]
}

# install <code folder> <Python version>
# Called inside `if`, where set -e is off, so every step returns on failure itself.
install() {
  rsync -a --delete "${keep[@]}" "$1/" "$app/" || return 1
  chown -R littlebows:littlebows "$app" || return 1
  sync_in "$app" "$app/.venv" "$2" --inexact || return 1
  local since
  since=$(date "+%Y-%m-%d %H:%M:%S")
  systemctl restart littlebows || return 1
  # Up once the bot's own web server answers with the games page (it listens after the
  # migrations, the seed and the dispatcher; the page asks Telegram nothing) and /healthz says that
  # it works, both waited for at most 90 seconds; then 5 more seconds without systemd seeing the
  # process die (Restart=always hides a crash loop).
  local deadline=$((SECONDS + 90))
  until curl -fs -o /dev/null --max-time 3 http://127.0.0.1:8081/; do
    [ "$SECONDS" -lt "$deadline" ] || return 1
    sleep 1
  done
  until working; do
    [ "$SECONDS" -lt "$deadline" ] || { echo "/healthz: $(health)" >&2; return 1; }
    sleep 1
  done
  sleep 5
  systemctl is-active -q littlebows \
    && ! journalctl -u littlebows --since "$since" --no-pager | grep -q "Main process exited"
}

if install "/opt/littlebows/releases/$sha" "$python"; then
  echo "$sha" > "$app/DEPLOYED"
  chown littlebows:littlebows "$app/DEPLOYED"
  ls -1dt /opt/littlebows/releases/*/ | tail -n +6 | xargs -r rm -rf
  (ls -1dt /opt/littlebows/backups/app-*/ 2>/dev/null || true) | tail -n +11 | xargs -r rm -rf
  (ls -1t /opt/littlebows/backups/app-*.db 2>/dev/null | grep -v '\.failed\.db$' || true) | tail -n +11 | xargs -r rm -f
  echo "Python: $("$app/.venv/bin/python" -V)"
  echo "Live: $sha. Backup: $backup (+ .db)"
  if [[ $(health) == *'"stars": false'* ]]; then
    echo "WARNING: the Stars bot does not listen yet, Stars cannot be paid now. The bot keeps trying." >&2
  fi
else
  echo "The bot did not come up on $sha; restoring $backup" >&2
  journalctl -u littlebows -n 40 --no-pager >&2 || true
  # The old code cannot start on a database the new code migrated ("Can't locate revision"):
  # with the bot stopped, put the database back if its migration revision or schema changed (the
  # failed one is kept as $backup.failed.db).
  systemctl stop littlebows || true
  "$app/.venv/bin/python" "/opt/littlebows/releases/$sha/scripts/db_rollback.py" \
    "$app/data/bot.db" "$backup.db" >&2 \
    || echo "THE DATABASE ROLLBACK FAILED: $app/data/bot.db may not suit the old code, its backup is $backup.db" >&2
  install "$backup" "$was" || true
  exit 1
fi
REMOTE

# Only reached when the bot came up (a failed deploy exits above). The Bot API server is a side
# job: its failure is reported, never a failed deploy.
bash "$(dirname "$0")/deploy_bot_api.sh" "$sha" \
  || echo "Telegram Bot API server: not updated (the bot itself is live)" >&2
