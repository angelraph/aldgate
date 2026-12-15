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

# ---- packages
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

# ---- firewall: Oracle images reject everything but SSH by default
for p in 80 443 8228 8238 8248 8258; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save

# ---- app user and code
id "$USER_NAME" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$USER_NAME"
if [ ! -d "$APP/.git" ]; then git clone https://github.com/angelraph/aldgate.git "$APP"; else git -C "$APP" pull --ff-only; fi
chown -R "$USER_NAME:$USER_NAME" "$APP"
sudo -u "$USER_NAME" bash -c "cd $APP && corepack pnpm install --frozen-lockfile"

# ---- Fiber binary
BIN="$APP/infra/bin/$FNN_VERSION"
if [ ! -x "$BIN/fnn" ]; then
  mkdir -p "$BIN"
  curl -fsSL "https://github.com/nervosnetwork/fiber/releases/download/$FNN_VERSION/fnn_$FNN_VERSION-$FNN_ARCH.tar.gz" | tar -xz -C "$BIN"
  find "$BIN" -name fnn -type f -exec mv {} "$BIN/fnn" \; 2>/dev/null || true
  chmod +x "$BIN/fnn"
fi
"$BIN/fnn" --version || true

# ---- node configs: listen publicly on the P2P port, RPC stays on localhost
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

# ---- secrets (generated once, kept on the server)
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
WEB_ORIGIN=https://aldgate-five.vercel.app,http://localhost:3000
PLATFORM_FEES=on
JIT_INBOUND=on
DEMO_NODES={"bots":[{"name":"citra","rpcUrl":"http://127.0.0.1:8257"},{"name":"ani","rpcUrl":"http://127.0.0.1:8237"},{"name":"budi","rpcUrl":"http://127.0.0.1:8247"}],"judge":{"name":"hub","rpcUrl":"http://127.0.0.1:8227"}}
EOF

# ---- services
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
ExecStart=$APP/node_modules/.bin/tsx src/server.ts
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
[ -x "$APP/node_modules/.bin/tsx" ] || sed -i "s#ExecStart=.*tsx src/server.ts#ExecStart=/usr/bin/env corepack pnpm exec tsx src/server.ts#" /etc/systemd/system/aldgate-coordinator.service

cat > /etc/caddy/Caddyfile <<EOF
$HOST {
  encode gzip
  reverse_proxy 127.0.0.1:8787
}
EOF

systemctl daemon-reload
for n in hub ani budi citra; do systemctl enable --now "aldgate-node@$n"; done
sleep 8
systemctl enable --now aldgate-coordinator
systemctl reload caddy || systemctl restart caddy

echo
echo "Done. API: https://$HOST  (health: https://$HOST/health)"
echo "Set NEXT_PUBLIC_API_URL=https://$HOST on Vercel and redeploy the site."
