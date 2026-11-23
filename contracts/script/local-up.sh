#!/usr/bin/env bash
# Start a LOCAL base-anvil on :8545 (left running), then deploy, set up the owner and seed (SAMPLE-DATA).
# For the agent's end-to-end run:  bash script/local-up.sh   (stop it with: pkill -f "anvil --base --port 8545")
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.foundry/bin:$PATH"
RPC=http://127.0.0.1:8545
export DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export OWNER_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
export OWNER_ADDRESS=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
export AGENT_ADDRESS=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
pkill -f "anvil --base --port 8545" 2>/dev/null || true
sleep 0.5
rm -f deployments/31337.json
nohup base-anvil --port 8545 --silent >/tmp/pango-anvil.log 2>&1 &
for _ in $(seq 1 50); do base-cast chain-id --rpc-url $RPC >/dev/null 2>&1 && break; sleep 0.2; done
[ "$(base-cast chain-id --rpc-url $RPC)" = 31337 ] || { echo "not a local anvil"; exit 1; }
for s in Deploy OwnerSetup Seed; do base-forge script script/$s.s.sol --rpc-url $RPC --broadcast >/dev/null; done
echo "local base-anvil up: $(grep '"guard"' deployments/31337.json)"
