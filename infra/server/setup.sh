#!/usr/bin/env bash
# One-shot setup of the Aldgate server on Ubuntu 22.04/24.04 (ARM or x86).
# Runs: 4 Fiber testnet nodes (hub, ani, budi, citra), the coordinator with
# JIT inbound, platform fees and the judge room, and Caddy for HTTPS on
# <public-ip>.sslip.io (free name, free Let's Encrypt certificate).
#
#   sudo bash setup.sh                 # first run
#   sudo bash setup.sh                 # safe to run again
#
# Node key stores are copied from the laptop into /opt/aldgate/infra/nodes
# before the nodes start (see infra/server/README.md).
set -euo pipefail

FNN_VERSION="${FNN_VERSION:-v0.10.1}"
APP=/opt/aldgate
USER_NAME=aldgate
ARCH="$(uname -m)"
case "$ARCH" in
  aarch64|arm64) FNN_ARCH=aarch64-linux-portable ;;
  x86_64) FNN_ARCH=x86_64-linux-portable ;;
  *) echo "Unsupported arch $ARCH"; exit 1 ;;
esac
PUBLIC_IP="${PUBLIC_IP:-$(curl -fsS https://api.ipify.org)}"
HOST="${HOST:-${PUBLIC_IP//./-}.sslip.io}"
echo "Public IP $PUBLIC_IP, host $HOST, arch $ARCH"

# packages
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg iptables-persistent debian-keyring debian-archive-keyring apt-transport-https
if ! command -v node >/dev/null || ! node -v | grep -q '^v2[2-9]'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
corepack enable
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

# firewall: Oracle images reject everything but SSH by default
for p in 80 443 8228 8238 8248 8258; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save

# app user and code
id "$USER_NAME" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$USER_NAME"
# The checkout is owned by the aldgate user; let root pull it too.
git config --global --get-all safe.directory | grep -qx "$APP" || git config --global --add safe.directory "$APP"
if [ ! -d "$APP/.git" ]; then git clone https://github.com/angelraph/aldgate.git "$APP"; else git -C "$APP" pull --ff-only; fi
chown -R "$USER_NAME:$USER_NAME" "$APP"
sudo -u "$USER_NAME" bash -c "cd $APP && corepack pnpm install --frozen-lockfile"

# Fiber binary
BIN="$APP/infra/bin/$FNN_VERSION"
if [ ! -x "$BIN/fnn" ]; then
  mkdir -p "$BIN"
  curl -fsSL "https://github.com/nervosnetwork/fiber/releases/download/$FNN_VERSION/fnn_$FNN_VERSION-$FNN_ARCH.tar.gz" | tar -xz -C "$BIN"
  find "$BIN" -name fnn -type f -exec mv {} "$BIN/fnn" \; 2>/dev/null || true
  chmod +x "$BIN/fnn"
fi
"$BIN/fnn" --version || true

# node configs: listen publicly on the P2P port, RPC stays on localhost
declare -A P2P=([hub]=8228 [ani]=8238 [budi]=8248 [citra]=8258)
for n in hub ani budi citra; do
  cfg="$APP/infra/nodes/$n/config.yml"
  if [ ! -f "$cfg" ]; then echo "Missing $cfg: copy the node folders from the laptop first"; exit 1; fi
  sed -i "s#listening_addr: \"/ip4/127.0.0.1/tcp/${P2P[$n]}\"#listening_addr: \"/ip4/0.0.0.0/tcp/${P2P[$n]}\"#" "$cfg"
  if ! grep -q "/ip4/$PUBLIC_IP/tcp/${P2P[$n]}" "$cfg"; then
    sed -i "s#^  announced_addrs:#  announced_addrs:\n    - \"/ip4/$PUBLIC_IP/tcp/${P2P[$n]}\"#" "$cfg"
  fi
done
chown -R "$USER_NAME:$USER_NAME" "$APP/infra"

# secrets (generated once, kept on the server)
ENV=/etc/aldgate.env
if [ ! -f "$ENV" ]; then
  cat > "$ENV" <<EOF
COORDINATOR_SECRET=$(openssl rand -hex 32)
ATTESTOR_SECRET=$(openssl rand -hex 32)
EOF
  chmod 600 "$ENV"
fi
cat > /etc/aldgate-public.env <<EOF
HUB_RPC_URL=http://127.0.0.1:8227
ASSET=${ASSET:-ckb}
PORT=8787
HOST=127.0.0.1
DATA_DIR=$APP/data
WEB_ORIGIN=https://aldgate-five.vercel.app,https://aldgate-mainnet.vercel.app,http://localhost:3000,http://localhost:3007,http://127.0.0.1:3007
PLATFORM_FEES=on
JIT_INBOUND=on
DEMO_NODES={"bots":[{"name":"citra","rpcUrl":"http://127.0.0.1:8257"},{"name":"ani","rpcUrl":"http://127.0.0.1:8237"},{"name":"budi","rpcUrl":"http://127.0.0.1:8247"}],"judge":{"name":"hub","rpcUrl":"http://127.0.0.1:8227"}}
EOF

# services
cat > /etc/systemd/system/aldgate-node@.service <<EOF
[Unit]
Description=Aldgate Fiber node %i
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
WorkingDirectory=$APP/infra/nodes/%i
Environment=FIBER_SECRET_KEY_PASSWORD=aldgate-testnet-%i
Environment=RUST_LOG=info
ExecStart=$BIN/fnn -c config.yml -d .
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/aldgate-coordinator.service <<EOF
[Unit]
Description=Aldgate coordinator
After=aldgate-node@hub.service
Wants=aldgate-node@hub.service

[Service]
User=$USER_NAME
WorkingDirectory=$APP/apps/coordinator
EnvironmentFile=/etc/aldgate-public.env
EnvironmentFile=$ENV
ExecStart=$APP/apps/coordinator/node_modules/.bin/tsx src/server.ts
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# ws.<host> lets browser wallets reach the hub over secure websockets: fnn
# answers websocket upgrades on its P2P port, Caddy adds the TLS.
cat > /etc/caddy/Caddyfile <<EOF
$HOST {
  encode zstd gzip
  reverse_proxy 127.0.0.1:8787
}
ws.$HOST {
  reverse_proxy 127.0.0.1:8228
}
EOF
# keep the mainnet routes when the mainnet stack is installed (see mainnet.sh)
if [ -d "$APP/infra/nodes/mainnet-hub" ]; then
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

# backups: every 30 minutes, tar the node folders (keys, store, config) into
# /root/backups and keep the last 48 (one day). Logs and lock files are skipped.
# If /root/.hf-token exists (put there by hand, chmod 600), the newest backup is
# also uploaded to the private HF dataset angelraph/aldgate-state.
mkdir -p /root/backups
chmod 700 /root/backups
cat > /usr/local/bin/aldgate-backup <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
NODES=/opt/aldgate/infra/nodes
DEST=/root/backups
KEEP=48
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$DEST/nodes-$stamp.tar.gz"
tar -czf "$out.part" -C "$NODES" \
  --exclude='node.log' --exclude='*.log' --exclude='LOCK' --exclude='LOG' --exclude='LOG.old*' \
  --warning=no-file-changed --warning=no-file-removed \
  hub ani budi citra || [ $? -eq 1 ]
mv "$out.part" "$out"
chmod 600 "$out"
ls -1t "$DEST"/nodes-*.tar.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "backup $out ($(du -h "$out" | cut -f1))"
if [ -s /root/.hf-token ] && [ -x /opt/aldgate-hf/bin/hf ]; then
  HF_TOKEN="$(tr -d '[:space:]' < /root/.hf-token)" timeout 600 /opt/aldgate-hf/bin/hf upload \
    angelraph/aldgate-state "$out" latest/nodes.tar.gz --repo-type dataset \
    --commit-message "backup $stamp" >/dev/null \
    && echo "uploaded to HF" || echo "HF upload failed"
fi
EOF
chmod 755 /usr/local/bin/aldgate-backup
# The HF client is installed only once someone has put a token on the server.
if [ -s /root/.hf-token ] && [ ! -x /opt/aldgate-hf/bin/hf ]; then
  apt-get install -y python3-venv
  python3 -m venv /opt/aldgate-hf
  /opt/aldgate-hf/bin/pip install -q "huggingface_hub>=0.30"
fi

cat > /etc/systemd/system/aldgate-backup.service <<EOF
[Unit]
Description=Aldgate node state backup

[Service]
Type=oneshot
Nice=10
IOSchedulingClass=idle
ExecStart=/usr/local/bin/aldgate-backup
EOF

cat > /etc/systemd/system/aldgate-backup.timer <<EOF
[Unit]
Description=Back up Aldgate node state every 30 minutes

[Timer]
OnCalendar=*:00/30
Persistent=true
RandomizedDelaySec=60

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now aldgate-backup.timer
for n in hub ani budi citra; do systemctl enable --now "aldgate-node@$n"; done
sleep 8

# The hub's peer id, so the coordinator can tell browser wallets where to connect.
PEER_ID=$(curl -fsS -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' http://127.0.0.1:8227 | grep -o 'p2p/Qm[1-9A-HJ-NP-Za-km-z]*' | head -1 | cut -d/ -f2 || true)
sed -i '/^HUB_WSS=/d' /etc/aldgate-public.env
if [ -n "$PEER_ID" ]; then echo "HUB_WSS=/dns4/ws.$HOST/tcp/443/wss/p2p/$PEER_ID" >> /etc/aldgate-public.env; fi

systemctl enable aldgate-coordinator
systemctl restart aldgate-coordinator
systemctl reload caddy || systemctl restart caddy

echo
echo "Done. API: https://$HOST  (health: https://$HOST/health)"
echo "Set NEXT_PUBLIC_API_URL=https://$HOST on Vercel and redeploy the site."
