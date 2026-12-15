#!/bin/bash
# Update the server to the latest main and restart both coordinators.
# Run as root on the server: bash /opt/aldgate/infra/server/deploy.sh
# Any failing step stops the script and prints why (nothing runs silently).
set -euo pipefail
APP=/opt/aldgate
trap 'echo "deploy failed at line $LINENO" >&2' ERR
git config --global --get-all safe.directory | grep -qx "$APP" || git config --global --add safe.directory "$APP"
git -C "$APP" pull -q --ff-only
# CI=true lets pnpm rebuild node_modules without asking for a terminal.
cd "$APP" && CI=true pnpm install --frozen-lockfile --reporter=append-only 2>&1 | grep -Ev '^(Progress|Packages:|\s*$)' | tail -5
chown -R aldgate:aldgate "$APP"

check() {
  local unit=$1 port=$2
  systemctl restart "$unit"
  for i in $(seq 1 40); do
    if curl -fs "http://127.0.0.1:$port/health" >/dev/null; then
      echo "$unit ok"
      return 0
    fi
    sleep 1
  done
  echo "$unit did not come back; last log lines:" >&2
  journalctl -u "$unit" -n 30 --no-pager >&2
  return 1
}

check aldgate-coordinator 8787
if systemctl list-unit-files aldgate-mainnet-coordinator.service >/dev/null 2>&1 && systemctl is-enabled aldgate-mainnet-coordinator >/dev/null 2>&1; then
  check aldgate-mainnet-coordinator 8788
fi
echo "deployed $(git -C "$APP" log --oneline -1)"
