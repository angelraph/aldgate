#!/bin/bash
# Close every channel of the mainnet hub and send the hub's side to your own
# CKB address. Usage (as root on the server):
#   bash /opt/aldgate/infra/server/mainnet-withdraw.sh <secp256k1 lock args, 0x + 40 hex>
# Get the lock args of your address from any CKB explorer, or from the Aldgate
# wallet page, which shows them for the address you paste.
set -euo pipefail
ARGS=${1:?usage: mainnet-withdraw.sh 0x<40 hex lock args>}
[[ "$ARGS" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "lock args must be 0x followed by 40 hex characters" >&2; exit 1; }
SECP=0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8
rpc() { curl -s -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":[$2]}" http://127.0.0.1:9227; }
IDS=$(rpc list_channels '{}' | grep -oE '"channel_id":"0x[0-9a-f]+"' | cut -d'"' -f4)
[ -z "$IDS" ] && { echo "no open channels"; exit 0; }
for ID in $IDS; do
  echo "closing $ID"
  rpc shutdown_channel "{\"channel_id\":\"$ID\",\"close_script\":{\"code_hash\":\"$SECP\",\"hash_type\":\"type\",\"args\":\"$ARGS\"},\"fee_rate\":\"0x3FC\"}"
  echo
done
echo "Closing transactions are on their way; the funds land at your address within a few blocks."
