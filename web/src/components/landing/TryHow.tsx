import Image from "next/image";
import { InView } from "@/components/motion/InView";
import { Words } from "@/components/motion/Words";
import { AttackInput } from "@/components/AttackInput";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Mark, type MarkKind } from "@/components/Mark";
import { Receipt } from "@/components/Receipt";
import { TrickTicket } from "@/components/TrickTicket";
import { sampleReceipts } from "@/lib/sample";

// "How Pango works" (Figma 50:599). The Try it stage lives in TryStage.tsx.
export function LandingHow() {
  return (
    <section id="how" className="flex flex-col gap-(--space-12) page-gutter py-[96px]" aria-label="How Pango works">
      <InView as="h2" className="type-h1 text-text-primary">
          <Words text="Three steps. Only the first one is AI." start={0} />
        </InView>
      <div className="flex gap-(--space-12) items-start">
        <div className="flex-1 flex flex-col gap-(--space-4)">
          <div className="relative h-[250px]">
            <div className="absolute left-[17.13px] top-[10px] h-[260.84px] w-[302.477px] flex items-center justify-center">
              <div className="rotate-3 w-[290px] flex flex-col gap-(--space-3) px-[20px] py-[18px] bg-bg-surface rounded-[20px] drop-shadow-card inset-shadow-highlight">
                <p className="flex justify-between items-center text-text-primary whitespace-nowrap">
                  <span className="type-body-strong">tNVDA target</span>
                  <span className="type-num-lg">35%</span>
                </p>
                <p className="type-label text-text-secondary">starting score 33% · 3 sources</p>
                <p className="flex flex-col gap-(--space-1) type-label text-text-primary whitespace-nowrap">
                  <span>· News: chip demand, Nov 18</span>
                  <span>· NVDA feed, 7 day trend</span>
                  <span>· Coinbase metadata</span>
                </p>
                <p className="flex flex-wrap gap-(--space-2)">
                  <Chip kind="proof">Hash matches on chain</Chip>
                  <Chip kind="test-money">Within band</Chip>
                </p>
              </div>
            </div>
          </div>
          <Step n="01" title="Pango sets targets, and shows its sources." text="Every target comes with its reasons, and the report is hashed on chain so anyone can check it." />
        </div>
        <div className="flex-1 flex flex-col gap-(--space-4)">
          <div className="relative h-[250px]">
            <div className="absolute left-[40px] top-[5.88px] h-[204.003px] w-[296.594px] flex items-center justify-center">
              <div className="-rotate-2 w-[290px] flex flex-col gap-(--space-3) px-[22px] py-[20px] bg-bg-surface rounded-[6px] drop-shadow-card inset-shadow-highlight">
                <p className="type-label-mono text-brand-pango">YOUR LIMITS</p>
                <p className="flex justify-between type-num-sm whitespace-nowrap">
                  <span className="text-text-secondary">per trade</span>
                  <span className="text-text-primary">100 tUSDC</span>
                </p>
                <p className="flex justify-between type-num-sm whitespace-nowrap">
                  <span className="text-text-secondary">buys a day</span>
                  <span className="text-text-primary">250 tUSDC</span>
                </p>
                <Image src="/hero/landing/slip-rule.svg" width={246} height={1.5} alt="" className="-mt-[1.5px] max-w-none" />
                <p className="flex gap-(--space-2) items-center type-body-strong text-text-primary whitespace-nowrap">
                  <Mark kind="allowance" size={22} />
                  Wallet ceiling 300 a day
                </p>
                <p className="type-label text-text-secondary">Free. You only sign.</p>
              </div>
            </div>
          </div>
          <Step n="02" title="You set the limits. Your money stays put." text="It stays in your own wallet. Pango can pull only what one trade needs, and you can revoke any time." />
        </div>
        <div className="flex-1 flex flex-col gap-(--space-4)">
          <div className="relative h-[250px]">
            <div className="absolute left-[30.38px] top-[60px] h-[120.869px] w-[289.077px] flex items-center justify-center">
              <div className="rotate-6 flex gap-(--space-3) items-center px-[18px] py-(--space-3) border-3 border-status-blocked rounded-[12px] text-status-blocked whitespace-nowrap">
                <Mark kind="blocked" size={36} />
                <p className="flex flex-col">
                  <span className="type-stamp-lg">BLOCKED</span>
                  <span className="type-label-mono">BY THE GUARD · 03:14</span>
                </p>
              </div>
            </div>
            <p className="absolute left-[70px] top-[190px] type-body-strong text-text-primary">Nothing left your wallet.</p>
          </div>
          <Step n="03" title="The guard checks every trade." text="Price, splits and limits are checked first. If one fails, nothing moves and you get a receipt." />
        </div>
      </div>
    </section>
  );
}

function Step({ n, title, text }: { n: string; title: string; text: string }) {
  return (
    <>
      <p className="type-num-lg text-text-primary">{n}</p>
      <h3 className="type-h3 text-text-primary">{title}</h3>
      <p className="type-body text-text-secondary">{text}</p>
    </>
  );
}
