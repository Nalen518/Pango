import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { buttonLook } from "@/components/Button";
import { Mark } from "@/components/Mark";
import { TestnetBanner } from "@/components/TestnetBanner";
import { LandingFooter } from "@/components/landing/MapEnd";
import { ADDR } from "@/lib/chain";

// The guard's source, shown in the app instead of the repo (Dec 7). PangoGuard.sol here is a copy of
// contracts/src/PangoGuard.sol so a deploy of web/ alone still has it; web/src/lib/guard.check.ts fails if they differ.
// Read at build time: the page is static.
const source = readFileSync(path.join(process.cwd(), "src/app/guard/PangoGuard.sol"), "utf8").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");

// Jump list: label, what it is, and the first line that matches.
const jumps: [label: string, about: string, find: string][] = [
  ["buy", "The agent buys a stock. Every check runs before the money comes back.", "function buy("],
  ["sell", "The same checks, the other way.", "function sell("],
  ["setTargets", "Research sets the targets, only inside the owner’s bounds.", "function setTargets("],
  ["Fair price check", "The price paid is compared with the reference price and its band.", "function _buyPost("],
  ["Price age", "A price that is too old narrows the band, then stops trading.", "function _readFeed("],
  ["Target check", "A trade may not push a stock past its target.", "function _targetCheck("],
  ["Errors", "Every refusal, by name.", "// ---- errors"],
];
const lineOf = (find: string) => source.findIndex((l) => l.includes(find)) + 1;

export default function GuardPage() {
  return (
    <div className="flex flex-col bg-bg-page">
      <TestnetBanner role="visitor" />
      <nav className="flex items-center justify-between page-gutter py-(--space-6)" aria-label="Guard code">
        <Link href="/" aria-label="Pango, back to the home page" className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
          <Mark kind="pango" size={28} />
          Pango
        </Link>
        <Link href="/console" className={buttonLook()}>
          Try to trick Pango
        </Link>
      </nav>

      <header className="flex flex-col gap-(--space-4) items-start page-gutter pt-(--space-12) pb-(--space-12)">
        <p className="type-num-sm text-brand-pango">THE GUARD CODE</p>
        <h1 className="type-display text-text-primary">Every trade passes through this one contract.</h1>
        <p className="w-[720px] type-body-lg text-text-secondary">
          PangoGuard checks each trade against the owner’s limits and undoes the whole trade if any check fails. It never keeps money between trades, and nobody can upgrade it.
        </p>
        <p className="flex gap-(--space-3) items-center type-label text-text-secondary">
          <Mark kind="proof" size={18} />
          Deployed on Base Sepolia at
          <a href={`https://sepolia.basescan.org/address/${ADDR.guard}`} className="type-num-sm text-proof-link underline">
            {ADDR.guard}
          </a>
        </p>
      </header>

      <section className="flex flex-col gap-(--space-4) page-gutter pb-(--space-12)" aria-label="Jump to">
        <h2 className="type-h3 text-text-primary">Jump to</h2>
        <ul className="flex flex-col">
          {jumps.map(([label, about, find]) => (
            <li key={label} className="flex gap-(--space-6) items-center py-[12px] border-b border-border-default">
              <a href={`#L${lineOf(find)}`} className="w-[200px] type-body-strong text-proof-link underline">
                {label}
              </a>
              <span className="flex-1 type-body text-text-secondary">{about}</span>
              <span className="type-num-sm text-text-secondary">line {lineOf(find)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="page-gutter pb-[96px]" aria-label="PangoGuard.sol">
        <div className="flex items-center justify-between px-[28px] py-(--space-3) bg-bg-inverse rounded-t-[20px]">
          <span className="type-num-sm text-brand-pango-light">PangoGuard.sol</span>
          <span className="type-num-sm text-text-on-ink">{source.length} lines</span>
        </div>
        <pre className="px-[28px] py-(--space-6) bg-bg-inverse rounded-b-[20px] type-num-sm overflow-x-auto">
          {source.map((line, i) => (
            <code key={i} id={`L${i + 1}`} className="flex scroll-mt-(--space-8)">
              <span className="w-[48px] shrink-0 pr-(--space-4) text-right text-brand-pango-light select-none" aria-hidden>
                {i + 1}
              </span>
              <span className="text-text-on-ink whitespace-pre">{line}</span>
            </code>
          ))}
        </pre>
      </section>

      <LandingFooter />
    </div>
  );
}
