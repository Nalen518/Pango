import type { MascotPose } from "./Mascot";
import { PoseMascot } from "./motion/PoseMascot";
import { m } from "@/lib/motion";
import { ReceiptStub, type StubData } from "./ReceiptStub";

// Figma Side panel 30:1387. Console only (DD42). 360 x 900 sunken column.
// Pose follows chain state (API-CONTRACT 5); the caption says the same state in words.
/** [label, value, tone]. Tone "waiting" is amber words (old price, split close). */
export type PanelRow = [string, string, "waiting"?];

export type SidePanelData =
  | { loading: true }
  | {
      loading?: false;
      pose: MascotPose;
      caption: string;
      wallet: PanelRow[];
      /** Share of the daily buy limit used, 0 to 1. Drawn as the bar under "Bought today". */
      bought: number;
      stubs: StubData[];
      /** The first stub just arrived (GET /attempts): it slides in at the top and the others move down (Figma 108:1145).
       *  The caller remounts the list (a new key) for each arrival. */
      fresh?: boolean;
    };

const heading = "type-num-sm text-brand-pango-dark";

export function SidePanel(props: SidePanelData) {
  return (
    <aside className="bg-bg-sunken flex flex-col gap-(--space-6) items-start min-h-[900px] w-[360px] shrink-0 p-(--space-6) overflow-clip" aria-label="Pango and your wallet">
      {props.loading ? (
        <>
          <div className="flex flex-col gap-(--space-2) items-center w-full">
            <span className="bg-border-default h-[150px] w-[180px] rounded-md" />
            <span className="bg-border-default h-[12px] w-[120px] rounded-md" />
            <p className="type-body text-text-primary text-center">Reading your account on Base Sepolia.</p>
          </div>
          <div className="flex flex-col gap-(--space-2) w-full">
            <p className={heading}>YOUR WALLET</p>
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="bg-border-default h-[12px] w-full rounded-sm" />
            ))}
          </div>
          <div className="flex flex-col w-full">
            <p className={`${heading} pb-(--space-1)`}>LATEST RECEIPTS</p>
            <p className="type-label text-text-secondary">No receipts yet.</p>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-(--space-2) items-center w-full">
            <PoseMascot pose={props.pose} size={180} />
            <p className="type-body text-text-primary text-center">{props.caption}</p>
          </div>
          <div className="flex flex-col gap-(--space-2) w-full">
            <p className={heading}>YOUR WALLET</p>
            {props.wallet.map(([label, value, tone]) => (
              <div key={label} className="contents">
                <p className="flex gap-(--space-3) justify-between w-full">
                  <span className="type-label text-text-secondary whitespace-nowrap">{label}</span>
                  <span className={`type-num-sm flex-1 text-right ${tone === "waiting" ? "text-status-waiting-text" : "text-text-primary"}`}>{value}</span>
                </p>
                {label === "Bought today" && (
                  <span className="bg-border-default h-[6px] w-full rounded-full overflow-clip">
                    <span className="block bg-brand-pango h-full rounded-full" style={{ width: `${props.bought * 100}%` }} />
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-col w-full">
            <p className="flex gap-(--space-2) items-center pb-(--space-1)">
              <span className={`${heading} flex-1`}>LATEST RECEIPTS</span>
              <span className="type-caption text-text-secondary">live</span>
            </p>
            {props.stubs.map((s, i) => (
              <div key={i} className={props.fresh ? "m-in" : undefined} style={props.fresh ? m(i === 0 ? { f: 240, y: -16 } : { f: 0, t: 240, y: -101 }) : undefined}>
                <ReceiptStub {...s} />
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
