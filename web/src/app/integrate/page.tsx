import Link from "next/link";
import { buttonLook } from "@/components/Button";
import { Mark, type MarkKind } from "@/components/Mark";
import { TestnetBanner } from "@/components/TestnetBanner";
import { LandingFooter } from "@/components/landing/MapEnd";
import { ADDR, STOCKS } from "@/lib/chain";

// For agent builders (Dec 5): how another agent plugs into PangoGuard. Facts from API-CONTRACT §2 and §6.5.
// Landing look, no app shell. Code blocks follow LandingBuilders; on-screen copy has no dashes or semicolons.
const scan = (a: string) => `https://sepolia.basescan.org/address/${a}`;

const steps: { mark: MarkKind; title: string; body: string; code: [string, string][] }[] = [
  {
    mark: "owner",
    title: "Your user names your agent and sets the limits",
    body: "Sent from your user’s own Base Account, once. Only that account can change them later.",
    code: [
      ["guard.setAgent(yourAgent)", "// the one key that may trade"],
      ["guard.setMandate(100e6, 250e6, 150e6)", "// per trade, buys a day, sells a day"],
      ["guard.configureStock(tNVDA, cfg)", "// feed, price bands, share limit"],
      ["guard.setWeightBounds(tNVDA, 1000, 4000)", "// 10 to 40%"],
    ],
  },
  {
    mark: "allowance",
    title: "Your user grants a capped spend permission",
    body: "The money stays in their wallet. PangoGuard may pull at most the allowance each day, and only during a trade. Revoking it stops everything.",
    code: [
      ["perm = { account, spender: guard,", ""],
      ["  token: tUSDC, allowance: 300e6,", ""],
      ["  period: 86400, start, end, salt }", ""],
      ["spm.approveWithSignature(perm, sig)", "// you can pay the gas"],
    ],
  },
  {
    mark: "passed",
    title: "Your agent trades through the guard",
    body: "Check first for free, then send. A refused trade reverts as a whole, so nothing moves and you get the reason by name.",
    code: [
      ["guard.previewBuy(account, tNVDA, 20e6)", "// 0x00000000 means it would pass"],
      ["guard.buy(perm, tNVDA, 20e6)", "// fair price or revert"],
      ["guard.sell(stockPerm, tNVDA, raw)", "// same checks, other way"],
      ["guard.setTargets(account, tokens, bps, hash)", "// research, inside the bounds"],
    ],
  },
];

const checks: [string, string][] = [
  ["Is this the account’s own agent, with the right permission, and not paused?", "NotAgentOf, WrongPermission, AccountPaused"],
  ["Is the stock on the account’s list?", "TokenNotAllowed"],
  ["Under the limit for one trade and for the day?", "ExceedsPerTradeCap, ExceedsDailyCap"],
  ["Is the reference price fresh and sane?", "InvalidFeedAnswer, StaleOracle"],
  ["Is a split or dividend change close?", "CorporateActionPending"],
  ["Within the spend permission?", "ExceededSpendPermission"],
  ["Was the price paid within the band around the reference?", "AboveFairValue, BelowFairValue"],
  ["Under the share limit?", "ExceedsShareCap"],
  ["Does it keep the stock near its target?", "OvershootsTarget"],
];

const addresses: [string, string][] = [
  ["PangoGuard", ADDR.guard],
  ["tUSDC, test dollars", ADDR.usdc],
  ...STOCKS.map((s): [string, string] => [`${s.symbol}, test stock`, s.token]),
  ["SpendPermissionManager, by Coinbase", ADDR.spm],
];

export default function IntegratePage() {
  return (
    <div className="flex flex-col bg-bg-page">
      <TestnetBanner role="visitor" />
      <nav className="flex items-center justify-between page-gutter py-(--space-6)" aria-label="Integrate">
        <Link href="/" className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
          <Mark kind="pango" size={28} />
          Pango
        </Link>
        <Link href="/console" className={buttonLook()}>
          Try to trick Pango
        </Link>
      </nav>

      <header className="flex flex-col gap-(--space-4) items-start page-gutter pt-(--space-12) pb-(--space-16)">
        <p className="type-num-sm text-brand-pango">FOR AGENT BUILDERS</p>
        <h1 className="type-display text-text-primary">Plug any stock agent into the same rails.</h1>
        <p className="w-[720px] type-body-lg text-text-secondary">
          Pango is one client of PangoGuard. Your agent can be another. Your users keep their money in their own Base Accounts, and the guard checks every trade your agent sends against their limits, whatever your agent is told.
        </p>
      </header>

      <section className="flex flex-col gap-(--space-12) page-gutter pb-[96px]" aria-label="Three steps">
        {steps.map((s, i) => (
          <div key={s.title} className="flex gap-(--space-16) items-center">
            <div className="flex-1 min-w-px flex flex-col gap-(--space-3)">
              <p className="type-num-sm text-brand-pango">STEP {i + 1}</p>
              <h2 className="flex gap-(--space-2) items-center type-h2 text-text-primary">
                <Mark kind={s.mark} size={28} />
                {s.title}
              </h2>
              <p className="type-body-lg text-text-secondary">{s.body}</p>
            </div>
            <pre className="w-[700px] shrink-0 flex flex-col gap-(--space-2) px-[28px] py-(--space-6) bg-bg-inverse rounded-[20px] type-num-sm overflow-x-auto">
              {s.code.map(([line, note]) => (
                <code key={line} className="text-text-on-ink whitespace-pre">
                  {line.padEnd(Math.max(...s.code.map(([l]) => l.length)) + 2)}
                  <span className="text-brand-pango-light">{note}</span>
                </code>
              ))}
            </pre>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-(--space-6) page-gutter py-[96px] bg-bg-sunken" aria-label="What the guard checks">
        <div className="flex flex-col gap-(--space-2)">
          <h2 className="type-h1 text-text-primary">What the guard checks, in this order</h2>
          <p className="type-body-lg text-text-secondary">The first check that fails names the refusal. Your agent gets it back as a Solidity error.</p>
        </div>
        <ol className="flex flex-col">
          {checks.map(([q, errors], i) => (
            <li key={q} className="flex gap-(--space-6) items-center py-[14px] border-b border-border-default">
              <span className="w-[32px] type-num text-text-secondary">{i + 1}</span>
              <span className="flex-1 type-body-strong text-text-primary">{q}</span>
              <code className="type-num-sm text-text-secondary">{errors}</code>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-(--space-6) page-gutter py-[96px]" aria-label="Contracts on Base Sepolia">
        <h2 className="type-h1 text-text-primary">Contracts on Base Sepolia</h2>
        <ul className="flex flex-col">
          {addresses.map(([name, a]) => (
            <li key={a} className="flex gap-(--space-6) items-center py-[14px] border-b border-border-default">
              {a === ADDR.guard ? (
                <Link href="/guard" className="flex-1 type-body-strong text-proof-link underline">
                  {name}
                </Link>
              ) : (
                <span className="flex-1 type-body-strong text-text-primary">{name}</span>
              )}
              <a href={scan(a)} className="type-num-sm text-proof-link underline">
                {a}
              </a>
            </li>
          ))}
        </ul>
        <p className="flex gap-(--space-3) items-center pt-(--space-6)">
          <Link href="/guard" className={buttonLook()}>
            Read the guard code
          </Link>
          <Link href="/console" className={buttonLook("secondary")}>
            Watch the guard refuse a trick
          </Link>
        </p>
      </section>

      <LandingFooter />
    </div>
  );
}
