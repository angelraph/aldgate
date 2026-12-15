#!/usr/bin/env bash
# Boot the Aldgate server inside the Space: restore state, start the four
# Fiber nodes and the coordinator, keep backing up, save cleanly on stop.
set -uo pipefail

STATE="$HOME/state"
APP="$HOME/app"
PERSIST="python3 $HOME/persist.py"
mkdir -p "$STATE"

$PERSIST restore || echo "[start] no saved state restored"

if [ ! -f "$STATE/secrets.env" ]; then
  { echo "COORDINATOR_SECRET=$(openssl rand -hex 32)"; echo "ATTESTOR_SECRET=$(openssl rand -hex 32)"; } > "$STATE/secrets.env"
  chmod 600 "$STATE/secrets.env"
fi
set -a; . "$STATE/secrets.env"; set +a

declare -A RPC=([hub]=8227 [ani]=8237 [budi]=8247 [citra]=8257)
PIDS=()

run_node() {
  local n="$1" d="$STATE/nodes/$1"
  cd "$d" || return
  while true; do
    FIBER_SECRET_KEY_PASSWORD="aldgate-testnet-$n" RUST_LOG=info fnn -c config.yml -d . >> "$d/node.log" 2>&1
    echo "[start] node $n exited ($?), restarting in 5 s"
    [ -f "$STATE/.stopping" ] && return
    sleep 5
  done
}

for n in hub ani budi citra; do
  if [ -f "$STATE/nodes/$n/config.yml" ]; then
    run_node "$n" & PIDS+=($!)
    echo "[start] node $n started"
  else
    echo "[start] node $n missing from state, skipped"
  fi
done

rpc_ok() {
  curl -fsS -m 3 -H 'content-type: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' "http://127.0.0.1:$1" >/dev/null 2>&1
}
if [ -f "$STATE/nodes/hub/config.yml" ]; then
  for i in $(seq 1 60); do rpc_ok 8227 && break; sleep 2; done
  rpc_ok 8227 && echo "[start] hub RPC is up" || echo "[start] hub RPC not up yet, starting coordinator anyway"
else
  echo "[start] no hub node, starting coordinator without nodes"
fi

run_coordinator() {
  cd "$APP/apps/coordinator" || return
  while true; do
    PORT="${PORT:-7860}" HOST=0.0.0.0 DATA_DIR="$STATE/coordinator" \
    HUB_RPC_URL="http://127.0.0.1:8227" ASSET="${ASSET:-ckb}" \
    WEB_ORIGIN="${WEB_ORIGIN:-https://aldgate-five.vercel.app,http://localhost:3000,http://localhost:3100}" \
    PLATFORM_FEES=on JIT_INBOUND=on \
    DEMO_NODES='{"bots":[{"name":"citra","rpcUrl":"http://127.0.0.1:8257"},{"name":"ani","rpcUrl":"http://127.0.0.1:8237"},{"name":"budi","rpcUrl":"http://127.0.0.1:8247"}],"judge":{"name":"hub","rpcUrl":"http://127.0.0.1:8227"}}' \
      ./node_modules/.bin/tsx src/server.ts
    echo "[start] coordinator exited ($?), restarting in 3 s"
    [ -f "$STATE/.stopping" ] && return
    sleep 3
  done
}
run_coordinator & PIDS+=($!)

( while sleep "${BACKUP_EVERY:-300}"; do $PERSIST backup || true; done ) & BACKUP=$!

stop() {
  echo "[start] stopping: saving state"
  touch "$STATE/.stopping"
  kill "$BACKUP" 2>/dev/null
  pkill -TERM -f "tsx src/server.ts" 2>/dev/null
  pkill -TERM -x fnn 2>/dev/null
  # Hosts give about 30 s after SIGTERM; leave most of it for the upload.
  for i in $(seq 1 8); do pgrep -x fnn >/dev/null || break; sleep 1; done
  pkill -KILL -x fnn 2>/dev/null
  rm -f "$STATE/.stopping"
  $PERSIST backup --final || true
  exit 0
}
trap stop TERM INT

wait
