# Pango

An agent for tokenized stocks on Base. Every trade is checked onchain by the PangoGuard contract, and funds stay in the owner's own account. Testnet only (Base Sepolia). Built for Base Stocks Maxxing.

## What is not real

The stocks (tNVDA, tAAPL), USDC, price feeds and router are our own test contracts with no value. They are not NVIDIA or Apple stock.

## Deployed on Base Sepolia (84532)

Test contracts on testnet, deployed Dec 1, 2026. The stocks and USDC are our own test tokens with no value. Source is not yet verified on Basescan.

| Contract | Address |
| --- | --- |
| PangoGuard | [`0x5DE09b94f30138D6596904a5833b2Ad416121741`](https://sepolia.basescan.org/address/0x5DE09b94f30138D6596904a5833b2Ad416121741) |
| tUSDC (test) | [`0xA292306c73b4e99530895C7cEf4D016a7791c171`](https://sepolia.basescan.org/address/0xA292306c73b4e99530895C7cEf4D016a7791c171) |
| tNVDA (test stock, not NVIDIA stock) | [`0xB200000000000000000000be626cA65F515a795c`](https://sepolia.basescan.org/address/0xB200000000000000000000be626cA65F515a795c) |
| tAAPL (test stock, not Apple stock) | [`0xb200000000000000000000C129568D5Ff56fAaB0`](https://sepolia.basescan.org/address/0xb200000000000000000000C129568D5Ff56fAaB0) |
| Feed tNVDA (test) | [`0xA2048D59FbBdba0A02D9C73238c355fdCf831e54`](https://sepolia.basescan.org/address/0xA2048D59FbBdba0A02D9C73238c355fdCf831e54) |
| Feed tAAPL (test) | [`0x172ad0Ec299Df399c6f899cac4f5D893591D0f93`](https://sepolia.basescan.org/address/0x172ad0Ec299Df399c6f899cac4f5D893591D0f93) |
| StockSwap (test router) | [`0x0F9Ae853dF57B1971aED38C6d4eF32dF8987D456`](https://sepolia.basescan.org/address/0x0F9Ae853dF57B1971aED38C6d4eF32dF8987D456) |
| SpendPermissionManager (Coinbase) | [`0xf85210B21cC50302F477BA56686d2019dC9b67Ad`](https://sepolia.basescan.org/address/0xf85210B21cC50302F477BA56686d2019dC9b67Ad) |

## Run

Contracts need Base's Foundry build (`base-forge`; stock `forge` cannot run B20 tokens). Copy `.env.example` to `.env` and fill in testnet values. Clone with `--recurse-submodules`.

1. Contracts (Linux or WSL): `cd contracts && base-forge test`
2. Agent: `cd agent && uv sync && uv run agent` → http://127.0.0.1:8000/health
3. Web: `cd web && pnpm install && pnpm dev` → http://localhost:3000
