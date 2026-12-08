import Image from "next/image";
import { InView } from "@/components/motion/InView";
import { Words } from "@/components/motion/Words";
import Link from "next/link";
import { buttonLook } from "@/components/Button";
import { ADDR } from "@/lib/chain";
import { Mark } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { TruthTag } from "@/components/TruthTag";

// Landing guard map (Figma 41:507), For agent builders (47:604), Closing (34:476), Footer (34:561).
const G = "/hero/landing/guard";

/** Exported Figma vector at its Figma box; `bleed` is the export's overflow (stroke) as CSS inset. */
function Art({ src, l, t, w, h, bleed = "0" }: { src: string; l: number; t: number; w: number; h: number; bleed?: string }) {
  return (
    <div className="absolute" style={{ left: l, top: t, width: w, height: h }} aria-hidden>
      <div className="absolute" style={{ inset: bleed }}>
        <Image src={`${G}/${src}.svg`} alt="" fill className="max-w-none" />
      </div>
    </div>
  );
}

/** Tag rotation is derived from the Figma instance origin vs its bounding box. */
const tags: [kind: "test" | "real", text: string, l: number, t: number, w: number, h: number, deg: number][] = [
  ["test", "tNVDA and tAAPL. Issued by us. Not NVIDIA or Apple shares.", 120, 706.49, 226.45, 140.337, -3],
  ["real", "Research. Real market data and real news.", 84.56, 250, 225.141, 115.371, 3],
  ["test", "Price feed. We set it, to show a weekend freeze.", 1180, 282.32, 223.6, 114.613, -2],
  ["test", "Swap pool. A price we control, to show a markup refused.", 465.46, 880, 224.368, 136.599, 2],
  ["real", "Real tokenized stocks. Pango does not touch them yet.", 1140, 708.49, 226.293, 137.341, -3],
  ["real", "Coinbase spend permission contract. Real, already live on Base. Caps what Pango can pull each day.", 366.07, 648, 225.799, 177.574, 2],
];

const labels: [text: string, l: number, t: number][] = [
  ["Rina’s Base Account", 210, 666],
  ["Research", 345, 388],
  ["Price feed", 1085, 436],
  ["Swap pool", 682, 830],
  ["Real tokenized stocks", 985, 848],
  ["Spend permission", 412, 590],
];

export function LandingGuardMap() {
  return (
    <section
      className="relative h-[1120px] bg-bg-page"
      aria-label="What is real and what is a test stand in. Research and the Coinbase spend permission contract are real. tNVDA, tAAPL, the price feed and the swap pool are test stand ins. Real tokenized stocks are not touched yet."
    >
      <div className="relative mx-auto h-full w-[1440px]">
        <Art src="link-tokens-pool" l={488} t={800} w={162} h={102} bleed="-0.74% -0.46%" />
        <InView as="h2" className="absolute left-[220px] top-[96px] w-[1000px] text-center type-h1 text-text-primary">
          <Words text="Here’s what’s real, and what we made up." start={0} />
        </InView>
        <p className="absolute left-[340px] top-[156px] w-[760px] text-center type-body-lg text-text-secondary">
          Pango runs on a test network so you can watch every check fire. Every part of the system wears a tag.
        </p>
        <Art src="link-tokens-perm" l={330} t={560} w={280} h={40} bleed="-3.13% -0.45%" />
        <Art src="link-research" l={420} t={370} w={220} h={130} bleed="-0.96% -0.57%" />
        <div className="absolute left-[170px] top-[525px] h-[130px] w-[190px] bg-bg-sunken border-3 border-border-strong rounded-[24px]" />
        <Art src="link-feed" l={830} t={410} w={220} h={130} bleed="-0.96% -0.57%" />
        <Art src="link-pool" l={720} t={640} w={0} h={80} bleed="-1.56% -1.25px" />
        <Art src="link-real" l={800} t={640} w={210} h={120} bleed="-1.04% -0.6%" />
        <Art src="node-tokens" l={190} t={540} w={150} h={100} />
        <p className="absolute left-[213px] top-[580px] type-num-sm text-text-primary">tNVDA</p>
        <p className="absolute left-[273px] top-[588px] type-num-sm text-text-primary">tAAPL</p>
        <Art src="node-research" l={330} t={250} w={104} h={130} />
        <Art src="node-feed" l={1050} t={330} w={140} h={100} />
        <Art src="node-pool" l={640} t={724} w={160} h={100} />
        <Art src="node-real" l={1010} t={740} w={100} h={100} />
        {labels.map(([text, l, t]) => (
          <p key={text} className="absolute type-body-strong text-text-primary whitespace-nowrap" style={{ left: l, top: t }}>
            {text}
          </p>
        ))}

        <div className="absolute left-[610px] top-[490px] h-[150px] w-[220px] bg-bg-surface border-[2.5px] border-border-strong rounded-lg shadow-card-raised">
          <Image src={`${G}/dial.svg`} width={64} height={64} alt="" className="absolute left-[17.5px] top-[21.5px]" />
          <p className="absolute left-[95.5px] top-[37.5px] type-label-mono text-text-primary">PANGOGUARD</p>
          <p className="absolute left-[95.5px] top-[59.5px] type-caption text-text-secondary whitespace-nowrap">holds no money</p>
          <p className="absolute left-[95.5px] top-[77.5px] type-caption text-text-secondary whitespace-nowrap">Base Sepolia</p>
        </div>
        <Mascot pose="Walking" size={170} className="absolute left-[635px] top-[350px]" />

        <div className="absolute left-[135.13px] top-[655px] h-[84.237px] w-[54.868px] flex items-center justify-center" aria-hidden>
          <div className="rotate-[-56.92deg] relative h-0 w-[100.53px]">
            <div className="absolute inset-[-1.5px_0_0_0]">
              <Image src={`${G}/link-tag-tokens.svg`} alt="" fill className="max-w-none" />
            </div>
          </div>
        </div>
        <div className="absolute left-[385.22px] top-[614px] h-[56.475px] w-[50.776px] flex items-center justify-center" aria-hidden>
          <div className="rotate-[-48.04deg] relative h-0 w-[75.945px]">
            <div className="absolute inset-[-1.5px_0_0_0]">
              <Image src={`${G}/link-tag-perm.svg`} alt="" fill className="max-w-none" />
            </div>
          </div>
        </div>

        {tags.map(([kind, text, l, t, w, h, deg]) => (
          <div key={text} className="absolute flex items-center justify-center" style={{ left: l, top: t, width: w, height: h }}>
            <div style={{ rotate: `${deg}deg` }}>
              <TruthTag kind={kind}>{text}</TruthTag>
            </div>
          </div>
        ))}

        <Art src="link-tag-research" l={300} t={272} w={40} h={8} bleed="-9.38% -1.88%" />
        <Art src="link-tag-feed" l={1170} t={312} w={26} h={48} bleed="-1.56% -2.89%" />
        <Art src="link-tag-real" l={1100} t={742} w={56} h={38} bleed="-1.97% -1.34%" />

        <div className="absolute left-[1000px] top-[880px] w-[380px] flex flex-col gap-[6px] px-[20px] py-(--space-4) bg-bg-surface border-[1.5px] border-border-strong rounded-md text-text-primary">
          <p className="type-body-strong">Before real stocks</p>
          <p className="type-body">
            Real tokenized stocks follow their issuer’s rules. The issuer can freeze them or take them back. The guard can trade one only if the issuer’s policy allows it.
          </p>
        </div>
        <Art src="node-permission" l={440} t={520} w={64} h={64} />
      </div>
    </section>
  );
}

const code: [line: string, note: string][] = [
  ["guard.setAgent(yourAgent)        ", "// your user, once"],
  ["spm.approveWithSignature(perm)   ", "// you pay the gas"],
  ["guard.buy(perm, tNVDA, 20e6)     ", "// fair price or revert"],
];

export function LandingBuilders() {
  return (
    <section className="flex gap-(--space-16) items-center page-gutter py-[96px]" aria-label="For agent builders">
      <pre className="w-[520px] shrink-0 flex flex-col gap-(--space-2) px-[28px] py-(--space-6) bg-bg-inverse rounded-[20px] type-num-sm">
        <code className="text-brand-pango-light">{"// your agent, any language"}</code>
        {code.map(([line, note]) => (
          <code key={line} className="text-text-on-ink whitespace-pre">
            {line}
            {note}
          </code>
        ))}
      </pre>
      <div className="flex-1 min-w-px flex flex-col gap-(--space-4) items-start">
        <p className="type-num-sm text-brand-pango">FOR AGENT BUILDERS</p>
        <InView as="h2" className="type-h1 text-text-primary">
          <Words text="Plug any stock agent into the same rails." start={0} />
        </InView>
        <p className="type-body-lg text-text-secondary">
          Pango is one client. Your users keep their money in their own Base Accounts, grant a capped permission and name your agent. PangoGuard enforces their limits, whatever your agent is told.
        </p>
        <Link href="/integrate" className={buttonLook("secondary")}>
          Read how to integrate
        </Link>
      </div>
    </section>
  );
}

export function LandingClosing() {
  return (
    <section className="flex flex-col gap-(--space-6) items-center page-gutter py-[128px] bg-bg-sunken" aria-label="Try it yourself">
      <Mascot pose="Peeking" size={220} />
      <InView as="h2" className="type-display text-text-primary text-center whitespace-nowrap">
          <Words text="Go on. Try to trick Pango." start={0} />
        </InView>
      <p className="type-body-lg text-text-secondary">No wallet, no sign up. Test money only.</p>
      <p className="flex gap-(--space-3) items-start">
        <Link href="/console" className={buttonLook()}>
          Try to trick Pango
        </Link>
        <a href={`https://sepolia.basescan.org/address/${ADDR.guard}`} className={buttonLook("secondary")}>
          See the guard on Basescan
        </a>
      </p>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="flex items-center justify-between page-gutter py-[40px]">
      <p className="flex gap-(--space-2) items-center whitespace-nowrap">
        <Mark kind="pango" size={24} />
        <span className="type-body-strong text-text-primary">Pango</span>
        <span className="type-label text-text-secondary">
          Built for <span className="text-base-blue">Base Stocks Maxxing</span>
        </span>
      </p>
      <div className="flex flex-col gap-(--space-2) items-end">
        <p className="flex gap-(--space-6) type-label text-proof-link whitespace-nowrap">
          <a href="https://github.com/Nalen518/Pango" className="underline">
            GitHub
          </a>
          <a href={`https://sepolia.basescan.org/address/${ADDR.guard}`} className="underline">
            Contracts on Basescan
          </a>
        </p>
        <p className="w-[560px] text-right type-caption text-text-secondary">
          Test network only. Not financial advice.
        </p>
        <p className="text-right type-caption text-text-secondary whitespace-nowrap">Chat text is kept 7 days and never linked to your wallet.</p>
      </div>
    </footer>
  );
}
