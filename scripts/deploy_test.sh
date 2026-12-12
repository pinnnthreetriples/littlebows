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
git -c core.autocrlf=false archive --format=tar "$sha" \
  | ssh_ "rm -rf $ROOT/releases/$sha && mkdir -p $ROOT/releases/$sha && tar xf - -C $ROOT/releases/$sha"
# The stand carries only the NEW Mini App: the old page's files are dropped and the address of
# the Mini App opens the new home screen (query and Telegram's #tgWebAppData are passed on).
if git rev-parse -q --verify "$PROTO:prototypes/minigames" >/dev/null; then
  static=$ROOT/releases/$sha/src/shop_bot/webapp/static
  # Only what a player's phone loads: reports, old design drafts, sound demos and the design
  # system's own tools stay in git.
  m=prototypes/minigames
  # Its files are cached for hours, so every version lives at its own address.
  ver=$(git rev-parse --short "$PROTO")
  skip=(report redesign snd-demo/snd snd-demo/samples.js 'snd-demo/*.html' 'snd-demo/premium/*.md'
    'ds/styleguide*' ds/check.py ds/README.md plan/index.html plan/dice.jpg plan/dice_compare.jpg
    plan/dice_now.jpg plan/mines.jpg plan/wheel.jpg plan/wheel_sq.jpg)
  git -c core.autocrlf=false archive --format=tar.gz "$PROTO" "$m" "${skip[@]/#/:(exclude,glob)$m/}" \
    | ssh_ "rm -rf $static && mkdir -p $static/proto/$ver && tar xzf - --strip-components=2 -C $static/proto/$ver"
  home="location.replace(\"proto/$ver/shell/v3.html?secret=1\" + location.hash);"
  printf '<!doctype html>\n<meta charset="utf-8">\n<title>LittleBows</title>\n<script>%s</script>\n' "$home" \
    | ssh_ "cat > $static/index.html"
  echo "New Mini App: $(git rev-parse --short "$PROTO") at $URL/"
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
