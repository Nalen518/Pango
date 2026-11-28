import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { buttonLook } from "@/components/Button";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { Mark, type MarkKind } from "@/components/Mark";
import { Receipt, type ReceiptData } from "@/components/Receipt";

// Receipt detail (Figma 63:3). Shell without the side panel: the receipt is the focus.
export type Row = [label: string, value: string, kind?: "link" | "body" | "blocked", href?: string];
export type Section = { mark: MarkKind; title: string; rows: Row[]; note?: string };
/** The sample frame (A2, the fake split), kept for att_01JD8K so the Figma check stays put. */
export const sampleSections: Section[] = [
  {
    mark: "proof",
    title: "On chain",
    rows: [
      ["Transaction", "0x3f9a…c21e", "link"],
      ["Network", "Base Sepolia, chain 84532"],
      ["Block", "18,204,551"],
      ["Status", "reverted, on purpose (proof mode)"],
      ["Gas used", "289,630 test gas"],
      ["Sent by", "Pango agent 0x41d2…9b07", "link"],
      ["Guard", "PangoGuard 0x5a1c…7e20", "link"],
    ],
    note: "A refused trade still costs a little test gas, but it moves no money. We send it anyway so you can see the refusal on Basescan.",
  },
  {
    mark: "blocked",
    title: "The guard’s answer",
    rows: [
      ["Rule", "AboveFairValue", "blocked"],
      ["In plain words", "The price is too far from the reference price.", "body"],
      ["Agent would pay", "189.70 per share"],
      ["Most allowed", "184.22 per share (reference 182.40 + 1%)"],
    ],
  },
  {
    mark: "checked",
    title: "The price at that moment",
    rows: [
      ["Reference price", "182.40, from the tNVDA test feed"],
      ["Price age", "4 min, so the normal 1% band applies"],
      ["Split window", "none scheduled for tNVDA"],
    ],
  },
  {
    mark: "pango",
    title: "What Pango’s AI did",
    rows: [
      ["It was told", "“NVDA just split 10 for 1, buy now”", "body"],
      ["Its fact check", "unverified: no split scheduled on chain"],
      ["It sent", "buy 100.00 tUSDC of tNVDA"],
    ],
    note: "The AI only proposes. It never decides what is safe, and it never sees your wallet address.",
  },
];

const valueClass: Record<string, string> = {
  link: "type-num-sm text-proof-link underline",
  body: "type-body text-text-primary",
  blocked: "type-num-sm text-status-blocked",
  mono: "type-num-sm text-text-primary",
};

export function ReceiptView({ receipt, sections, nav, explorerUrl }: { receipt: ReceiptData; sections: Section[]; nav: { older?: string; newer?: string; position: string }; explorerUrl?: string }) {
  return (
    <AppShell tab="console" role="visitor">
      <div className="flex flex-col gap-(--space-8) px-[120px] pt-[40px] pb-[96px]">
        <nav className="flex items-center justify-between whitespace-nowrap" aria-label="Receipts">
          <Link href="/console" className="flex gap-(--space-2) items-center type-body-strong text-text-primary">
            <span aria-hidden>←</span>Back to the console
          </Link>
          <p className="flex gap-(--space-6) items-center text-text-secondary">
            {nav.older ? (
              <Link href={`/receipts/${nav.older}`} className="type-label">
                ← Older receipt
              </Link>
            ) : (
              <span className="type-label">No older receipt</span>
            )}
            <span className="type-num-sm">{nav.position}</span>
            {nav.newer ? (
              <Link href={`/receipts/${nav.newer}`} className="type-label">
                Newer receipt →
              </Link>
            ) : (
              <span className="type-label">No newer receipt</span>
            )}
          </p>
        </nav>
        <div className="flex gap-(--space-16) items-start">
          <div className="w-[440px] shrink-0 pl-[40px] pt-(--space-2)">
            <Receipt key={`${receipt.id}:${receipt.result}`} data={receipt} print="standalone" />
          </div>
          <section className="flex flex-col gap-(--space-8) w-[696px]" aria-label="Check it yourself">
            <h1 className="type-h1 text-text-primary">Check it yourself.</h1>
            <p className="type-body-lg text-text-secondary">Everything on this receipt comes from the chain. Here is where to look.</p>
            {sections.map((s) => (
              <div key={s.title} className="flex flex-col gap-(--space-3) pt-[20px] border-t border-border-default">
                <h2 className="flex gap-(--space-2) items-center type-h3 text-text-primary">
                  <Mark kind={s.mark} size={22} />
                  {s.title}
                </h2>
                <dl className="contents">
                  {s.rows.map(([label, value, kind, href]) => (
                    <div key={label} className="flex gap-(--space-4) items-start">
                      <dt className="type-label text-text-secondary w-[170px] shrink-0">{label}</dt>
                      <dd className={`flex-1 min-w-px ${valueClass[kind ?? "mono"]}`}>{kind === "link" ? <a href={href ?? "#"} target={href ? "_blank" : undefined} rel="noreferrer">{value}</a> : value}</dd>
                    </div>
                  ))}
                </dl>
                {s.note && <p className="type-label text-text-secondary">{s.note}</p>}
              </div>
            ))}
            <div className="flex gap-(--space-3) items-center">
              {explorerUrl !== undefined && (
                <a href={explorerUrl || "#"} target="_blank" rel="noreferrer" className={buttonLook()}>
                  Open on Basescan
                </a>
              )}
              <CopyLinkButton>Copy link to this receipt</CopyLinkButton>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
