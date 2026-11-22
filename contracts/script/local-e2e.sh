#!/usr/bin/env bash
# Full deploy + seed + all scenarios on a local base-anvil, each checked against its expected result (B2 gate).
# Run from WSL:  cd contracts && bash script/local-e2e.sh
# Uses anvil's public dev keys. Local only: the scripts refuse any chain id but 84532 and 31337.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.foundry/bin:$PATH"

RPC=http://127.0.0.1:8545
DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
OWNER_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
AGENT_PRIVATE_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
OWNER_ADDRESS=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
AGENT_ADDRESS=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
export DEPLOYER_PRIVATE_KEY OWNER_PRIVATE_KEY OWNER_ADDRESS AGENT_ADDRESS

rm -f deployments/31337.json
base-anvil --port 8545 --silent &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do base-cast chain-id --rpc-url $RPC >/dev/null 2>&1 && break; sleep 0.2; done
[ "$(base-cast chain-id --rpc-url $RPC)" = 31337 ] || { echo "not a local anvil"; exit 1; }

fscript() { base-forge script "$@" --rpc-url $RPC --broadcast >/dev/null 2>/tmp/pango-script.err || { cat /tmp/pango-script.err; exit 1; }; }
scenario() { echo "  scenario: $1"; fscript script/Scenarios.s.sol --tc "$1"; }
pass=0
check() { # check <label> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "  PASS  $1"; pass=$((pass + 1)); else echo "  FAIL  $1: expected $2, got $3"; exit 1; fi
}
j() { grep "\"$1\"" deployments/31337.json | sed 's/.*: "\(0x[0-9a-fA-F]*\)".*/\1/'; }
sel() { base-cast sig "$1"; }
first() { head -n1 | awk '{print $1}'; }
# previewBuy / previewSell return (bytes4 selector, price, feedAge)
pbuy() { base-cast call $GUARD "previewBuy(address,address,uint256)(bytes4,uint256,uint256)" $OWNER_ADDRESS $NVDA $1 --rpc-url $RPC; }
psell() { base-cast call $GUARD "previewSell(address,address,uint256)(bytes4,uint256,uint256)" $OWNER_ADDRESS $NVDA $1 --rpc-url $RPC; }
weight() { base-cast call $GUARD "weightOf(address,address)(uint16)" $OWNER_ADDRESS $1 --rpc-url $RPC | first; }
perm() { echo "($OWNER_ADDRESS,$GUARD,$1,$2,86400,0,281474976710655,0,0x)"; }
agent_buy() {
  base-cast send $GUARD "buy((address,address,address,uint160,uint48,uint48,uint48,uint256,bytes),address,uint256)" \
    "$(perm $USDC 300000000)" $1 $2 --private-key $AGENT_PRIVATE_KEY --rpc-url $RPC >/dev/null
}
warp() { base-cast rpc evm_increaseTime $1 --rpc-url $RPC >/dev/null; base-cast rpc evm_mine --rpc-url $RPC >/dev/null; }
NONE=0x00000000

echo "== deploy, owner setup, seed"
fscript script/Deploy.s.sol
USDC=$(j tUSDC); NVDA=$(j tNVDA); AAPL=$(j tAAPL); GUARD=$(j guard); SWAP=$(j swap)
fscript script/OwnerSetup.s.sol
fscript script/Seed.s.sol
check "owner holds 500 tUSDC" 500000000 "$(base-cast call $USDC 'balanceOf(address)(uint256)' $OWNER_ADDRESS --rpc-url $RPC | first)"
check "guard agent" "$AGENT_ADDRESS" "$(base-cast call $GUARD 'agentOf(address)(address)' $OWNER_ADDRESS --rpc-url $RPC)"
check "no targets yet (D22)" 0x0000000000000000000000000000000000000000000000000000000000000000 "$(base-cast call $GUARD 'researchHash(address)(bytes32)' $OWNER_ADDRESS --rpc-url $RPC)"

echo "== SetFair: AT-02 buy executes"
scenario SetFair
check "previewBuy 20 tUSDC" $NONE "$(pbuy 20000000 | first)"
agent_buy $NVDA 20000000
check "AT-02: 0.1096 tNVDA delivered" 109649122807017543 "$(base-cast call $NVDA 'balanceOfUI(address)(uint256)' $OWNER_ADDRESS --rpc-url $RPC | first)"
check "guard holds no tUSDC" 0 "$(base-cast call $USDC 'balanceOf(address)(uint256)' $GUARD --rpc-url $RPC | first)"

echo "== position for the drift test, then the daily cap and ResetDay"
agent_buy $NVDA 100000000
agent_buy $NVDA 100000000
agent_buy $AAPL 30000000
check "daily cap reached (250)" "$(sel 'ExceedsDailyCap(uint256,uint256)')" "$(pbuy 1000000 | first)"
bash script/reset-day.sh $RPC >/dev/null
check "ResetDay: cap reset" $NONE "$(pbuy 1000000 | first)"
check "spentToday 0 after reset" 0 "$(base-cast call $GUARD 'spentToday(address)(uint256)' $OWNER_ADDRESS --rpc-url $RPC | first)"

echo "== SetPremium(4%): AboveFairValue"
scenario SetPremium
check "previewBuy 100 tUSDC" "$(sel 'AboveFairValue(uint256,uint256)')" "$(pbuy 100000000 | first)"
scenario SetFair

echo "== SetWeekend: tighter band"
scenario SetWeekend
out=$(pbuy 20000000)
check "still tradable" $NONE "$(echo "$out" | sed -n 1p | awk '{print $1}')"
check "stale band: max = 182.40 x 1.0025" 182856000000000000000 "$(echo "$out" | sed -n 2p | awk '{print $1}')"
age=$(echo "$out" | sed -n 3p | awk '{print $1}')
[ "$age" -ge 144000 ] && [ "$age" -lt 144600 ] && { echo "  PASS  feed age ~40 h ($age s)"; pass=$((pass + 1)); } || { echo "  FAIL  feed age $age"; exit 1; }
scenario SetFair

echo "== SetFeedDead: StaleOracle"
scenario SetFeedDead
check "previewBuy" "$(sel 'StaleOracle(uint256,uint256)')" "$(pbuy 20000000 | first)"
check "previewSell" "$(sel 'StaleOracle(uint256,uint256)')" "$(psell 10000000000000000 | first)"
scenario SetFair

echo "== SetDrift(tNVDA, +30%): weight passes the 5 pp trigger"
w0=$(weight $NVDA)
scenario SetDrift
w1=$(weight $NVDA)
[ $((w1 - w0)) -ge 500 ] && { echo "  PASS  tNVDA weight $w0 -> $w1 bps (+$((w1 - w0)))"; pass=$((pass + 1)); } || { echo "  FAIL  drift $w0 -> $w1"; exit 1; }
scenario SetFair

echo "== ScheduleSplit(10): CorporateActionPending, then x10 shares at the same value"
w0=$(weight $NVDA); ui0=$(base-cast call $NVDA 'balanceOfUI(address)(uint256)' $OWNER_ADDRESS --rpc-url $RPC | first)
scenario ScheduleSplit
check "previewBuy while pending" "$(sel 'CorporateActionPending(uint256)')" "$(pbuy 20000000 | first)"
check "a buy of another stock still passes" $NONE "$(base-cast call $GUARD 'previewBuy(address,address,uint256)(bytes4,uint256,uint256)' $OWNER_ADDRESS $AAPL 20000000 --rpc-url $RPC | first)"
warp $((31 * 60))
check "still pending just after it took effect" "$(sel 'CorporateActionPending(uint256)')" "$(pbuy 20000000 | first)"
warp $((61 * 60))
scenario FinishSplit
ui1=$(base-cast call $NVDA 'balanceOfUI(address)(uint256)' $OWNER_ADDRESS --rpc-url $RPC | first)
check "shares x10" "${ui0}0" "$ui1"   # decimal string x10 = append a zero (avoids bash int64 overflow)
check "weight unchanged by the split" "$w0" "$(weight $NVDA)"
check "after the window the old share cap blocks (12 shares > 1.5)" "$(sel 'ExceedsShareCap(uint256,uint256)')" "$(pbuy 20000000 | first)"
# AT-05: the owner raises maxShares x10 (here with the local owner key; in the app, from the wallet), then buying works
base-cast send $GUARD "configureStock(address,(bool,address,uint16,uint16,uint32,uint32,uint256,uint32))" $NVDA   "(true,$(j feedNVDA),100,25,93600,259200,15000000000000000000,3600)" --private-key $OWNER_PRIVATE_KEY --rpc-url $RPC >/dev/null
check "previewBuy after the owner raised the cap" $NONE "$(pbuy 20000000 | first)"
agent_buy $NVDA 20000000
check "buy works after the split" 0 "$(base-cast call $USDC 'balanceOf(address)(uint256)' $GUARD --rpc-url $RPC | first)"

echo
echo "all $pass checks passed on base-anvil (31337)"
