#!/usr/bin/env bash
# Puts any commit on the TEST stand of the VPS: a second copy of the bot beside production, with
# its own folder, database, service and test bot. It never writes inside /opt/littlebows.
#
#   bash scripts/deploy_test.sh [ref]        ref: a branch, tag or commit; default HEAD
#
# The first run also creates the stand. It needs the test bot's token in a file outside the
# repository (LB_TEST_TOKEN_FILE, default ~/.littlebows-test-token); the token goes straight into
# the stand's .env on the server and is asked for only while that file does not exist.
# The stand serves the NEW Mini App only (prototypes/minigames of LB_TEST_PROTO); the old page's
# files are not put there.
set -euo pipefail

HOST="${SHOPBOT_HOST:-root@144.31.102.56}"
KEY="${SHOPBOT_KEY:-}"
URL="${LB_TEST_URL:-https://games-test.noxxshop.com}"
PROTO="${LB_TEST_PROTO:-origin/feature/minigames-prototype}"
TOKEN_FILE="${LB_TEST_TOKEN_FILE:-$HOME/.littlebows-test-token}"
ROOT=/opt/littlebows-test
ssh_() { ssh -o BatchMode=yes ${KEY:+-i "$KEY"} "$HOST" "$@"; }

sha=$(git rev-parse "${1:-HEAD}^{commit}")

if ! ssh_ "test -f $ROOT/app/.env"; then
  [ -s "$TOKEN_FILE" ] || { echo "No test bot token: put it into $TOKEN_FILE" >&2; exit 1; }
  echo "Creating the test stand in $ROOT"
  # The token travels on stdin, so it is never an argument of a process.
  tr -d '\r\n' < "$TOKEN_FILE" | ssh_ "set -eu; umask 077
    mkdir -p $ROOT/app/data $ROOT/releases
    { printf 'BOT_TOKEN='; cat; echo
      grep -E '^(ADMIN_IDS|TIMEZONE)=' /opt/littlebows/app/.env
      echo 'WEBAPP_URL=$URL'; echo WEBAPP_PORT=8082; echo AUTO_TRANSLATE=0
    } > $ROOT/app/.env
    chown -R littlebows:littlebows $ROOT"
fi

echo "Test stand: $sha"
# Only what changed travels: the server keeps a git copy of what the stand runs ($ROOT/repo.git) and
# gets the difference. Each tree is pushed as a commit on top of the one the server already has, so
# git sends only the new files; the project's own history never travels.
ssh_ "test -d $ROOT/repo.git || git init -q --bare $ROOT/repo.git"
send() { # send <ref> <tree-ish>: the tree arrives on the server under that ref
  local tree old c
  tree=$(git rev-parse "$(git rev-parse "$2")^{tree}")
  old=$(ssh_ "git --git-dir=$ROOT/repo.git rev-parse -q --verify $1 || true")
  # what the server has is known here too (kept under the same ref): build on it, or skip if equal
  if [ -n "$old" ] && git cat-file -e "$old^{commit}" 2>/dev/null; then
    [ "$(git rev-parse "$old^{tree}")" = "$tree" ] && return 0
    c=$(git commit-tree -p "$old" -m stand "$tree")
  else
    c=$(git commit-tree -m stand "$tree")
  fi
  GIT_SSH_COMMAND="ssh -o BatchMode=yes ${KEY:+-i $KEY}" git push -q --force "ssh://$HOST$ROOT/repo.git" "$c:$1"
  git update-ref "$1" "$c"
}
send refs/stand/app "$sha"
ssh_ "rm -rf $ROOT/releases/$sha && mkdir -p $ROOT/releases/$sha \
  && git --git-dir=$ROOT/repo.git archive refs/stand/app | tar xf - -C $ROOT/releases/$sha"
# The stand carries only the NEW Mini App: the old page's files are dropped and the address of
# the Mini App opens the new home screen (query and Telegram's #tgWebAppData are passed on).
if git rev-parse -q --verify "$PROTO:prototypes/minigames" >/dev/null; then
  static=$ROOT/releases/$sha/src/shop_bot/webapp/static
  # Only what a player's phone loads: reports, old design drafts, sound demos and the design
  # system's own tools stay in git.
  # Its files are cached for hours, so every version lives at its own address.
  # A built game keeps its pictures in shared/<hash of their content>/ and asks for them as /shared/<hash>/...: that folder is lifted to
  # the site's root, so its address survives a release and a phone that has the pictures does not fetch them again.
  ver=$(git rev-parse --short "$PROTO")
  skip="report redesign _tools .prettierignore .prettierrc.json snd-demo/snd snd-demo/samples.js snd-demo/*.html snd-demo/premium/*.md
    ds/styleguide* ds/check.py ds/README.md plan/index.html plan/dice.jpg plan/dice_compare.jpg
    plan/dice_now.jpg plan/mines.jpg plan/wheel.jpg plan/wheel_sq.jpg"
  send refs/stand/proto "$PROTO:prototypes/minigames"
  ssh_ "set -f; rm -rf $static && mkdir -p $static/proto/$ver \
    && git --git-dir=$ROOT/repo.git archive refs/stand/proto . \$(printf ' :(exclude,glob)%s' $(echo $skip)) \
    | tar xf - -C $static/proto/$ver \
    && if [ -d $static/proto/$ver/shared ]; then mv $static/proto/$ver/shared $static/shared; fi"
  # What the stand's address (and so the test bot's menu button) opens: the PixiJS version (next/) when the tree
  # carries it, else the older game. LB_TEST_HOME=old opens the older game again. Both stay reachable:
  # /next/index.html and /old/index.html always lead to their own game, whichever the address opens.
  old_home="location.replace(\"proto/$ver/shell/v3.html?secret=1\" + location.hash);"
  next_home="location.replace(\"proto/$ver/next/index.html\" + location.search + location.hash);"
  page() { printf '<!doctype html>\n<meta charset="utf-8">\n<title>LittleBows</title>\n<script>%s</script>\n' "$1"; }
  home=$old_home which=old
  if git rev-parse -q --verify "$PROTO:prototypes/minigames/next/index.html" >/dev/null; then
    page "${next_home//proto\//../proto/}" | ssh_ "mkdir -p $static/next && cat > $static/next/index.html"
    [ "${LB_TEST_HOME:-next}" = old ] || { home=$next_home which=next; }
  fi
  page "${old_home//proto\//../proto/}" | ssh_ "mkdir -p $static/old && cat > $static/old/index.html"
  page "$home" | ssh_ "cat > $static/index.html"
  echo "New Mini App: $(git rev-parse --short "$PROTO") at $URL/ (opens the $which game; $URL/old/index.html and $URL/next/index.html stay)"
fi

ssh_ bash -s -- "$sha" "$ROOT" "$URL" <<'REMOTE'
set -euo pipefail
sha=$1 root=$2 url=$3
app=$root/app unit=littlebows-test

# The same unit as production, pointed at the stand; less memory, so it cannot starve production.
sed -e "s#/opt/littlebows#$root#g" -e "s#^Description=.*#Description=LittleBows TEST stand#" \
  -e "s#^MemoryMax=.*#MemoryMax=400M#" /etc/systemd/system/littlebows.service \
  > /etc/systemd/system/$unit.service
systemctl daemon-reload
systemctl enable -q $unit

rsync -a --delete --exclude=/.env --exclude=/data/ --exclude=/.venv/ --exclude=/DEPLOYED \
  --exclude=__pycache__/ "$root/releases/$sha/" "$app/"
chown -R littlebows:littlebows "$app"
(cd "$app" && runuser -u littlebows -- env HOME=$root \
  /usr/local/bin/uv sync --frozen --no-dev --inexact -q)
since=$(date "+%Y-%m-%d %H:%M:%S")
systemctl restart $unit
sleep 20
if ! systemctl is-active -q $unit \
  || journalctl -u $unit --since "$since" --no-pager | grep -q "Main process exited"; then
  echo "The test bot did not come up on $sha" >&2
  journalctl -u $unit -n 40 --no-pager >&2 || true
  exit 1
fi
echo "$sha" > "$app/DEPLOYED"
ls -1dt "$root"/releases/*/ | tail -n +4 | xargs -r rm -rf

# The test bot's menu button opens the new Mini App, when the stand carries it.
if [ -d "$app/src/shop_bot/webapp/static/proto" ]; then
  "$app/.venv/bin/python" - "$app/.env" "$url/" <<'PY'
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
fi
echo "Test stand is up on $sha. Logs: journalctl -u $unit"
REMOTE
