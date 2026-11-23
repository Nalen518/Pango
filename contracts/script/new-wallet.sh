#!/usr/bin/env bash
# Makes a testnet key and saves it to the repo's .env (git-ignored). Prints ONLY the public address, never the key.
#   bash script/new-wallet.sh AGENT_PRIVATE_KEY      (or DEPLOYER_PRIVATE_KEY, OPERATOR_PRIVATE_KEY)
# Refuses to overwrite a key that is already set. Testnet keys only: never reuse a key that holds real funds.
set -euo pipefail
NAME="${1:-}"
case "$NAME" in AGENT_PRIVATE_KEY | DEPLOYER_PRIVATE_KEY | OPERATOR_PRIVATE_KEY) ;; *) echo "usage: new-wallet.sh AGENT_PRIVATE_KEY|DEPLOYER_PRIVATE_KEY|OPERATOR_PRIVATE_KEY"; exit 1 ;; esac
export PATH="$HOME/.foundry/bin:$PATH"
ENV_FILE="$(cd "$(dirname "$0")/../.." && pwd)/.env"
touch "$ENV_FILE"
# a key counts as set when the line holds something other than empty or the all-zero placeholder
if grep -Eq "^${NAME}=0x[0-9a-fA-F]{64}$" "$ENV_FILE" && ! grep -Eq "^${NAME}=0x0{64}$" "$ENV_FILE"; then
  echo "$NAME is already set in .env; not overwriting."; exit 1
fi
OUT="$(base-cast wallet new)"
KEY="$(printf '%s\n' "$OUT" | awk '/Private key/ {print $3}')"
ADDR="$(printf '%s\n' "$OUT" | awk '/Address/ {print $2}')"
printf '%s' "$KEY" | grep -Eq '^0x[0-9a-fA-F]{64}$' && printf '%s' "$ADDR" | grep -Eq '^0x[0-9a-fA-F]{40}$' \
  || { echo "could not read the new key; nothing was written."; exit 1; }
sed -i "/^${NAME}=/d" "$ENV_FILE"
printf '%s=%s\n' "$NAME" "$KEY" >> "$ENV_FILE"
echo "$NAME saved to .env"
echo "public address: $ADDR"
