import Image from "next/image";
import { AppShell, type Role } from "@/components/AppShell";
import { buttonLook } from "@/components/Button";
import { Mark, type MarkKind } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { Notice } from "@/components/Notice";
import Link from "next/link";
import { CloseOnEscape } from "@/components/motion/CloseOnEscape";
import { OwnerFlow } from "@/components/OwnerFlow";
import { PangoCapsule } from "@/components/PangoCapsule";

// Overview (Figma 82:668 Visitor, 85:943 Owner, 111:1289 allowance used up, 111:1642 permission expired). Static until phase 5.
export const overviewStates = ["normal", "used-up", "expired"] as const;
export type OverviewState = (typeof overviewStates)[number];

const H = "/hero/overview";

// Coin stacks are sized by value: one coin per 25 tUSDC (Figma: 175 → 7, 150 → 6).
function CoinStack({ x, label, value, sub, coins }: { x: number; label: string; value: string; sub: string; coins: number }) {
  return (
    <>
      {Array.from({ length: coins }, (_, i) => (
        <Image
          key={i}
          src={i === coins - 1 ? `${H}/coin-top.svg` : `${H}/coin.svg`}
          width={72}
          height={24}
          alt=""
          aria-hidden
          className="absolute"
          style={{ left: x, top: 330 - 14 * i }}
        />
      ))}
      <p className="absolute type-label-mono text-text-primary" style={{ left: x + 10, top: 333 - 14 * (coins - 1) }}>
        {label}
      </p>
      <p className="absolute type-num-sm text-text-primary" style={{ left: x + 8, top: 364 }}>
        {value}
      </p>
      <p className="absolute type-caption text-text-secondary whitespace-nowrap" style={{ left: x + 4, top: 382 }}>
        {sub}
      </p>
    </>
  );
}

function Hero({ owner, pull }: { owner: boolean; pull: [MarkKind, string] }) {
  return (
    <div className="relative h-[480px] w-[1200px]" role="img" aria-label="Your wallet holds 500.00 tUSDC. PangoGuard holds 0.00. Every trade goes out through the gate to the test swap pool and comes straight back.">
      <Image src={`${H}/ground.svg`} width={1100} height={70} alt="" className="absolute left-[40px] top-[360px]" />
      <Image src={`${H}/trade-path.svg`} width={560} height={120} alt="" className="absolute left-[430px] top-[170px]" />
      <Image src={`${H}/wallet.svg`} width={330} height={230} alt="" className="absolute left-[90px] top-[130px]" />
      <p className="absolute left-[168px] top-[432px] type-label-mono text-text-primary">{owner ? "Your Base Account" : "Rina’s Base Account"}</p>
      <CoinStack x={110} label="tNVDA" value="175.00" sub="0.9594 sh" coins={7} />
      <CoinStack x={206} label="tAAPL" value="175.00" sub="0.7572 sh" coins={7} />
      <CoinStack x={302} label="tUSDC" value="150.00" sub="test dollars" coins={6} />
      <p className="absolute left-[90px] top-[20px] type-num-display text-text-primary">500.00</p>
      <p className="absolute left-[92px] top-[84px] type-label text-text-secondary">tUSDC in the wallet, all of it</p>
      <Image src={`${H}/guard-gate.svg`} width={200} height={250} alt="" className="absolute left-[640px] top-[110px]" />
      <p className="absolute left-[690px] top-[432px] type-label-mono text-text-primary">PANGOGUARD</p>
      <div className="absolute left-[694.67px] top-[70px] h-[72.358px] w-[211.197px] flex items-center justify-center">
        <p className="rotate-6 type-stamp text-text-primary px-(--space-3) py-[6px] border-[2.5px] border-dashed border-border-strong rounded-sm whitespace-nowrap">
          HOLDS 0.00
        </p>
      </div>
      <Image src={`${H}/pool.svg`} width={150} height={90} alt="" className="absolute left-[960px] top-[250px]" />
      <p className="absolute left-[968px] top-[432px] type-label-mono text-text-primary">Test swap pool</p>
      <Mascot pose="Walking" size={170} className="absolute left-[820px] top-[200px]" />
      <div className="absolute left-[930px] top-[24px] w-[300px] flex flex-col gap-[6px]">
        <p className="type-body text-text-primary">Every trade goes out through the gate and comes straight back, in one transaction. Nothing stays behind.</p>
        <p className="flex gap-[6px] items-center type-label text-text-secondary whitespace-nowrap">
          <Mark kind={pull[0]} size={18} />
          {pull[1]}
        </p>
      </div>
    </div>
  );
}

const holdings = [
  ["tNVDA", "Pango Test NVDA, not NVIDIA stock", ["0.9594", "shares"], "182.40", "182.40", ["±1%", "buy up to 184.22"], "4 min", "none", ["175.00", "35%"]],
  ["tAAPL", "Pango Test AAPL, not Apple stock", ["0.7572", "shares"], "231.10", "231.10", ["±1%", "buy up to 233.41"], "4 min", "none", ["175.00", "35%"]],
  ["tUSDC", "test dollars", ["150.00"], "1.00", "n/a", ["n/a"], "n/a", "n/a", ["150.00", "30%"]],
] as const;
const cols = ["Stock", "Shares", "Reference", "Pool", "Fair band", "Price age", "Split", "Value"];
const widths = ["w-[268px]", "w-[120px]", "w-[90px]", "w-[80px]", "w-[110px]", "w-[80px]", "w-[90px]", "w-[100px]"];

function Cell({ v, w }: { v: string | readonly string[]; w: string }) {
  const [main, sub] = typeof v === "string" ? [v] : v;
  return (
    <div role="cell" className={`${w} flex flex-col gap-[2px]`}>
      <p className={`type-num-sm ${main === "n/a" ? "text-text-secondary" : "text-text-primary"}`}>{main}</p>
      {sub && <p className="type-caption text-text-secondary">{sub}</p>}
    </div>
  );
}

function SectionHead({ title, intro }: { title: string; intro: string }) {
  return (
    <>
      <h2 className="type-h3 text-text-primary">{title}</h2>
      <p className="type-label text-text-secondary">{intro}</p>
    </>
  );
}

function Meter({ label, value, used }: { label: string; value: string; used: number }) {
  return (
    <div className="flex flex-col gap-(--space-2)">
      <p className="flex justify-between text-text-primary whitespace-nowrap">
        <span className="type-body-strong">{label}</span>
        <span className="type-num-sm">{value}</span>
      </p>
      <span className="relative h-[8px] bg-bg-sunken rounded-full overflow-clip" role="meter" aria-label={label} aria-valuenow={used * 100} aria-valuemin={0} aria-valuemax={100}>
        {used > 0 && <span className="absolute inset-y-0 left-0 bg-brand-pango rounded-full" style={{ width: `${used * 100}%` }} />}
      </span>
    </div>
  );
}

const variants: Record<OverviewState, { capsule: string; ceiling: number; ceilingText: string; usdcPerm: [string, string]; pull: [MarkKind, string] }> = {
  normal: { capsule: "All clear", ceiling: 0.5, ceilingText: "150 of 300 tUSDC", usdcPerm: ["tUSDC, up to 300 tUSDC a day", "active"], pull: ["allowance", "150 of 300 tUSDC it may pull today"] },
  "used-up": { capsule: "Allowance used up", ceiling: 1, ceilingText: "150 of 150 tUSDC", usdcPerm: ["tUSDC, up to 150 tUSDC a day", "used up today"], pull: ["allowance", "0 of 150 tUSDC it may pull today"] },
  expired: { capsule: "Permission expired", ceiling: 0.5, ceilingText: "150 of 300 tUSDC", usdcPerm: ["tUSDC, up to 300 tUSDC a day", "expired"], pull: ["allowance", "Nothing it may pull, the permission expired"] },
};

/** Confirm modals (Figma 78:3040 Revoke, 78:3242 Pause) over the owner Overview. */
/** The confirm lives in the URL (?confirm=). The ghost button, a click on the dim layer and Escape all close it. */
function Confirm({ kind, closeHref }: { kind: "revoke" | "pause"; closeHref: string }) {
  return (
    <>
      <Link href={closeHref} scroll={false} aria-label="Close" tabIndex={-1} className="fixed inset-0 bg-bg-inverse opacity-45" />
      <div role="dialog" aria-modal="true" aria-label={kind === "revoke" ? "Revoke Pango" : "Pause Pango"} className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 p-[36px] bg-bg-surface rounded-lg shadow-card-raised">
        <OwnerFlow state={kind} cancelHref={closeHref} />
      </div>
      <CloseOnEscape href={closeHref} />
    </>
  );
}

export function OverviewView({ role, state, confirm }: { role: Role; state: OverviewState; confirm?: "revoke" | "pause" }) {
  const owner = role === "owner";
  const v = variants[state];
  const perms: [string, string, string][] = [
    [v.usdcPerm[0], "for buys", v.usdcPerm[1]],
    ["tNVDA, up to 0.5 shares a day", "for sells", "active"],
    ["tAAPL, up to 0.5 shares a day", "for sells", "active"],
  ];
  return (
    <AppShell tab="overview" role={role} capsule={<PangoCapsule words={v.capsule} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">{owner ? "Your money never left your wallet." : "This account’s money never left its wallet."}</h1>
          <p className="type-body-lg text-text-secondary">
            Read live from Base Sepolia every few seconds. PangoGuard only touches money during a trade, then sends the result straight back.
          </p>
        </header>

        {state === "used-up" && (
          <Notice
            mark="waiting"
            title="Your wallet allowance is used up for today."
            happened="Pango pulled 150 of the 150 tUSDC you allowed today. Buys stop until it resets."
            next="Nothing to do. It resets at 00:00 UTC. To allow more, grant a higher wallet ceiling in Limits."
            money="Safe in your wallet. Sells still work within their own allowance."
          />
        )}
        {state === "expired" && (
          <Notice
            mark="unknown"
            title="Your spend permission has expired."
            happened="The tUSDC permission you granted reached its end date. Pango can’t buy for you now."
            next="Grant a new one in Limits. It’s free, you only sign."
            money="Safe in your wallet. Nothing moved."
          />
        )}

        <Hero owner={owner} pull={v.pull} />

        <section className="flex flex-col gap-(--space-4)">
          <SectionHead title="Holdings" intro="Shares are counted the way a person counts them (balanceOfUI), so a split never makes a holding look different in value." />
          {/* Rows sit 16 px apart like the Figma frame, so these are role based rows, not a table element. */}
          <div role="table" aria-label="Holdings" className="contents">
            <div role="row" className="flex py-(--space-2) border-b border-border-default">
              {cols.map((c, i) => (
                <div key={c} role="columnheader" className={`${widths[i]} type-caption text-text-secondary`}>
                  {c}
                </div>
              ))}
            </div>
            {holdings.map(([sym, name, ...rest]) => (
              <div key={sym} role="row" className="flex py-[14px] border-b border-border-default">
                <div role="rowheader" className={`${widths[0]} flex flex-col gap-[2px]`}>
                  <p className="type-body-strong text-text-primary">{sym}</p>
                  <p className="type-caption text-text-secondary">{name}</p>
                </div>
                {rest.map((v, i) => (
                  <Cell key={i} v={v} w={widths[i + 1]} />
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-(--space-4)">
          <SectionHead title="Limits today" intro="The guard’s limits come first. The wallet ceiling is an outer cap set in the wallet. All reset at 00:00 UTC." />
          <Meter label="Bought today" value="150 of 250 tUSDC" used={0.6} />
          <Meter label="Sold today" value="0 of 150 tUSDC" used={0} />
          <Meter label="Wallet ceiling used" value={v.ceilingText} used={v.ceiling} />
          <p className="type-label text-text-secondary">Per trade: at most 100 tUSDC. Share limit: 1.5 shares per stock.</p>
        </section>

        <section className="flex flex-col gap-(--space-4)">
          <SectionHead title="Spend permissions" intro="Granted in the wallet on Nov 19. Pango can pull only what one trade needs, within these." />
          {perms.map(([title, use, status]) => (
            <p key={title} className="flex gap-(--space-3) items-center py-[10px] border-b border-border-default">
              <Mark kind="allowance" size={22} />
              <span className="flex-1 type-body-strong text-text-primary">{title}</span>
              <span className="type-label text-text-secondary">{use}</span>
              <span className="type-num-sm text-text-secondary">{status}</span>
            </p>
          ))}
          {owner ? (
            <p className="flex gap-(--space-4) items-center">
              <Mark kind="proof" size={16} />
              <a href="#" className="type-num-sm text-proof-link underline">
                Grant 0x7d21…a03f
              </a>
              <Link href="/overview?confirm=revoke" scroll={false} className={buttonLook("secondary")}>
                Revoke
              </Link>
            </p>
          ) : (
            <p className="flex gap-(--space-2) items-center">
              <Mark kind="proof" size={16} />
              <a href="#" className="type-num-sm text-proof-link underline">
                Grant 0x7d21…a03f
              </a>
              <span className="type-label text-text-secondary">· Only the owner can revoke.</span>
            </p>
          )}
        </section>

        <section className="flex gap-(--space-8) items-center pt-(--space-6) border-t border-border-default" aria-label="Real Base mainnet, read only">
          <Mascot pose="Peeking" size={170} />
          <div className="flex-1 flex flex-col gap-[14px] items-start">
            <div className="flex flex-col gap-[6px]">
              <p className="type-label-mono text-brand-pango">ON REAL BASE MAINNET, READ ONLY</p>
              <h2 className="type-h3 text-text-primary">The real NVDA price has stood still for 49 h.</h2>
              <p className="type-label text-text-secondary w-[470px]">
                Weekend: the market is closed, the reference price stops, tokenized stocks keep trading. We only read it, no wallet.
              </p>
            </div>
            {/* Frozen ticker tape (Figma 108:587): drifts one price left every 24 s, the number never changes. */}
            <div className="w-full px-[18px] py-(--space-3) bg-bg-surface border border-border-default rounded-[4px] shadow-card overflow-clip">
              <div className="flex items-center w-max m-tape">
                {Array.from({ length: 6 }, (_, i) => (
                  <p key={i} aria-hidden={i > 0} className={`mr-[18px] type-num whitespace-nowrap ${i === 0 ? "text-text-primary" : "text-text-secondary"}`}>
                    NVDA 186.30
                  </p>
                ))}
              </div>
            </div>
            <div className="h-[44.578px] w-[204.501px] flex items-center justify-center">
              <p className="rotate-3 type-label-mono text-text-primary px-(--space-3) py-[6px] border-2 border-dashed border-border-strong rounded-sm whitespace-nowrap">
                LAST UPDATE 49 H AGO
              </p>
            </div>
            <a href="#" className="flex gap-[6px] items-center type-label text-proof-link underline">
              <Mark kind="proof" size={14} />
              Real Coinbase NVDA feed on basescan.org
            </a>
            <p className="type-label text-text-secondary">The price shown is sample data until the live read is connected.</p>
          </div>
        </section>
      </div>
      {confirm && <Confirm kind={confirm} closeHref={state === "normal" ? "/overview?role=owner" : `/overview?state=${state}`} />}
    </AppShell>
  );
}
