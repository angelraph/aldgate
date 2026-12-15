#!/usr/bin/env bash
# Start one local Aldgate testnet node: scripts/node.sh <hub|ani|budi|citra> [version]
# The node password only encrypts the local key store of a throwaway testnet key.
set -euo pipefail
name="$1"; version="${2:-v0.10.1}"
root="$(cd "$(dirname "$0")/.." && pwd)"
dir="$root/infra/nodes/$name"
export FIBER_SECRET_KEY_PASSWORD="${FIBER_SECRET_KEY_PASSWORD:-aldgate-testnet-$name}"
export RUST_LOG="${RUST_LOG:-info}"
cd "$dir"
exec "$root/infra/bin/$version/fnn.exe" -c config.yml -d . 2>&1 | tee -a "$dir/node.log"
