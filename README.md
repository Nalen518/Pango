# Pango

**A stock agent that can't be talked into overpaying.** Pango is an AI agent that keeps a tokenized stock portfolio on Base on target. It researches the stocks, sets target weights and trades toward them, and every single trade is checked onchain by the PangoGuard contract before any money moves.

AI agents that trade can be fooled. A fake "10 for 1 split" headline, a weekend price premium, a message that asks the agent to spend someone else's money, a panic "sell everything": an agent that believes the text will act on it. Most agent wallets hand the agent the keys and hope its prompt holds. Pango assumes the agent *will* be fooled and moves the safety out of the model: *"I was fooled. The guard was not."*

Pango has three parts. The owner's money stays in their own Coinbase Smart Wallet and never moves into a vault. The owner grants PangoGuard a capped, revocable spend permission and sets the limits: per trade, per day, which stocks, weight bounds and a fair price band. The agent (Python) reads real research signals, proposes targets and trades, and sends every trade through the guard. The guard pulls the input only during the trade, checks nine rules in a fixed order, and either completes the whole trade or reverts it with the reason by name. The web app shows each attempt as a receipt with a link to the transaction, and lets anyone try to trick Pango without a wallet.

> Base Stocks Maxxing · Track: Agentic Stock Finance · Network: Base Sepolia testnet (84532) only.

> **License.** [PolyForm Noncommercial 1.0.0](LICENSE): free for personal, research, educational and other noncommercial use; commercial use needs our written permission ([open an issue](https://github.com/Nalen518/Pango/issues)). Third-party contracts, packages, models and data sources keep their own terms. Details in [NOTICE.md](NOTICE.md).

> **What is not real.** The stocks (tNVDA, tAAPL), tUSDC, the price feeds and the swap router are our own test contracts with no value. tNVDA is not NVIDIA stock and tAAPL is not Apple stock. Their test prices follow the real mainnet prices.

## The three pillars

1. **The guard, not the prompt, decides.** Every buy, sell and target change goes through [`PangoGuard`](contracts/src/PangoGuard.sol). Nine checks run in a fixed order, and the first that fails reverts the whole trade with a named Solidity error. The model can propose anything; it cannot make a refused trade pass.
2. **Your money stays in your wallet.** Funds never sit in a vault or with the agent. The guard pulls the trade's input through a Coinbase spend permission capped per day, and returns the output in the same transaction. The owner can pause or revoke at any time.
3. **Shows its work.** Every attempt, passed or refused, gets a receipt: what was proposed, what the guard checked, the result and the Basescan link. Every research report is hashed and the hash is stored onchain with the targets, so anyone can check that the report shown is the one that set them.

**Guardrails.** A trade passes only at a fair price: within a band around a fresh reference price, wider on weekends. Trading is blocked around a stock split or dividend change. Share, per trade and daily caps hold even if the agent is fully compromised. The language model only sorts a message into trade, not a trade, or off topic, through a strict schema; it writes no text anyone reads, never sees an address or key, and can never veto or approve a trade.

## Live

| | |
| :--- | :--- |
| **App** | [suppango.xyz](https://suppango.xyz) |
| **Try to trick Pango, no wallet** | [suppango.xyz/console](https://suppango.xyz/console) |
| **Plug your own agent into the guard** | [suppango.xyz/integrate](https://suppango.xyz/integrate) |
| **PangoGuard on Basescan** | [`0x5DE0…1741`](https://sepolia.basescan.org/address/0x5DE09b94f30138D6596904a5833b2Ad416121741) |
| **Three-minute demo video** | Coming soon |

## Screenshots

From the live app at [suppango.xyz](https://suppango.xyz), taken on 12 Dec 2026:

| Landing: a stock agent that can't be talked into overpaying | Console: try to trick Pango, no wallet needed |
| :--- | :--- |
| ![The landing page](assets/screenshots/landing.png) | ![The console with the trick menu and the demo wallet](assets/screenshots/console.png) |
| **Receipt: the guard refuses a fake split** | **Overview: the money never leaves the wallet** |
| ![A receipt for a refused trade, rule AboveFairValue](assets/screenshots/receipt.png) | ![The Overview page](assets/screenshots/overview.png) |
| **Research: targets with sources, and a hash that matches onchain** | **Portfolio: each weight against its target** |
| ![The Research page](assets/screenshots/research.png) | ![The Portfolio page](assets/screenshots/portfolio.png) |

## Built during the hackathon

Pango is new work. It is not built on an existing product or codebase. The repository started on 16 Nov 2026 with an empty initial commit, and the contract, agent, web app and tests here were written during the event. The [commit history](https://github.com/Nalen518/Pango/commits/Development) shows when each part was added.

| We built | We did not build (used as is) |
| :--- | :--- |
| The product idea, design and every screen | Next.js, React, Tailwind, TanStack Query, viem and the other npm packages |
| The PangoGuard contract and its tests ([`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol), [`contracts/test/`](contracts/test/)) | OpenZeppelin, base-std and forge-std (Solidity libraries) |
| The test tokens, feeds and swap router ([`contracts/src/testnet/`](contracts/src/testnet/)) | Coinbase's SpendPermissionManager and Smart Wallet contracts |
| The agent: proposals, research, executor, error decoder, attack presets ([`agent/src/agent/`](agent/src/agent/)) | FastAPI, web3.py and the other Python packages |
| The model guardrail ([`agent/src/agent/llm.py`](agent/src/agent/llm.py)) | The language model, reached through OpenRouter |
| The web app ([`web/src/`](web/src/)) | Chainlink mainnet price feeds, SEC EDGAR, Google News and the Coinbase Tokenized Stocks API (read only) |
| | Vercel (web) and Railway (agent) for hosting |

## Try it (for judges)

**Option 1: Try to trick Pango, under a minute, no wallet.** Open [/console](https://suppango.xyz/console). Pick one of six tricks (fake split news, weekend premium, someone else's money, oversized buy, unlisted token, panic sell) or type your own. Pango proposes the trade, the guard refuses it onchain, and you get a receipt with the Basescan link and the reason.

**Option 2: Watch the demo account.**

1. Open [suppango.xyz](https://suppango.xyz) and scroll to **Try it**: the landing page plays the six tricks on its own.
2. Open **Overview**: the demo account's holdings, limits, price age and the guard's status.
3. Open **Research**: the signals behind the current targets, and the check that the report's hash matches the one onchain.
4. Open **Portfolio**: each stock's weight against its target and bounds.
5. Open any receipt: every step the agent and the guard took, with the transaction link.

**Option 3: Set up your own wallet.** **Connect wallet** runs Setup with MetaMask on Base Sepolia: it creates a Smart Wallet owned by your MetaMask, registers it with the guard and grants the capped spend permissions, each step explained before you confirm. Pango's hosted agent trades for the demo account only, so your wallet shows the setup and the guard's limits, not live trades. Base Sepolia test gas only.

## Who it is for

**People who want an agent to manage a stock portfolio onchain** without handing it their money, and **builders of trading agents** who need a hard limit their agent can't talk its way past.

| | A human trading by hand | An agent with full wallet access | Pango |
| :--- | :--- | :--- | :--- |
| Keeps the portfolio on target | Only when they check | Yes | Yes, with research and drift rebalancing |
| Fooled by a fake headline | Sometimes | It trades on it | It may propose it; the guard refuses |
| Where the money is | Your wallet | The agent's keys | Your wallet, capped spend permission |
| Limits | Self control | The prompt | Onchain, per trade, per day, per stock |
| Proof of what happened | Your memory | Logs, if any | A receipt and a transaction for every attempt |

### Why not roll your own

| You would have to build | Here |
| :--- | :--- |
| A fair price check against a fresh reference, with a wider band when markets are closed | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`_readFeed`, `_buyPost`, `_sellPost`) |
| Blocking trades around a stock split or dividend change | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`_corporateAction`) |
| A free preview that can never disagree with the real trade | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`previewBuy`, `previewSell`) |
| Spending from the owner's wallet without custody | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`buy`, `sell`) with Coinbase spend permissions |
| Turning a revert into a reason a person can read | [`agent/src/agent/decoder.py`](agent/src/agent/decoder.py) |
| Letting a model read untrusted text without letting it decide | [`agent/src/agent/llm.py`](agent/src/agent/llm.py) |
| Research the chain can verify | [`agent/src/agent/research.py`](agent/src/agent/research.py) (`report_hash`) and `setTargets` in the guard |

## Proof on testnet

All amounts are test tUSDC with no value. Counts read from the PangoGuard contract on 12 Dec 2026 ([Basescan](https://sepolia.basescan.org/address/0x5DE09b94f30138D6596904a5833b2Ad416121741), [Blockscout](https://base-sepolia.blockscout.com/address/0x5DE09b94f30138D6596904a5833b2Ad416121741)):

| What | Count |
| :--- | :--- |
| Transactions sent to PangoGuard | 17 (9 succeeded, 8 refused onchain) |
| Trades executed | 6, 225.41 tUSDC in total |
| Unsafe trades the guard refused onchain | 7 buys, with 0 tUSDC lost |
| Research reports whose hash was set onchain | 3 |
| Activity | 3 days (2, 8 and 11 Dec), all from our one demo account |

A refused trade is sent on purpose (proof mode), so every refusal is a real transaction with its error name on Basescan. On 11 Dec the hosted agent bought $5 of tNVDA, and a fake "10 for 1 split" with a pool price 4% too high was refused with `AboveFairValue`; both have public receipts in the app. The attack suite (`agent/scripts/attack_suite.py`) refuses 31 of 31 attacks on a local chain, and 35 of 35 with the model on.

These are the numbers of one team's demo account. There are no outside users yet.

## How it works

```
 Visitor or owner (browser)
      │  tricks, limits, pause, revoke
      ▼
 ┌──────────────────────┐      ┌─────────────────────────────┐
 │  Next.js web app     │─────▶│  Owner's Coinbase           │
 │  Console · Overview  │ owner│  Smart Wallet (MetaMask)    │
 │  Research · Receipts │ txs  │  money stays here           │
 └─────────┬────────────┘      └──────────────┬──────────────┘
           │ REST                             │ capped spend
           ▼                                  │ permission
 ┌──────────────────────┐      ┌──────────────▼──────────────┐
 │  Pango agent         │─────▶│  PangoGuard (Base Sepolia)  │
 │  FastAPI · web3.py   │ buy, │  9 checks, in order         │
 │  proposals · research│ sell,│  pass: whole trade happens  │
 │  receipts (SQLite)   │ set  │  fail: revert, named reason │
 └─────────┬────────────┘ targets─────────────┬──────────────┘
           │                                  ▼
           ▼                   ┌─────────────────────────────┐
 ┌──────────────────────┐      │  Test feeds · StockSwap     │
 │  Signals (read only) │      │  tUSDC · tNVDA · tAAPL      │
 │  Chainlink mainnet · │      └─────────────────────────────┘
 │  SEC EDGAR · News ·  │
 │  Coinbase tokenized  │
 │  stocks · model      │
 └──────────────────────┘
```

1. **Setup.** The owner's MetaMask owns a Coinbase Smart Wallet. One confirmation sets the agent, the limits, the stocks and their weight bounds on the guard, and grants a spend permission capped per day.
2. **Research.** The agent reads real mainnet prices, SEC 8-K filings and news headlines. The model only tags headlines; the weights are computed in code, nudged at most 3 points, and kept inside the owner's bounds.
3. **Targets.** The report is hashed and `setTargets` stores the weights and the hash onchain. The report is served so anyone can hash it again and compare.
4. **Trades.** When a stock drifts from its target, or a visitor sends a message, the agent proposes a trade, previews it for free, then sends it. The guard pulls the input through the spend permission, checks fair price, caps, feeds, corporate actions and target overshoot, and returns the output in the same transaction.
5. **Receipts.** Every attempt is stored with its steps and transaction. A refusal is decoded into a reason a person can read, and the web app shows it as a receipt.

## What uses Base

| Piece | How it is used | Status |
| :--- | :--- | :--- |
| Base Sepolia (84532) | PangoGuard, the test tokens, price feeds and router | Live |
| B20 tokens | tNVDA and tAAPL are B20 assets (Base's tokenized stock standard) made with the B20 factory. The guard counts real shares through their multiplier and blocks trades around a split | Live, test tokens |
| Coinbase spend permissions | The capped, revocable permission PangoGuard pulls each trade's input through | Live |
| Coinbase Smart Wallet | The owner's wallet, controlled by MetaMask | Live |
| Base mainnet price feeds | The real NVDA and AAPL feeds, read only: the test prices follow them, research uses their trend and Overview shows the live price | Live, read only |
| Coinbase Tokenized Stocks API | The real NVDAc and AAPLc, read only, shown beside the research | Live, read only |
| Base Account | New Base Accounts can't send on Base Sepolia yet, so the demo owner is a Smart Wallet controlled by MetaMask | Not used |
| Builder Codes | No code is registered | Not used |
| Base mainnet transactions | None. Mainnet is only ever read | Never |

### The model

| | |
| :--- | :--- |
| **Which** | `openai/gpt-5.6-luna`, through OpenRouter |
| **What it does** | Reads a message the rules can't and sorts it into trade, not a trade or off topic, with the stock, side and amount. It also tags each research headline up, down or neutral |
| **What it never does** | Decide safety, write anything a visitor reads (every reply and reason is written in code), or see an address or key |
| **Its limits** | A strict answer format; a target moves at most 3 points from news, inside the owner's bounds; 2,000 calls a day |
| **If it fails** | The rule-based parser answers. A timeout or a bad answer counts as no answer |

## Where it is in the code

| Claim | Code | Test |
| :--- | :--- | :--- |
| Nine checks run in a fixed order and the first failure names the refusal | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`_buyPre`, `_sellPre`) | [`contracts/test/PangoGuard.t.sol`](contracts/test/PangoGuard.t.sol) |
| A trade above the fair price band reverts | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`_buyPost`) | [`contracts/test/PangoGuard.fuzz.t.sol`](contracts/test/PangoGuard.fuzz.t.sol) (`testFuzz_buyBand`) |
| Per trade and daily caps hold for any amount | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) | [`contracts/test/PangoGuard.fuzz.t.sol`](contracts/test/PangoGuard.fuzz.t.sol) |
| The guard never holds funds, and a thief gets nothing | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) | [`contracts/test/PangoGuard.invariant.t.sol`](contracts/test/PangoGuard.invariant.t.sol) |
| Each of the six tricks is refused with its own reason | [`agent/src/agent/attacks.py`](agent/src/agent/attacks.py) | [`contracts/test/PangoGuard.scenarios.t.sol`](contracts/test/PangoGuard.scenarios.t.sol) |
| A hostile router can't keep the owner's stock | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) (`sell`) | [`contracts/test/PangoGuard.scenarios.t.sol`](contracts/test/PangoGuard.scenarios.t.sol) |
| Works against the real Coinbase spend permission contract | [`contracts/src/PangoGuard.sol`](contracts/src/PangoGuard.sol) | [`contracts/test/PangoGuard.fork.t.sol`](contracts/test/PangoGuard.fork.t.sol) |
| The model only classifies, through a strict schema, and failures fall back to rules | [`agent/src/agent/llm.py`](agent/src/agent/llm.py) | [`agent/tests/test_api.py`](agent/tests/test_api.py) |
| Reverts are decoded into named reasons | [`agent/src/agent/decoder.py`](agent/src/agent/decoder.py) | [`agent/tests/test_unit.py`](agent/tests/test_unit.py) |
| Research weights stay inside the owner's bounds and the report hash is stable | [`agent/src/agent/research.py`](agent/src/agent/research.py) | [`agent/tests/test_unit.py`](agent/tests/test_unit.py) |
| Admin actions need a token; visitors can't start rebalances | [`agent/src/agent/api.py`](agent/src/agent/api.py) | [`agent/tests/test_api.py`](agent/tests/test_api.py) |
| Transaction links are built only from a valid hash | [`web/src/lib/attempt.ts`](web/src/lib/attempt.ts) | [`web/src/lib/attempt.check.ts`](web/src/lib/attempt.check.ts) |
| Limits are validated before the wallet opens | [`web/src/lib/limits.ts`](web/src/lib/limits.ts) | [`web/src/lib/limits.check.ts`](web/src/lib/limits.check.ts) |
| The live spend permission is found on chain, whatever its ceiling | [`web/src/lib/wallet.ts`](web/src/lib/wallet.ts) | [`web/src/lib/wallet.check.ts`](web/src/lib/wallet.check.ts) |

## For the track

**Agentic Stock Finance.** Pango runs on its own: it researches, sets targets and rebalances when a stock drifts, without being prompted ([`agent/src/agent/service.py`](agent/src/agent/service.py)). It trades tokenized stocks through a contract that enforces fair price and the owner's limits, so the agent can act without being trusted. It reads the real Coinbase tokenized stocks (NVDAc, AAPLc) read only, beside the test tokens it trades.

**Plug in your own agent.** PangoGuard is not tied to Pango's agent. Any agent can register for an account and trade through the same checks; [/integrate](https://suppango.xyz/integrate) shows the calls.

## What you have to trust

| | |
| :--- | :--- |
| **Your money** | Stays in your own Smart Wallet. The guard can pull at most the daily allowance, only during a trade, and you can revoke it. |
| **Your limits** | Stored in the guard and set only by your wallet. The agent can't change them. |
| **The agent** | Its key can only call the guard for accounts that named it. A stolen agent key is still bound by every limit. |
| **The research** | Its hash is onchain; the report can be checked against it. The model only tags headlines. |
| **Outside our control** | Base Sepolia, the price feeds' freshness, Coinbase's spend permission contract, and the news and model providers. |

## What comes next

- Real tokenized stocks on Base mainnet once the guard has been audited.
- Verified source on Basescan and an open integration package for other agents.
- More stocks per account, and owner defined rebalance schedules.
- Owner alerts when the guard refuses a trade.

## What is real

| | Status |
| :--- | :--- |
| PangoGuard on Base Sepolia with nine onchain checks | **Live** |
| Try to trick Pango, six tricks and free text, refused onchain | **Live** |
| Receipts with Basescan links | **Live** |
| Research with onchain report hash | **Live** |
| Drift rebalancing | **Live**, runs when the owner's account is active |
| Owner setup, limits, pause, revoke and ceiling change | **Live**, needs MetaMask on Base Sepolia |
| Test prices following real mainnet prices | **Live** |
| Coinbase tokenized stocks (NVDAc, AAPLc) | **Read only**, shown beside the research |
| Real stocks and real money | **Not used.** Testnet only |
| Automated tests | 84 contract tests, 96 agent tests and 5 web check scripts |

## Run it locally

Prerequisites: WSL or Linux with Base's Foundry build (`base-forge`; stock `forge` can't run B20 tokens), Python 3.11 with uv, Node 24 and pnpm 11.

```bash
git clone --recurse-submodules https://github.com/Nalen518/Pango.git
cd Pango
cp .env.example .env               # testnet values only
cd contracts && base-forge test    # in WSL or Linux
cd ../agent && uv sync && uv run agent       # http://127.0.0.1:8000/health
cd ../web && pnpm install && pnpm dev        # http://localhost:3000
```

Checks:

```bash
cd contracts && base-forge test
cd agent && uv run pytest
cd web && pnpm lint && pnpm build
node web/src/lib/limits.check.ts   # and the other *.check.ts files
```

## Repository layout

| Path | What |
| :--- | :--- |
| `contracts/src/PangoGuard.sol` | The guard: limits, fair price, spend permission pulls, targets |
| `contracts/src/testnet/` | Test tUSDC, price feeds and the StockSwap router |
| `contracts/test/` | Unit, fuzz, invariant, scenario and fork tests |
| `contracts/script/` | Deploy and seed scripts |
| `contracts/deployments/` | Deployed addresses per chain |
| `agent/src/agent/` | API, proposals, model guardrail, research, executor, decoder, receipts store |
| `agent/scripts/` | Attack suite, end to end run and host seeding |
| `agent/tests/` | Agent unit and API tests |
| `web/src/app/` | Pages: landing, console, overview, research, portfolio, limits, receipts, setup, integrate |
| `web/src/components/` | UI components and motion |
| `web/src/lib/` | Chain reads, wallet calls, limits, research checks, with their check scripts |

## Deployed on Base Sepolia (84532)

Our own test contracts, deployed Dec 1, 2026. The stocks and USDC have no value.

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
