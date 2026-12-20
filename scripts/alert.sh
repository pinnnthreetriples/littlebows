#!/usr/bin/env bash
# Sends one message to the owner in Telegram from a GitHub workflow (uptime.yml, audit.yml).
# Usage: bash scripts/alert.sh "text"
# The bot that sends it is a notifier of its own (not the shop bot: its token never goes to GitHub),
# set by the owner in the repository's secrets ALERT_BOT_TOKEN and ALERT_CHAT_ID. Without them nothing is
# sent and the step stays green: a red workflow still mails the owner (GitHub's own notification).
set -euo pipefail
text=${1:?text}
if [ -z "${ALERT_BOT_TOKEN:-}" ] || [ -z "${ALERT_CHAT_ID:-}" ]; then
  echo "::warning::ALERT_BOT_TOKEN / ALERT_CHAT_ID are not set: no Telegram message (${text%%$'\n'*})"
  exit 0
fi
# the token is in the address, so curl prints no command line and GitHub masks the secret in any output
curl -fsS --max-time 20 --retry 3 --retry-all-errors -o /dev/null \
  --data-urlencode "chat_id=${ALERT_CHAT_ID}" \
  --data-urlencode "text=${text}" \
  --data-urlencode "disable_web_page_preview=true" \
  "https://api.telegram.org/bot${ALERT_BOT_TOKEN}/sendMessage"
echo "sent to Telegram"
