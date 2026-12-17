#!/usr/bin/env bash
# Pulls new commits of the checked-out branch and rebuilds only if something changed.
# If the build fails, the running containers stay as they are.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>/tmp/dopamin-update.lock
flock -n 9 || exit 0   # another update is still running
git fetch -q origin
if [ "$(git rev-parse HEAD)" != "$(git rev-parse '@{u}')" ]; then
  echo "$(date -Is) updating to $(git rev-parse --short '@{u}')"
  git merge -q --ff-only '@{u}'
  docker compose up -d --build
  # Free disk space: old image layers and build cache older than 2 days. Never touches volumes (the worlds).
  docker image prune -f > /dev/null || true
  docker builder prune -f --filter "until=48h" > /dev/null || true
  echo "$(date -Is) done"
fi
