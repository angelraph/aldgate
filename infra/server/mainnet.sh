#!/bin/bash
# Mainnet stack, next to the testnet one and separate from it:
#   aldgate-mainnet-hub          fnn on mainnet, P2P 9228 (public), RPC 127.0.0.1:9227
#   aldgate-mainnet-coordinator  ALDGATE_CHAIN=mainnet on 127.0.0.1:8788
#   Caddy: mainnet.<host> -> 8788, ws-mainnet.<host> -> 9228 (browser wallets)
#
# Safe to run again. The node key is made here once and never printed. The
# hub only holds what you send to its funding address (shown at the end); close
# its channels with infra/server/mainnet-withdraw.sh to get everything back.
#
# Run as root: bash /opt/aldgate/infra/server/mainnet.sh
set -euo pipefail
APP=/opt/aldgate
USER_NAME=aldgate
FNN_VERSION=${FNN_VERSION:-v0.10.1}
BIN="$APP/infra/bin/$FNN_VERSION"
PUBLIC_IP=$(curl -fs4 https://api.ipify.org)
HOST="${PUBLIC_IP//./-}.sslip.io"
NODE="$APP/infra/nodes/mainnet-hub"

# 1. node folder from the official mainnet config
if [ ! -f "$NODE/config.yml" ]; then
  mkdir -p "$NODE/ckb"
  cp "$APP/infra/bin/$FNN_VERSION/config/mainnet/config.yml" "$NODE/config.yml"
  sed -i 's#listening_addr: "/ip4/0.0.0.0/tcp/8228"#listening_addr: "/ip4/0.0.0.0/tcp/9228"#' "$NODE/config.yml"
  sed -i 's#listening_addr: "127.0.0.1:8227"#listening_addr: "127.0.0.1:9227"#' "$NODE/config.yml"
  sed -i 's#rpc_url: "http://127.0.0.1:8114/"#rpc_url: "https://mainnet.ckbapp.dev/"#' "$NODE/config.yml"
  sed -i "s#^  announced_addrs:#  announced_addrs:\n    - \"/ip4/$PUBLIC_IP/tcp/9228\"#" "$NODE/config.yml"
fi
# The hub adds this much to every channel a member opens. About 99 CKB of it is
# reserve, so 130 leaves ~30 CKB to forward a pot to that member (JIT is off here).
if ! grep -q "auto_accept_channel_ckb_funding_amount" "$NODE/config.yml"; then
  sed -i 's/^  chain: mainnet$/  chain: mainnet\n  auto_accept_channel_ckb_funding_amount: 13000000000/' "$NODE/config.yml"
fi
# A wallet's 150 CKB channel reaches the hub as ~50 CKB once its reserve is taken
# out, below fnn's default 100 CKB minimum, so accept from 40.
if ! grep -q "open_channel_auto_accept_min_ckb_funding_amount" "$NODE/config.yml"; then
  sed -i 's/^  chain: mainnet$/  chain: mainnet\n  open_channel_auto_accept_min_ckb_funding_amount: 4000000000/' "$NODE/config.yml"
fi
if [ ! -f "$NODE/ckb/key" ]; then
  (umask 077; openssl rand -hex 32 > "$NODE/ckb/key")
fi
chown -R "$USER_NAME:$USER_NAME" "$NODE"
chmod 700 "$NODE/ckb"

# 2. secrets: a random key password and coordinator secrets, kept on the server
ENV=/etc/aldgate-mainnet.env
if [ ! -f "$ENV" ]; then
  (umask 077; cat > "$ENV" <<EOF
FIBER_SECRET_KEY_PASSWORD=$(openssl rand -hex 24)
COORDINATOR_SECRET=$(openssl rand -hex 32)
ATTESTOR_SECRET=$(openssl rand -hex 32)
EOF
)
fi

# 3. services
cat > /etc/systemd/system/aldgate-mainnet-hub.service <<EOF
[Unit]
Description=Aldgate Fiber hub (mainnet)
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
WorkingDirectory=$NODE
EnvironmentFile=$ENV
Environment=RUST_LOG=info
ExecStart=$BIN/fnn -c config.yml -d .
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/aldgate-mainnet-public.env <<EOF
ALDGATE_CHAIN=mainnet
HUB_RPC_URL=http://127.0.0.1:9227
ASSET=${MAINNET_ASSET:-ckb}
PORT=8788
HOST=127.0.0.1
DATA_DIR=$APP/data-mainnet
WEB_ORIGIN=https://aldgate-five.vercel.app,https://aldgate-mainnet.vercel.app,http://localhost:3000,http://localhost:3007,http://127.0.0.1:3007
PLATFORM_FEES=off
JIT_INBOUND=off
EOF

cat > /etc/systemd/system/aldgate-mainnet-coordinator.service <<EOF
[Unit]
Description=Aldgate coordinator (mainnet)
After=aldgate-mainnet-hub.service
Wants=aldgate-mainnet-hub.service

[Service]
User=$USER_NAME
WorkingDirectory=$APP/apps/coordinator
EnvironmentFile=/etc/aldgate-mainnet-public.env
EnvironmentFile=$ENV
ExecStart=$APP/apps/coordinator/node_modules/.bin/tsx src/server.ts
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# 4. public routes (added once; setup.sh re-adds them when it rewrites Caddy)
if ! grep -q "mainnet.$HOST" /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<EOF
mainnet.$HOST {
  encode zstd gzip
  reverse_proxy 127.0.0.1:8788
}
ws-mainnet.$HOST {
  reverse_proxy 127.0.0.1:9228
}
EOF
fi
iptables -C INPUT -p tcp --dport 9228 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport 9228 -j ACCEPT

mkdir -p "$APP/data-mainnet" && chown "$USER_NAME:$USER_NAME" "$APP/data-mainnet"
systemctl daemon-reload
systemctl enable --now aldgate-mainnet-hub
systemctl reload caddy || systemctl restart caddy

# 5. once the hub answers, tell the coordinator its wss address and start it
for i in $(seq 1 60); do
  INFO=$(curl -s -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' http://127.0.0.1:9227 || true)
  echo "$INFO" | grep -q '"pubkey"' && break
  sleep 2
done
PEER=$(echo "$INFO" | grep -oE '/p2p/Qm[1-9A-HJ-NP-Za-km-z]+' | head -1 | cut -d/ -f3)
sed -i '/^HUB_WSS=/d' /etc/aldgate-mainnet-public.env
echo "HUB_WSS=/dns4/ws-mainnet.$HOST/tcp/443/wss/p2p/$PEER" >> /etc/aldgate-mainnet-public.env
systemctl enable aldgate-mainnet-coordinator
systemctl restart aldgate-mainnet-coordinator

ARGS=$(echo "$INFO" | grep -oE '"default_funding_lock_script":\{[^}]*\}' | grep -oE '"args":"0x[0-9a-f]+"' | cut -d'"' -f4)
echo "mainnet hub peer id: $PEER"
echo "mainnet hub funding lock args: $ARGS"
echo "mainnet API: https://mainnet.$HOST"
