#!/usr/bin/env bash
# ResetDay (SRD section 7): move a LOCAL base-anvil clock to just after the next UTC midnight so the daily caps
# reset. Refuses any chain id but 31337.   Usage: bash script/reset-day.sh [rpc-url]
set -euo pipefail
export PATH="$HOME/.foundry/bin:$PATH"
RPC="${1:-http://127.0.0.1:8545}"
[ "$(base-cast chain-id --rpc-url "$RPC")" = 31337 ] || { echo "ResetDay runs on base-anvil (31337) only"; exit 1; }
now=$(base-cast block latest --field timestamp --rpc-url "$RPC")
secs=$(( (now / 86400 + 1) * 86400 + 60 - now ))
base-cast rpc evm_increaseTime "$secs" --rpc-url "$RPC" >/dev/null
base-cast rpc evm_mine --rpc-url "$RPC" >/dev/null
echo "clock moved +${secs}s to $(base-cast block latest --field timestamp --rpc-url "$RPC")"
