import Image from "next/image";
import Link from "next/link";
import { AppShell, type Role } from "@/components/AppShell";
import { Chip } from "@/components/Chip";
import { Mark, type MarkKind } from "@/components/Mark";
import { Mascot, type MascotPose } from "@/components/Mascot";
import { PangoCapsule } from "@/components/PangoCapsule";
import { TokenMark } from "@/components/TokenMark";

// Portfolio (Figma 71:3 Drifted, 74:315 Waiting for split, 74:877 Owner). Sample: AT-15 drift, A5.
export type PortfolioState = "drifted" | "waiting";
const H = "/hero/portfolio";

/** Weight rail: 0 to 50% across 880 px (17.6 px a point). */
const px = (pct: number) => Math.min(pct, 50) * 17.6; // the rails span 0 to 50%; a heavier weight sits at the end, its label says the true value

function Coins({ x, top, count, w = 80 }: { x: number; top: number; count: number; w?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <Image
      key={i}
      src={i === count - 1 ? `${H}/coin-top.svg` : `${H}/coin.svg`}
      width={w}
      height={26}
      alt=""
      aria-hidden
      className="absolute"
      style={{ left: x, top: top - 14 * i }}
    />
  ));
}

function Hero({ pose }: { pose: MascotPose }) {
  return (
    <div
      className="relative h-[380px] w-[1200px]"
      role="img"
      aria-label="Seesaw: tNVDA at 41.2% is 6.2 points heavy, tAAPL at 31.7%. After the rebalance both sit at 35%. tUSDC is the rest at 27.1%."
    >
      <Image src={`${H}/ground.svg`} width={1000} height={60} alt="" className="absolute left-[100px] top-[318px]" />
      <Image src={`${H}/pivot.svg`} width={120} height={100} alt="" className="absolute left-[540px] top-[236px]" />
      <span className="absolute left-[220px] top-[232px] h-[14px] w-[760px] rounded-[7px] border-[1.5px] border-dashed border-text-secondary" />
      <p className="absolute left-[870px] top-[250px] type-label text-text-secondary whitespace-nowrap">after: 35% and 35%</p>
      <div className="absolute left-[214.5px] top-[46.68px] h-[229.105px] w-[770.995px] flex items-center justify-center">
        <div className="relative h-[170px] w-[760px] rotate-[-4.5deg] shrink-0">
          <span className="absolute left-0 top-[154px] h-[16px] w-[760px] rounded-sm bg-brand-pango-light border-3 border-border-strong" />
          <Coins x={30} top={128} count={8} />
          <Coins x={650} top={128} count={6} />
          <p className="absolute left-[26px] top-[4px] type-label-mono text-text-primary whitespace-nowrap">tNVDA 41.2%</p>
          <p className="absolute left-[644px] top-[32px] type-label-mono text-text-primary whitespace-nowrap">tAAPL 31.7%</p>
        </div>
      </div>
      <Mascot pose={pose} size={150} className="absolute left-[525px] top-[149.79px]" />
      <p className="absolute left-[150px] top-[300px] type-body-strong text-text-primary whitespace-nowrap">6.2 points heavy</p>
      <Coins x={1010} top={300} count={5} />
      <p className="absolute left-[975px] top-[336px] type-label-mono text-text-secondary whitespace-nowrap">tUSDC 27.1%, the rest</p>
    </div>
  );
}

type Step = [MarkKind, string, string, "moved" | "waiting" | "secondary" | "primary"];
const statusTone = { moved: "text-status-moved-text", waiting: "text-status-waiting-text", secondary: "text-text-secondary", primary: "text-text-primary" };

const plans: Record<PortfolioState, { mark: MarkKind; title: string; steps: Step[]; note: string; pose: MascotPose; capsule: string; history0: [MarkKind, string, "waiting"] }> = {
  drifted: {
    mark: "sending",
    title: "tNVDA drifted 6.2 points over its target. Pango is trading it back.",
    steps: [
      ["moved", "1. Sell 0.1439 shares of tNVDA for about 34.12 tUSDC", "done", "moved"],
      ["sending", "2. Buy 18.38 tUSDC of tAAPL", "sending", "waiting"],
      ["open", "3. Check again: every stock within 2 points of its target", "next", "secondary"],
    ],
    note: "Every trade still passes the guard: fair price, limits and the split window. Price moved because tNVDA rose 30% (sample scenario).",
    pose: "Walking",
    capsule: "Rebalancing",
    history0: ["sending", "trading back now", "waiting"],
  },
  waiting: {
    mark: "waiting",
    title: "tNVDA drifted 6.2 points, but a split is close. Pango waits.",
    steps: [
      ["waiting", "1. Wait: a 10 for 1 split on tNVDA takes effect at 03:44 UTC", "waiting", "waiting"],
      ["open", "2. Trade tNVDA back after 04:44 UTC, once the 1 h window has passed", "next", "secondary"],
      ["open", "3. Check again: every stock within 2 points of its target", "next", "primary"],
    ],
    note: "In the hour around a split, the price feed, the pool and the token can disagree about units. The guard blocks trading then, so Pango waits instead of trying.",
    pose: "Half curled",
    capsule: "Waiting for a split",
    history0: ["waiting", "waiting for the split window", "waiting"],
  },
};

/** One weight rail; `after` is where the planned trade lands, absent when no trade is planned. */
export type Rail = { sym: string; name: string; bounds?: [number, number]; target?: number; now: number; after?: number; label: string; labelDx: number };
const rails: Rail[] = [
  { sym: "tNVDA", name: "Pango Test NVDA, not NVIDIA stock", bounds: [10, 40], target: 35, now: 41.2, after: 35, label: "now 41.2%, 6.2 over", labelDx: -7.12 },
  { sym: "tAAPL", name: "Pango Test AAPL, not Apple stock", bounds: [10, 40], target: 35, now: 31.7, after: 35, label: "now 31.7%, 3.3 under", labelDx: 20 },
  { sym: "tUSDC", name: "the rest, kept in test dollars", now: 27.1, after: 30, label: "now 27.1%, after 30.0%", labelDx: 20 },
];

function WeightRail({ r }: { r: Rail }) {
  return (
    <div className="flex flex-col gap-[6px]">
      <p className="flex gap-(--space-3) items-end whitespace-nowrap">
        <span className="flex gap-(--space-2) items-center self-center type-body-strong text-text-primary">
          <TokenMark symbol={r.sym} />
          {r.sym}
        </span>
        <span className="type-label text-text-secondary">{r.name}</span>
      </p>
      <div className="relative h-[64px] w-[880px]">
        <span className="absolute left-0 top-[26px] h-[12px] w-[880px] rounded-full bg-bg-sunken" />
        {r.bounds && r.target !== undefined && (
          <>
            <span
              className="absolute top-[21px] h-[22px] rounded-[6px] border-[1.5px] border-dashed border-border-strong"
              style={{ left: px(r.bounds[0]), width: px(r.bounds[1] - r.bounds[0]) }}
            />
            <span className="absolute top-[26px] h-[12px] rounded-[3px] bg-brand-pango-light" style={{ left: px(r.target - 2), width: px(4) }} />
            {[r.target - 5, r.target + 5].map((t) => (
              <Image key={t} src={`${H}/trigger-line.svg`} width={26} height={1.5} alt="" className="absolute top-[31.25px] rotate-90 max-w-none" style={{ left: px(t) - 13 }} />
            ))}
            <span className="absolute top-[20px] h-[24px] w-[2px] bg-text-primary" style={{ left: px(r.target) - 1 }} />
            <p className="absolute top-0 type-caption text-text-secondary whitespace-nowrap" style={{ left: px(r.target) - 26 }}>
              target {r.target}%
            </p>
          </>
        )}
        <Image src={`${H}/dot-now.svg`} width={16} height={16} alt="" className="absolute top-[24px]" style={{ left: px(r.now) - 8 }} />
        <p className="absolute top-[50px] type-label text-text-primary whitespace-nowrap" style={{ left: px(r.now) - 8 + r.labelDx }}>
          {r.label}
        </p>
        {r.after !== undefined && <Image src={`${H}/dot-after.svg`} width={16} height={16} alt="" className="absolute top-[24px]" style={{ left: px(r.after) - 8 }} />}
      </div>
    </div>
  );
}

/** The Weights section: bounds, target band, trigger lines, now and after. Shared by the frames and live Portfolio. */
export function WeightsSection({ role, rails }: { role: Role; rails: Rail[] }) {
  return (
    <section className="flex flex-col gap-(--space-6)" aria-label="Weights">
      <div className="flex items-center justify-between">
        <h2 className="type-h3 text-text-primary">Weights</h2>
        {role === "owner" && (
          <Link href="/limits" className="type-body-strong text-text-primary underline">
            Edit bounds on Limits →
          </Link>
        )}
      </div>
      <ul className="flex gap-(--space-6) items-center type-label text-text-secondary whitespace-nowrap" aria-label="Legend">
        <li className="flex gap-[6px] items-center">
          <span className="h-[10px] w-[22px] rounded-[3px] border-[1.5px] border-dashed border-border-strong" />
          your bounds
        </li>
        <li className="flex gap-[6px] items-center">
          <span className="h-[10px] w-[22px] rounded-[3px] bg-brand-pango-light" />
          target ±2 points
        </li>
        <li className="flex gap-[6px] items-center">
          <span className="h-[14px] w-[2px] bg-border-strong" />
          rebalance trigger ±5
        </li>
        <li className="flex gap-[6px] items-center">
          <Image src={`${H}/legend-now.svg`} width={12} height={12} alt="" />
          now
        </li>
        <li className="flex gap-[6px] items-center">
          <Image src={`${H}/legend-after.svg`} width={12} height={12} alt="" />
          after the trade
        </li>
      </ul>
      {rails.map((r) => (
        <WeightRail key={r.sym} r={r} />
      ))}
      <div className="relative h-[16px] w-[880px] type-num-sm text-text-secondary" aria-hidden>
        {[0, 10, 20, 30, 40].map((t) => (
          <span key={t} className="absolute top-0" style={{ left: px(t) }}>
            {t}%
          </span>
        ))}
        <span className="absolute top-0 left-[852px]">50%</span>
      </div>
    </section>
  );
}

export function PortfolioView({ role, state }: { role: Role; state: PortfolioState }) {
  const p = plans[state];
  const history: [MarkKind, string, string, string, string][] = [
    [p.history0[0], "Nov 20 · 03:14", "tNVDA 6.2 points over", p.history0[1], "text-status-waiting-text"],
    ["passed", "Nov 20 · 03:09", "all within 2 points", "no trade needed", "text-text-secondary"],
    ["moved", "Nov 19 · 03:02", "new targets from research", "bought to target", "text-status-moved-text"],
  ];
  return (
    <AppShell tab="portfolio" role={role} capsule={<PangoCapsule pose={p.pose} words={p.capsule} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">Pango keeps the mix on target.</h1>
          <p className="type-body-lg text-text-secondary">
            Targets come from the research. Your bounds are the hard edges. When a stock drifts more than 5 points, Pango trades it back.
          </p>
        </header>

        <Hero pose={p.pose} />

        <section className="flex flex-col gap-(--space-4) px-(--space-6) py-[20px] bg-bg-surface border-[1.5px] border-border-strong rounded-[20px]" aria-label="Drift now">
          <h2 className="flex gap-(--space-3) items-center type-h3 text-text-primary">
            <Mark kind={p.mark} size={26} />
            {p.title}
          </h2>
          <ol>
            {p.steps.map(([mark, text, status, tone]) => (
              <li key={text} className="flex gap-(--space-3) items-center py-[10px] border-t border-border-default">
                <Mark kind={mark} size={20} />
                <span className="flex-1 type-body text-text-primary">{text}</span>
                <span className={`type-num-sm ${statusTone[tone]}`}>{status}</span>
              </li>
            ))}
          </ol>
          <p className="type-label text-text-secondary">{p.note}</p>
        </section>

        <WeightsSection role={role} rails={rails} />

        <section className="flex gap-(--space-3) items-center pt-[20px] border-t border-border-default" aria-label="Where the targets came from">
          <Mark kind="pango" size={24} />
          <p className="flex-1 type-body text-text-primary">
            Targets 35% tNVDA, 35% tAAPL, 30% tUSDC were set on Nov 19 at 03:02 UTC from research 0x7c1e…a94b.
          </p>
          <Chip kind="proof">Hash matches on chain</Chip>
          <Link href="/research" className="type-body-strong text-proof-link whitespace-nowrap">
            Read the research →
          </Link>
        </section>

        <section className="flex flex-col gap-(--space-3)" aria-label="Rebalance history">
          <div className="flex items-center justify-between whitespace-nowrap">
            <h2 className="type-h3 text-text-primary">Rebalance history</h2>
            <p className="type-label text-text-secondary">Pango checks every 5 min. Next check 03:19 UTC.</p>
          </div>
          {history.map(([mark, when, what, result, tone]) => (
            <p key={when} className="flex gap-(--space-4) items-center py-[10px] border-b border-border-default">
              <Mark kind={mark} size={20} />
              <span className="type-num-sm text-text-secondary w-[130px]">{when}</span>
              <span className="flex-1 type-body text-text-primary">{what}</span>
              <span className={`type-num-sm whitespace-nowrap ${tone}`}>{result}</span>
            </p>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
