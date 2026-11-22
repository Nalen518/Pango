import Image from "next/image";
import { AppShell, type Role } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Mark } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { Notice } from "@/components/Notice";
import { PangoCapsule } from "@/components/PangoCapsule";

// Research (Figma 73:3 Visitor, 93:216 Hash does not match). Explainable targets with sources, never a way to make money.
const H = "/hero/research";
const onChain = "0x7c1e…a94b";
const fetched = "0x41f0…9c2d";

const notes: [left: number, top: number, w: number, h: number, rot: string, title: string, sub: string, pin: [number, number]][] = [
  [36.13, 50, 213.585, 84.889, "rotate-3", "NVDA feed", "7 day trend +3.1%", [138, 46]],
  [40, 157.67, 212.455, 81.284, "-rotate-2", "News: chip demand", "Nov 18", [138, 161]],
  [266.65, 90, 213.222, 103.27, "rotate-2", "News: data center orders", "Nov 17", [368, 86]],
  [38.06, 280, 211.865, 79.472, "rotate-[1.5deg]", "AAPL feed", "7 day trend +0.8%", [138, 276]],
  [270, 264.01, 213.585, 84.889, "-rotate-3", "News: phone sales", "Nov 18", [368, 271]],
];
const threads: [string, number, number, number, number][] = [
  ["thread-1", 250, 80, 470, 86.256],
  ["thread-2", 250, 156, 470, 48.035],
  ["thread-3", 480, 120, 240, 49.793],
  ["thread-4", 250, 300, 470, 32.667],
  ["thread-5", 480, 300, 240, 32.667],
];

function Hero({ verified }: { verified: boolean }) {
  return (
    <div className="relative h-[420px] w-[1200px]" role="img" aria-label="Evidence board: five source notes threaded to the two 35% targets.">
      <span className="absolute left-0 top-[10px] h-[400px] w-[1200px] rounded-[24px] bg-bg-sunken border border-border-default" />
      {threads.map(([f, l, t, w, h]) => (
        <Image key={f} src={`${H}/${f}.svg`} width={w} height={h} alt="" className="absolute max-w-none" style={{ left: l, top: t, width: w + 2.5, height: h + 2.5, margin: "-1.25px" }} />
      ))}
      {notes.map(([l, t, w, h, rot, title, sub, pin]) => (
        <div key={title} className="absolute flex items-center justify-center" style={{ left: l, top: t, width: w, height: h }}>
          <div className={`${rot} shrink-0 w-[210px] flex flex-col gap-(--space-1) px-[14px] pt-[18px] pb-(--space-3) rounded-[4px] bg-bg-surface shadow-card`}>
            <p className="type-body-strong text-text-primary">{title}</p>
            <p className="type-label text-text-secondary whitespace-nowrap">{sub}</p>
          </div>
          <Image src={`${H}/pin.svg`} width={14} height={14} alt="" className="absolute" style={{ left: pin[0] - l, top: pin[1] - t }} />
        </div>
      ))}
      {[60, 220].map((top, i) => (
        <div key={top}>
          <div className="absolute left-[700px] flex flex-col gap-[2px] px-[22px] pt-[22px] pb-(--space-4) bg-bg-surface border-2 border-border-strong rounded-sm shadow-card-raised" style={{ top }}>
            <p className="type-label-mono text-text-secondary whitespace-nowrap">{i ? "tAAPL" : "tNVDA"} target</p>
            <p className="type-num-display text-text-primary">35%</p>
          </div>
          <Image src={`${H}/pin-target.svg`} width={16} height={16} alt="" className="absolute left-[768.5px]" style={{ top: top - 6 }} />
        </div>
      ))}
      <div className="absolute left-[944.33px] top-[60px] h-[75.248px] flex items-center justify-center" style={{ width: verified ? 193.423 : 333.886 }}>
        <div className="rotate-5 shrink-0 flex flex-col gap-[2px] px-[14px] py-(--space-2) border-[2.5px] border-dashed border-border-strong rounded-[10px]">
          <p className="flex gap-[6px] items-center type-label-mono text-text-primary whitespace-nowrap">
            <Mark kind={verified ? "proof" : "unknown"} size={16} />
            {verified ? "HASH MATCHES" : "HASH DOES NOT MATCH"}
          </p>
          <p className="type-num-sm text-text-primary whitespace-nowrap">{verified ? `${onChain} on chain` : `${onChain} on chain, ${fetched} here`}</p>
        </div>
      </div>
      <Mascot pose="Walking" size={150} className="absolute left-[1000px] top-[250px]" />
    </div>
  );
}

type Weight = {
  sym: string;
  name: string;
  start: number;
  ai: number;
  final: number;
  band: [number, number];
  reason: string;
  sources: string[];
};
const weights: Weight[] = [
  {
    sym: "tNVDA",
    name: "Pango Test NVDA, not NVIDIA stock",
    start: 33,
    ai: 35,
    final: 35,
    band: [23, 43],
    reason: "Price trend over 7 days is stronger than tAAPL, and two news items point to steady chip demand. Moved up 2 points, still well under the 40% bound.",
    sources: ["NVDA feed, 7 day trend +3.1%", "News: chip demand, Nov 18", "News: data center orders, Nov 17"],
  },
  {
    sym: "tAAPL",
    name: "Pango Test AAPL, not Apple stock",
    start: 37,
    ai: 35,
    final: 35,
    band: [27, 47],
    reason: "Steadier price and a smaller premium over NAV. Trimmed 2 points so the two stocks stay close to even.",
    sources: ["AAPL feed, 7 day trend +0.8%", "News: phone sales, Nov 18"],
  },
];

/** Band rail: 0 to 50% across 600 px (12 px a point). Bounds 10 to 40%. */
const bx = (pct: number) => pct * 12;

function WeightBlock({ w }: { w: Weight }) {
  return (
    <div className="flex flex-col gap-(--space-4) pt-[20px] border-t border-border-default">
      <p className="flex gap-(--space-3) items-end whitespace-nowrap">
        <span className="type-body-strong text-text-primary">{w.sym}</span>
        <span className="type-label text-text-secondary">{w.name}</span>
      </p>
      <div className="flex gap-(--space-8) items-center">
        <div className="flex gap-(--space-3) items-end whitespace-nowrap">
          <p className="flex flex-col gap-[2px] text-text-secondary">
            <span className="type-num">{w.start}%</span>
            <span className="type-caption">starting score</span>
          </p>
          <span className="type-body-strong text-text-secondary" aria-hidden>
            →
          </span>
          <p className="flex flex-col gap-[2px] text-text-secondary">
            <span className="type-num">{w.ai}%</span>
            <span className="type-caption">AI proposal</span>
          </p>
          <span className="type-body-strong text-text-secondary" aria-hidden>
            →
          </span>
          <p className="flex flex-col gap-[2px]">
            <span className="type-num-lg text-text-primary">{w.final}%</span>
            <span className="type-caption text-text-secondary">final</span>
          </p>
        </div>
        <div className="relative h-[50px] w-[600px]" aria-label={`AI band ${w.band[0]} to ${w.band[1]}%, final ${w.final}%`}>
          <span className="absolute left-0 top-[23px] h-[10px] w-[600px] rounded-full bg-bg-sunken" />
          <span className="absolute top-[23px] h-[10px] rounded-[3px] bg-brand-pango-light" style={{ left: bx(w.band[0]), width: bx(w.band[1] - w.band[0]) }} />
          <span className="absolute left-[120px] top-[18px] h-[20px] w-[360px] rounded-[6px] border-[1.5px] border-dashed border-border-strong" />
          <span className="absolute top-[17px] h-[22px] w-[2px] bg-text-secondary" style={{ left: bx(w.start) - 1 }} />
          <Image src={`${H}/band-dot.svg`} width={14} height={14} alt="" className="absolute top-[21px]" style={{ left: bx(w.final) - 7 }} />
          <p className="absolute top-[-10px] type-caption text-text-secondary whitespace-nowrap" style={{ left: bx(w.band[0]) }}>
            AI band {w.band[0]} to {w.band[1]}%
          </p>
        </div>
      </div>
      <p className="type-body text-text-primary">{w.reason}</p>
      <p className="flex flex-wrap gap-x-(--space-4) gap-y-[6px] items-center">
        {w.sources.map((s) => (
          <a key={s} href="#" className="flex gap-[6px] items-center type-label text-proof-link underline whitespace-nowrap">
            <Mark kind="proof" size={14} />
            {s}
          </a>
        ))}
      </p>
    </div>
  );
}

const signals: [string, string, string][] = [
  ["Price trend, 7 days", "+3.1%", "+0.8%"],
  ["Premium over NAV", "0.2%", "0.1%"],
  ["Split or dividend soon", "none", "none"],
  ["News items read", "2", "1"],
];
const steps = [
  "Download the report. These are the exact bytes Pango hashed.",
  "Hash it with keccak256 and compare with the hash on chain.",
  "Run score rule v1 on the report’s data. You get 33% and 37%.",
  "Check each final weight is within 10 points of that and inside the bounds.",
];

export function ResearchView({ role, verified }: { role: Role; verified: boolean }) {
  return (
    <AppShell tab="research" role={role} capsule={<PangoCapsule words={verified ? "All clear" : "Report not verified"} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">Why these targets.</h1>
          <p className="type-body-lg text-text-secondary">
            A fixed scoring rule sets a starting point. The AI may move each weight up to 10 points, with a reason and its sources. Your bounds are the hard edges.
          </p>
        </header>

        {!verified && (
          <Notice
            mark="unknown"
            title="This report is not the one Pango committed on chain."
            happened={`The report we fetched hashes to ${fetched}. The hash on chain is ${onChain}. Someone or something changed the report after the targets were set.`}
            next="Don’t rely on the reasons below. Download the report and check it yourself, or wait for Pango to post the right one."
            money="Nothing changes. The targets on chain and your limits still hold. The guard enforces your bounds whatever the report says."
          />
        )}

        <Hero verified={verified} />

        <section className="flex gap-(--space-8) items-center" aria-label="Proof">
          <div className="flex-1 flex flex-col gap-(--space-2) items-start">
            {verified ? (
              <Chip kind="proof">Hash matches on chain</Chip>
            ) : (
              <span className="type-label inline-flex items-center gap-(--space-1) px-(--space-3) py-(--space-1) rounded-full bg-bg-sunken border border-border-default text-text-primary whitespace-nowrap">
                <Mark kind="unknown" size={16} />
                Hash does not match
              </span>
            )}
            <div className="flex gap-(--space-6) whitespace-nowrap">
              <p className="flex flex-col gap-[2px]">
                <span className="type-caption text-text-secondary">On chain</span>
                <span className="type-num text-text-primary">{onChain}</span>
              </p>
              <p className="flex flex-col gap-[2px]">
                <span className="type-caption text-text-secondary">This report</span>
                <span className={`type-num text-text-primary ${verified ? "" : "underline"}`}>{verified ? onChain : fetched}</span>
              </p>
            </div>
          </div>
          <div className="flex-1 flex flex-col gap-(--space-2) items-start">
            <Chip kind="test-money">{verified ? "Every weight within its band" : "Band check skipped"}</Chip>
            <p className="type-num-sm text-text-secondary whitespace-nowrap">Score rule v1 · set Nov 19, 03:02 UTC · AI band ±10 points</p>
          </div>
        </section>

        <section className="flex gap-(--space-4) items-start pt-(--space-6) border-t border-border-default" aria-label="Pango’s thesis">
          <Mark kind="pango" size={32} />
          <div className="flex-1 flex flex-col gap-(--space-2)">
            <p className="type-label-mono text-brand-pango">{verified ? "PANGO’S THESIS" : "PANGO’S THESIS, AS FETCHED, NOT VERIFIED"}</p>
            <p className="type-h3 text-text-primary">
              “Keep the two stocks close to even, with a little more tNVDA while its price trend holds. Keep 30% in test dollars so rebalancing has room to work.”
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-(--space-8)" aria-label="How each weight was built">
          <h2 className="type-h3 text-text-primary">How each weight was built</h2>
          {!verified && (
            <p className="flex gap-[6px] items-center type-label text-text-primary">
              <Mark kind="unknown" size={16} />
              Shown as fetched. Not verified.
            </p>
          )}
          {weights.map((w) => (
            <WeightBlock key={w.sym} w={w} />
          ))}
          <p className="type-label text-text-secondary">tUSDC gets the rest: 30%. It is not scored.</p>
        </section>

        <section className="flex flex-col gap-(--space-3) pt-[20px] border-t border-border-default" aria-label="The data it used">
          <h2 className="type-h3 text-text-primary">The data it used</h2>
          <div role="table" aria-label="The data it used" className="contents">
            <div role="row" className="flex py-(--space-2) border-b border-border-default type-caption text-text-secondary">
              <span role="columnheader" className="w-[260px]">Signal</span>
              <span role="columnheader" className="w-[160px]">tNVDA</span>
              <span role="columnheader" className="w-[160px]">tAAPL</span>
            </div>
            {signals.map(([s, a, b]) => (
              <div key={s} role="row" className="flex items-start py-(--space-2) border-b border-border-default text-text-primary">
                <span role="rowheader" className="w-[260px] type-body">{s}</span>
                <span role="cell" className="w-[160px] type-num-sm">{a}</span>
                <span role="cell" className="w-[160px] type-num-sm">{b}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-(--space-4) pt-[20px] border-t border-border-default" aria-label="Check it yourself">
          <h2 className="type-h3 text-text-primary">Check it yourself</h2>
          <ol className="contents">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-(--space-3) items-start">
                <span className="type-num-sm text-brand-pango">0{i + 1}</span>
                <span className="flex-1 type-body text-text-primary">{s}</span>
              </li>
            ))}
          </ol>
          <div className="flex gap-(--space-3) items-start">
            <Button variant="secondary">Download report</Button>
            <Button variant="ghost">TargetsSet on Basescan</Button>
          </div>
          <p className="type-label text-text-secondary">This explains why the mix is what it is. It is not advice and it does not try to make money.</p>
        </section>
      </div>
    </AppShell>
  );
}
