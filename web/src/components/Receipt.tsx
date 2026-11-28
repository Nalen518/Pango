import Image from "next/image";
import { Mark, type MarkKind } from "./Mark";
import { Mascot, type MascotPose } from "./Mascot";
import { m } from "@/lib/motion";

// Figma Receipt 25:1168. Paper receipt for one Attempt (API-CONTRACT 4.3), 360 px.
export type ReceiptResult = "executed" | "blocked" | "checked" | "sending" | "dropped" | "unknown";
/** [label, value, tone]. Tone "blocked" colours the value red (only the guard's refusal). */
export type ReceiptRow = [string, string, "blocked"?];

export type ReceiptData = {
  result: ReceiptResult;
  id: string;
  date: string;
  time: string;
  mode: "live" | "proof" | "simulated";
  proposed: ReceiptRow[];
  factCheck: ReceiptRow[];
  guardCheck: ReceiptRow[];
  wallet: ReceiptRow[];
  proof?: { label: "proof" | "pending"; hash: string; href?: string };
  next: string;
  /** A real attempt from the agent: drops the "sample" label. */
  live?: boolean;
};

const stamps: Record<
  ReceiptResult,
  { title: string; sub: string; mark: MarkKind; look: string; small?: boolean; pose: MascotPose }
> = {
  executed: { title: "EXECUTED", sub: "ON CHAIN", mark: "moved", look: "border-status-moved text-status-moved-text", pose: "Walking" },
  blocked: { title: "BLOCKED", sub: "BY THE GUARD", mark: "blocked", look: "border-status-blocked text-status-blocked", pose: "Curled" },
  checked: { title: "CHECKED, NOT SENT", sub: "NOTHING SENT", mark: "checked", look: "border-text-primary text-text-primary", small: true, pose: "Curled" },
  sending: { title: "SENDING", sub: "WAITING FOR BLOCK", mark: "sending", look: "border-status-waiting-text text-status-waiting-text", pose: "Walking" },
  dropped: { title: "DROPPED", sub: "NOTHING MOVED", mark: "unknown", look: "border-text-primary text-text-primary", pose: "Walking" },
  unknown: { title: "UNKNOWN ERROR", sub: "SEE THE TRANSACTION", mark: "unknown", look: "border-text-primary text-text-primary", small: true, pose: "Curled" },
};

/** Receipt print (MOTION.md): the paper drops 80 px, then each line drops 6 px in turn, a pause before 03, the stamp
 *  thumps, then proof, next and the mascot peek. "standalone" is Figma 101:577 (Console, Receipt detail);
 *  "stage" is the Landing Try it loop, Figma 104:416, where the paper arrives 2.4 s into the 8 s trick. */
const plans = {
  standalone: { start: 0, step: 80, pause: 400, stamp: 230, proof: 450, next: 80, peek: 180 },
  stage: { start: 2400, step: 50, pause: 300, stamp: 150, proof: 450, next: 50, peek: 50 },
};
export type ReceiptPrint = keyof typeof plans;
/** Motion props for printed line i (0 is the header). Empty when the receipt is not printing. */
type Line = (i: number) => { className: string; style?: React.CSSProperties };

function Rule({ line, i }: { line: Line; i: number }) {
  const l = line(i);
  return <Image src="/icons/dotted-rule.svg" width={312} height={1.5} alt="" aria-hidden className={`w-[312px] h-[1.5px] -mt-[1.5px] ${l.className}`} style={l.style} />;
}

function Section({ title, rows, line, i }: { title: string; rows: ReceiptRow[]; line: Line; i: number }) {
  const head = line(i);
  return (
    <section className="flex flex-col gap-(--space-2) w-[312px]">
      <h3 className={`type-label-mono text-brand-pango ${head.className}`} style={head.style}>
        {title}
      </h3>
      <dl className="flex flex-col gap-(--space-2)">
        {rows.map(([label, value, tone], k) => {
          const l = line(i + 1 + k);
          return (
            <div key={label} className={`type-num-sm flex gap-(--space-4) justify-between ${l.className}`} style={l.style}>
              <dt className="text-text-secondary whitespace-nowrap">{label}</dt>
              {/* One line, right aligned; a value that is too long spills left into the gap, as in Figma.
                  shortcut: assumes short values, phase 5 must shorten long prompts before the "said" row. */}
              <dd className={`flex-1 min-w-0 flex justify-end whitespace-nowrap ${tone === "blocked" ? "text-status-blocked" : "text-text-primary"}`}>{value}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/** printing: the Console Running frame (62:1030), only the header and section 01 are out yet.
 *  print: play the print animation on mount (a new attempt arrived); omit for a still receipt. */
export function Receipt({ data, showMascot = true, printing, print }: { data: ReceiptData; showMascot?: boolean; printing?: boolean; print?: ReceiptPrint }) {
  const s = stamps[data.result];
  const plan = print && plans[print];
  // Line indices down the paper: 3 header lines, then rule, section, rule, section ... (Figma print order).
  const i01 = 4;
  const i02 = i01 + data.proposed.length + 2;
  const i03 = i02 + data.factCheck.length + 2;
  const i04 = i03 + data.guardCheck.length + 2;
  const iEnd = i04 + data.wallet.length + 1;
  const lineAt = (i: number) => (plan ? plan.start + 450 + plan.step * i + (i >= i03 ? plan.pause : 0) : 0);
  const line: Line = (i) => (plan ? { className: "m-in", style: m({ d: lineAt(i), f: 160, y: -6 }) } : { className: "" });
  const stampAt = lineAt(iEnd) + (plan?.stamp ?? 0);
  const proofAt = stampAt + (plan?.proof ?? 0);
  const nextAt = proofAt + (plan?.next ?? 0);
  const peekAt = nextAt + (plan?.peek ?? 0);
  const at = (v: Parameters<typeof m>[0]) => (plan ? { className: "m-in", style: m(v) } : { className: "" });
  const head = [line(0), line(1), line(2)];
  return (
    <article
      className={`relative flex flex-col w-[360px] drop-shadow-card ${plan ? "m-in" : ""}`}
      style={plan ? m({ d: plan.start, f: 200, t: 400, y: -80 }) : undefined}
      aria-label={`Receipt ${data.id}, ${s.title.toLowerCase()}`}
    >
      <div className="bg-bg-surface inset-shadow-highlight rounded-t-[6px] flex flex-col gap-(--space-4) items-start pt-[28px] pb-[20px] px-[24px]">
        <header className="flex flex-col gap-(--space-1) items-center w-full text-center">
          <p className={`flex gap-(--space-2) items-center type-wordmark text-text-primary ${head[0].className}`} style={head[0].style}>
            <Mark kind="pango" size={22} />
            PANGO GUARD
          </p>
          <p className={`type-num-sm text-text-secondary ${head[1].className}`} style={head[1].style}>
            receipt {data.id} · {data.date} {data.time} UTC
          </p>
          <p className={`type-num-sm text-text-secondary ${head[2].className}`} style={head[2].style}>
            Base Sepolia test network · {data.mode}{data.live ? "" : " · sample"}
          </p>
        </header>
        <Rule line={line} i={3} />
        <Section title="01 · AGENT PROPOSED" rows={data.proposed} line={line} i={i01} />
        <Rule line={line} i={i02 - 1} />
        {!printing && (
          <>
            <Section title="02 · FACT CHECK" rows={data.factCheck} line={line} i={i02} />
            <Rule line={line} i={i03 - 1} />
            <Section title="03 · GUARD CHECK" rows={data.guardCheck} line={line} i={i03} />
            <Rule line={line} i={i04 - 1} />
            <Section title="04 · YOUR WALLET" rows={data.wallet} line={line} i={i04} />
            <Rule line={line} i={iEnd} />
            {/* Figma pads 10/14 around the rotated stamp's bounding box; CSS lays out the unrotated stamp,
                so the 10.5 px the 5° tilt adds above and below (for a 243 px stamp) is added here. */}
            <div className="flex justify-center w-full pt-[20.5px] pb-[24.5px]">
              {(() => {
                const st = at({ d: stampAt, f: 100, t: 450, s: 0.6, spring: true });
                return (
                  <div className={`rotate-5 opacity-92 border-3 rounded-[10px] flex gap-(--space-2) items-center px-[14px] py-(--space-2) ${s.look} ${st.className}`} style={st.style}>
                    <Mark kind={s.mark} size={26} />
                    <div className="flex flex-col whitespace-nowrap">
                      <p className={s.small ? "type-wordmark" : "type-stamp"}>{s.title}</p>
                      <p className="type-label-mono">
                        {s.sub} · {data.time}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
            {(() => {
              const pr = at({ d: proofAt, f: 160, y: -6 });
              return (
                data.proof && (
                  <a href={data.proof.href ?? "#"} className={`flex gap-(--space-2) items-center type-num-sm text-proof-link underline whitespace-pre ${pr.className}`} style={pr.style}>
                    <Mark kind="proof" size={16} />
                    {`${data.proof.label}  ${data.proof.hash}`}
                  </a>
                )
              );
            })()}
            {(() => {
              const nx = at({ d: nextAt, f: 160, y: -6 });
              return (
                <p className={`type-body text-text-primary ${nx.className}`} style={nx.style}>
                  {data.next}
                </p>
              );
            })()}
          </>
        )}
      </div>
      <Image src="/icons/scale-tear.svg" width={360} height={12} alt="" aria-hidden />
      {printing && (
        <p className="absolute left-[24px] bottom-[10px] type-label-mono text-text-secondary">
          printing <span className="m-blink">|</span>
        </p>
      )}
      {showMascot && !printing && (() => {
        const pk = at({ d: peekAt, f: 150, t: 600, y: 40, spring: true });
        return <Mascot pose={s.pose} size={104} className={`absolute left-[296px] bottom-[-30px] ${pk.className}`} style={pk.style} />;
      })()}
    </article>
  );
}
