import Link from "next/link";
import { Mark, type MarkKind } from "./Mark";
import type { ReceiptResult } from "./Receipt";

// Figma Receipt stub 29:656. One line per Attempt in the side panel. Click opens the full Receipt.
const looks: Record<ReceiptResult, { label: string; mark: MarkKind; tone: string }> = {
  executed: { label: "Executed", mark: "moved", tone: "text-status-moved-text" },
  blocked: { label: "Blocked", mark: "blocked", tone: "text-status-blocked" },
  checked: { label: "Checked, not sent", mark: "checked", tone: "text-text-primary" },
  sending: { label: "Sending", mark: "sending", tone: "text-status-waiting-text" },
  dropped: { label: "Dropped", mark: "unknown", tone: "text-text-primary" },
  unknown: { label: "Unknown error", mark: "unknown", tone: "text-text-primary" },
};

export type StubData = { attemptId: string; result: ReceiptResult; time: string; title: string; summary: string };

export function ReceiptStub({ attemptId, result, time, title, summary }: StubData) {
  const l = looks[result];
  return (
    <Link href={`/receipts/${attemptId}`} className="flex gap-(--space-3) items-start py-(--space-3) w-[312px] border-b border-border-default">
      <Mark kind={l.mark} size={24} />
      <div className="flex flex-col gap-[2px] flex-1 min-w-px">
        <p className="flex gap-(--space-2) items-center">
          <span className={`type-body-strong flex-1 ${l.tone}`}>{l.label}</span>
          <span className="type-num-sm text-text-secondary">{time}</span>
        </p>
        <p className="type-body text-text-primary">{title}</p>
        <p className="type-label text-text-secondary">{summary}</p>
      </div>
    </Link>
  );
}
