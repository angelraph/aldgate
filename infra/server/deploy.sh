#!/bin/bash
# Update the server to the latest main and restart the coordinator.
# Run as root on the server: bash /opt/aldgate/infra/server/deploy.sh
set -euo pipefail
APP=/opt/aldgate
git config --global --get-all safe.directory | grep -qx "$APP" || git config --global --add safe.directory "$APP"
git -C "$APP" pull -q --ff-only
cd "$APP" && pnpm install --frozen-lockfile --silent
chown -R aldgate:aldgate "$APP"
systemctl restart aldgate-coordinator
for i in $(seq 1 30); do
  if curl -fs http://127.0.0.1:8787/health >/dev/null; then
    echo "deployed $(git -C "$APP" log --oneline -1)"
    exit 0
  fi
  sleep 1
done
echo "coordinator did not come back; last log lines:" >&2
journalctl -u aldgate-coordinator -n 30 --no-pager >&2
exit 1
