import type { MarkKind } from "@/components/Mark";

// States board copy (Figma 80:3). Titles are the exact receipt texts; codes are the revert or state names.
export type StateCard = { code: string; mark: MarkKind; title: string; happened: string; next: string; money: string };
export type StateGroup = { title: string; note: string; tone: "blocked" | "waiting" | "neutral"; cards: StateCard[] };

export const stateGroups: StateGroup[] = [
  { title: "The guard said no", note: "19 states · Every refusal undoes the whole trade. Red only appears here.", tone: "blocked", cards: [
    { code: "AboveFairValue", mark: "blocked", title: "The price is too far from the reference price", happened: "The pool asked 189.70 a share. The guard allows at most 184.22, 1% over the 182.40 reference.", next: "Nothing. Try again when the pool price is fair.", money: "Nothing moved. The whole trade was undone." },
    { code: "BelowFairValue", mark: "blocked", title: "The price is too far from the reference price", happened: "A sell would have got more than 1% under the reference price.", next: "Nothing. Pango tries again on the next check.", money: "Nothing moved." },
    { code: "ExceedsPerTradeCap", mark: "blocked", title: "Over your limit for one trade", happened: "Pango asked to spend 150.00. The limit for one trade is 100.00.", next: "Ask for less, or raise the limit on Limits.", money: "Nothing moved." },
    { code: "ExceedsDailyCap", mark: "blocked", title: "Over your daily limit", happened: "This buy would bring today to 270 of 250 tUSDC.", next: "Wait until 00:00 UTC, or raise the limit.", money: "Nothing moved." },
    { code: "ExceedsDailySellCap", mark: "blocked", title: "Over your daily selling limit", happened: "This sell would bring today to 160 of 150 tUSDC.", next: "Wait until 00:00 UTC, or raise the limit.", money: "Nothing moved." },
    { code: "ExceedsShareCap", mark: "blocked", title: "This would put you over your share limit", happened: "You would hold 1.62 tNVDA shares. The limit is 1.5.", next: "Raise the share limit on Limits, for example after a split.", money: "Nothing moved." },
    { code: "TokenNotAllowed", mark: "blocked", title: "This stock is not on your list", happened: "Pango was asked to buy tDOGE, which was never added.", next: "Nothing. Only listed stocks can trade.", money: "Nothing moved." },
    { code: "StaleOracle", mark: "blocked", title: "No trustworthy price right now", happened: "The price is 80 h old, past the 72 h stop.", next: "Wait for a fresh price. Trading resumes by itself.", money: "Nothing moved." },
    { code: "InvalidFeedAnswer", mark: "blocked", title: "No trustworthy price right now", happened: "The price feed returned zero.", next: "Wait. Pango checks again in 5 min.", money: "Nothing moved." },
    { code: "CorporateActionPending", mark: "blocked", title: "A split or dividend change is scheduled. Trading waits until it takes effect.", happened: "A 10 for 1 split takes effect at 03:44 UTC. Trading pauses 02:44 to 04:44.", next: "Wait. Pango trades again after 04:44.", money: "Nothing moved." },
    { code: "OvershootsTarget", mark: "blocked", title: "This trade would push the stock past its target", happened: "Selling 0.3 tNVDA would take it to 24%, under its 35% target.", next: "Nothing. Rebalancing keeps each stock near its target.", money: "Nothing moved." },
    { code: "TargetOutOfBounds", mark: "blocked", title: "That target is outside the range you allowed", happened: "The research tried 80% tNVDA. Your range is 10 to 40%.", next: "Nothing. The targets stay as they were.", money: "No money involved." },
    { code: "TargetsCooldown", mark: "blocked", title: "Targets changed moments ago. Wait before changing them again.", happened: "New targets came 20 s after the last ones. The wait is 60 s.", next: "Wait 40 s.", money: "No money involved." },
    { code: "NotAgentOf", mark: "blocked", title: "This agent is not allowed to trade for this account", happened: "Pango tried to use account 0x7c…a1’s permission. It is not that account’s agent.", next: "Nothing. Each account names its own agent.", money: "Nothing moved in either account." },
    { code: "WrongPermission", mark: "blocked", title: "That permission doesn’t belong to this trade", happened: "The permission was for tUSDC but the trade needed tNVDA.", next: "Nothing. The agent picks the right one next time.", money: "Nothing moved." },
    { code: "AccountPaused", mark: "blocked", title: "The owner paused the agent", happened: "Pango asked to buy while the account is paused.", next: "Owner: unpause in the top bar. Visitors: nothing to do.", money: "Nothing moved." },
    { code: "OwnableUnauthorizedAccount", mark: "blocked", title: "Only the guard admin can do this", happened: "Someone other than the guard admin tried to change the swap pool.", next: "Nothing. Only the admin changes the pool, and it can never move your money.", money: "Nothing moved." },
    { code: "EnforcedPause", mark: "blocked", title: "Transfers are paused", happened: "A token contract in this trade is paused.", next: "Wait until it is unpaused. Pango tries again later.", money: "Nothing moved." },
    { code: "SafeERC20FailedOperation", mark: "blocked", title: "A token transfer failed", happened: "The token contract refused to move the funds.", next: "Nothing. Pango tries again on the next check.", money: "Nothing moved. The whole trade was undone." },
  ] },
  { title: "Wallet, permission and issuer", note: "11 states · Limits that live in the wallet or with the stock’s issuer.", tone: "neutral", cards: [
    { code: "UnauthorizedSpendPermission", mark: "revoked", title: "The owner revoked the agent’s spending permission", happened: "The spend permission was revoked from the wallet.", next: "Owner: allow spending again to restart Pango.", money: "Nothing moved. Balances stay in the wallet." },
    { code: "ExceededSpendPermission", mark: "allowance", title: "Over the daily allowance the owner granted in their wallet", happened: "Pango asked for 80.00 with 60.00 left in the wallet ceiling today.", next: "Wait for the next day, or raise the ceiling in the wallet.", money: "Nothing moved." },
    { code: "notice", mark: "allowance", title: "Wallet ceiling used up for today", happened: "300 of 300 tUSDC pulled today.", next: "Pango waits for the next day.", money: "Your balances are in your wallet." },
    { code: "AfterSpendPermissionEnd", mark: "open", title: "Spending permission expired", happened: "The permission’s end date has passed.", next: "Owner: allow spending again.", money: "Nothing moved." },
    { code: "PolicyForbids", mark: "unknown", title: "The stock’s issuer does not allow this transfer right now", happened: "The token’s issuer policy blocked the transfer.", next: "Nothing Pango can do. It tries again later.", money: "Nothing moved." },
    { code: "ContractPaused", mark: "unknown", title: "The stock’s issuer paused transfers", happened: "The issuer paused all transfers of this stock.", next: "Wait for the issuer.", money: "Nothing moved." },
    { code: "InsufficientBalance", mark: "unknown", title: "Not enough of this stock", happened: "A sell asked for more tNVDA than the wallet holds.", next: "Nothing. Pango sells only what you hold.", money: "Nothing moved." },
    { code: "BeforeSpendPermissionStart", mark: "open", title: "Spending permission has not started yet", happened: "The permission’s start time is still ahead.", next: "Wait until it starts. Pango then trades by itself.", money: "Nothing moved." },
    { code: "InvalidSender", mark: "revoked", title: "This permission belongs to another spender", happened: "Only the agent named in the permission can use it.", next: "Nothing. Pango uses its own permission next time.", money: "Nothing moved." },
    { code: "ZeroValue", mark: "unknown", title: "Nothing to spend", happened: "Pango asked the wallet for 0 tUSDC.", next: "Nothing. Pango asks for a real amount next time.", money: "Nothing moved." },
    { code: "wallet rejected", mark: "open", title: "You said no in your wallet", happened: "The wallet prompt was declined.", next: "Try again when you are ready.", money: "Nothing moved." },
  ] },
  { title: "Waiting", note: "4 states · Time based. Amber only appears here.", tone: "waiting", cards: [
    { code: "stale band", mark: "waiting", title: "The price is 40 h old", happened: "Markets are closed. The guard uses a tighter 0.25% band.", next: "Nothing. Trades still work inside the tighter band.", money: "Normal." },
    { code: "tx pending", mark: "sending", title: "Sending", happened: "The trade is waiting for a block.", next: "Wait about 10 s.", money: "Not final yet." },
    { code: "tx dropped", mark: "unknown", title: "Dropped", happened: "The network did not pick up the transaction.", next: "Pango retries once.", money: "Nothing moved." },
    { code: "simulated", mark: "checked", title: "Checked, not sent", happened: "Today’s test gas budget is used up, so Pango only checked.", next: "Real sends resume at 00:00 UTC.", money: "Nothing moved." },
  ] },
  { title: "Server and network", note: "5 states · Pango’s own service and the chain connection. Your limits hold on chain whatever happens here.", tone: "neutral", cards: [
    { code: "request pending", mark: "sending", title: "Working on it", happened: "The request is in. Pango is thinking.", next: "Wait a few seconds.", money: "Nothing moved yet." },
    { code: "agent API down", mark: "unknown", title: "Can’t reach Pango right now", happened: "The agent service is not answering.", next: "Try again in a minute.", money: "Safe in your wallet. Your limits still hold on chain." },
    { code: "chain unreachable", mark: "unknown", title: "Can’t reach Base Sepolia", happened: "Showing what we last read at 03:12 UTC.", next: "Nothing. It retries by itself.", money: "Unchanged as far as we last saw." },
    { code: "429 rate limited", mark: "waiting", title: "Next try in 24 s", happened: "One try every 30 s, for everyone.", next: "Wait 24 s.", money: "Nothing moved." },
    { code: "unknown selector", mark: "unknown", title: "unknown error 0x9e4b17c2", happened: "The chain returned an error we can’t read.", next: "Open the transaction for the raw error.", money: "Nothing moved." },
  ] },
  { title: "Checked in your browser", note: "2 states · Checks the page runs by itself. Neither one moves money.", tone: "neutral", cards: [
    { code: "research hash mismatch", mark: "unknown", title: "Report not verified", happened: "The report we fetched does not match the hash on chain.", next: "Don’t rely on its reasons. Download it and check, or wait for the right one.", money: "Nothing changes. The guard enforces your limits whatever the report says." },
    { code: "limits form error", mark: "unknown", title: "Must be 300 or less", happened: "Most for one trade is above Buys a day.", next: "Lower it, then save in your wallet.", money: "Nothing was sent to your wallet." },
  ] },
];
