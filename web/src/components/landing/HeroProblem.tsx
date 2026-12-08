import Image from "next/image";
import Link from "next/link";
import { buttonLook } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Mark, type MarkKind } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { Words } from "@/components/motion/Words";
import { ADDR } from "@/lib/chain";
import { m } from "@/lib/motion";

// Landing hero (Figma 31:22) and the problem band (32:117). Hero motion: Figma 103:318, plays once on load.
const L = "/hero/landing";
const glass = "bg-bg-glass backdrop-blur-[6px] drop-shadow-glass";

const checks: [MarkKind, string, string, number, number][] = [
  ["passed", "Fair price only", "within 1% of the reference", 760, 190],
  ["waiting", "Pauses around a split", "1 h before and after it takes effect", 1110, 170],
  ["owner", "Your limits", "100 per trade, 250 a day", 740, 560],
  ["allowance", "Your money stays in your wallet", "Pango pulls only what a trade needs", 1100, 600],
];

export function LandingHero() {
  return (
    <section className="relative h-[820px] overflow-hidden bg-bg-page" aria-label="Pango">
      {/* Full-bleed art (like hellonear): positions are Figma's, measured from the centred 1440 frame (50% - 720 px),
          and the two mounds stretch to reach the screen edges on wider screens. At 1440 this is exactly Figma. */}
      <Image src={`${L}/sun.svg`} width={600} height={600} alt="" className="absolute top-[20px] max-w-none" style={{ left: "calc(50% + 60px)" }} />
      <Image
        src={`${L}/mound.svg`}
        width={1300}
        height={520}
        alt=""
        className="absolute top-[600px] h-[520px] max-w-none"
        style={{ left: "calc(50% - 160px)", width: "max(1300px, calc(50% + 160px))" }}
      />
      <Image
        src={`${L}/mound-back.svg`}
        width={900}
        height={360}
        alt=""
        className="absolute top-[700px] h-[360px] max-w-none"
        style={{ left: "min(calc(50% - 920px), 0px)", width: "calc(50% - 20px - min(calc(50% - 920px), 0px))" }}
      />

      <nav className={`absolute left-[80px] right-[80px] top-[24px] z-10 flex items-center justify-between pl-(--space-6) pr-(--space-2) py-(--space-2) rounded-full ${glass}`} aria-label="Landing">
          <Link href="/" aria-label="Pango, back to the home page" className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
            <Mark kind="pango" size={28} />
            Pango
          </Link>
          <p className="flex gap-(--space-8) items-center type-label text-text-primary whitespace-nowrap">
            <a href="#how">How it works</a>
            <a href="#try">Try it</a>
            <a href="#problem">The problem</a>
          </p>
          <p className="flex gap-(--space-2) items-center">
            <Link href="/setup" className={buttonLook("ghost")}>
              Connect wallet
            </Link>
            <Link href="/console" className={buttonLook()}>
              Try to trick Pango
            </Link>
          </p>
        </nav>

      <div className="relative mx-auto h-full w-[1440px]">
        <div className="absolute left-[120px] top-[200px] w-[600px] flex flex-col gap-(--space-6) items-start">
          <span className="m-in" style={m({ d: 720, f: 300, y: 12 })}>
            <Chip kind="network" />
          </span>
          <h1 className="type-display text-text-primary">
            <Words text="A stock agent that can’t be talked into overpaying." />
          </h1>
          <p className="type-body-lg text-text-secondary m-in" style={m({ d: 800, f: 300, y: 12 })}>
            Pango keeps the stock portfolio you chose on target. Your money stays in your own wallet, and a guard on Base checks every trade, so a fake headline can’t make it overpay.
          </p>
          <p className="flex gap-(--space-3) items-center m-in" style={m({ d: 880, f: 300, y: 12 })}>
            <Link href="/console" className={buttonLook()}>
              Try to trick Pango
            </Link>          </p>
          <div className="flex flex-col gap-(--space-2) m-in" style={m({ d: 960, f: 300, y: 12 })}>
            <p className="flex gap-(--space-2) items-center type-label text-text-secondary">
              <Mark kind="checked" size={16} />
              No wallet needed to try it.
            </p>
            <a href={`https://sepolia.basescan.org/address/${ADDR.guard}`} className="flex gap-(--space-2) items-center type-label text-proof-link underline">
              <Mark kind="proof" size={16} />
              Every refusal is a real transaction on Base Sepolia.
            </a>
          </div>
        </div>

        {/* Idle breathe starts once the check cards are in (1.6 s). */}
        <Mascot pose="Walking" size={520} className="absolute left-[800px] top-[210px] m-breathe" style={{ "--md": "1600ms" } as React.CSSProperties} />
        {checks.map(([mark, title, sub, left, top], i) => (
          <div key={title} className={`m-in absolute flex gap-(--space-3) items-center pl-[14px] pr-[20px] py-(--space-3) rounded-lg ${glass}`} style={{ left, top, ...m({ d: 500 + i * 80, f: 300, t: 600, y: 32 }) }}>
            <Mark kind={mark} size={28} />
            <p className="flex flex-col gap-[2px] whitespace-nowrap">
              <span className="type-body-strong text-text-primary">{title}</span>
              <span className="type-label text-text-secondary">{sub}</span>
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function LandingProblem() {
  return (
    <section id="problem" className="flex gap-(--space-16) items-center page-gutter py-[128px] bg-bg-inverse" aria-label="The problem">
      <div className="relative h-[300px] w-[520px] shrink-0" role="img" aria-label="Chart: the NVDA reference price stays flat for 49 h from Friday close, then Monday opens 2.5% higher.">
        <Image src={`${L}/freeze-chart.svg`} width={520} height={300} alt="" className="absolute inset-0" />
        <p className="absolute left-[90px] top-[270px] type-num-sm text-text-on-ink">Fri close</p>
        <p className="absolute left-[395px] top-[270px] type-num-sm text-text-on-ink">Mon open</p>
        <p className="absolute left-[220px] top-[124px] type-label text-text-on-ink">flat for 49 h</p>
        <p className="absolute left-[440px] top-[70px] type-num-sm text-brand-pango-light">+2.5%</p>
      </div>
      <div className="flex-1 min-w-px flex flex-col gap-(--space-6) items-start">
        <p className="type-num-sm text-brand-pango-light">MEASURED ON BASE MAINNET, READ ONLY</p>
        <div className="flex gap-(--space-12) items-end text-text-on-ink">
          <p className="flex flex-col gap-(--space-2) w-[260px]">
            <span className="type-num-display">49 h</span>
            <span className="type-body">the NVDA price feed stood still over the Nov 13 to 16 weekend</span>
          </p>
          <p className="flex flex-col gap-(--space-2) w-[260px]">
            <span className="type-num-display">+2.5%</span>
            <span className="type-body">where NVDA reopened on Monday</span>
          </p>
        </div>
        <p className="type-body-lg text-text-on-ink">
          Tokenized stocks trade all weekend, but the reference price stops. An agent that believes a fake headline can be talked into paying that gap. Pango’s guard won’t let it.
        </p>
        <p className="type-label text-text-on-ink">
          We have not measured onchain prices drifting from the frozen feed. The demo shows the guard’s answer with our own test pool.
        </p>
        <a href="#" className="flex gap-(--space-2) items-center type-label text-text-on-ink underline">
          <Mark kind="proof" size={16} />
          Source: Coinbase NVDA price feed on Base mainnet, read on Nov 16, 2026
        </a>
      </div>
    </section>
  );
}
