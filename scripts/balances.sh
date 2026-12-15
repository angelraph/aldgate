#!/usr/bin/env bash
# Print on-chain CKB and RUSD for every local node via the public testnet indexer.
CKB_RPC="${CKB_RPC:-https://testnet.ckb.dev/rpc}"
RUSD='{"code_hash":"0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a","hash_type":"type","args":"0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b"}'
for spec in hub:8227 ani:8237 budi:8247 citra:8257; do
  name=${spec%%:*}; port=${spec##*:}
  lock=$(curl -s -m 5 -X POST -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' http://127.0.0.1:$port | python -c "import sys,json;print(json.dumps(json.load(sys.stdin)['result']['default_funding_lock_script']))" 2>/dev/null)
  [ -z "$lock" ] && { echo "$name: node not answering"; continue; }
  ckb=$(curl -s -m 15 -X POST -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"get_cells_capacity\",\"params\":[{\"script\":$lock,\"script_type\":\"lock\"}]}" $CKB_RPC | python -c "import sys,json;r=json.load(sys.stdin)['result'];print(int(r['capacity'],16)/1e8 if r else 0)")
  rusd=$(curl -s -m 15 -X POST -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"get_cells\",\"params\":[{\"script\":$lock,\"script_type\":\"lock\",\"filter\":{\"script\":$RUSD}},\"asc\",\"0x64\"]}" $CKB_RPC | python -c "
import sys,json
r=json.load(sys.stdin)['result']['objects'];t=0
for c in r:
  d=c['output_data'][2:34];t+=int.from_bytes(bytes.fromhex(d),'little') if d else 0
print(t/1e8)")
  echo "$name: $ckb CKB, $rusd RUSD"
done
