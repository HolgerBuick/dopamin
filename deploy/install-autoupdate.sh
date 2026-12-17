#!/usr/bin/env bash
# One-time setup on the server: check for new versions every 5 minutes.
# Shared machine (only the game service): SERVICES=game bash deploy/install-autoupdate.sh
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
chmod +x "$DIR/deploy/update.sh"
( crontab -l 2>/dev/null | grep -v dopamin-update || true; echo "*/5 * * * * SERVICES=\"${SERVICES:-}\" $DIR/deploy/update.sh >> /var/log/dopamin-update.log 2>&1 # dopamin-update" ) | crontab -
echo "Auto-update installed. Log: /var/log/dopamin-update.log"
