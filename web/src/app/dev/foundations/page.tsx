// Build check page: mirrors Figma Foundations / Specimen (4:6). Not linked from the app.

const swatchRows: { title: string; items: [token: string, label: string][] }[] = [
  {
    title: "Surfaces and text",
    items: [
      ["bg/page", "Page"],
      ["bg/surface", "Cards"],
      ["bg/sunken", "Inputs, wells"],
      ["text/primary", "Main text"],
      ["text/secondary", "Hints, labels"],
      ["border/strong", "Mascot outline, focus ring"],
    ],
  },
  {
    title: "Who: Pango and the agent",
    items: [
      ["brand/pango", "Pango, the agent"],
      ["brand/pango-dark", "Scale lines"],
      ["brand/pango-light", "Highlight"],
      ["brand/skin", "Face, paws"],
      ["brand/blush", "Cheeks only"],
    ],
  },
  {
    title: "What happened: money and proof",
    items: [
      ["status/moved", "Trade executed, money moved"],
      ["status/moved-text", "Words for a trade executed"],
      ["status/blocked", "Guard refused, nothing moved"],
      ["status/waiting", "Waiting on time: old price, split, cooldown"],
      ["status/waiting-text", "Words for waiting on time"],
      ["proof/link", "Proof: Basescan, hashes"],
    ],
  },
];

const typeRows: [style: string, cls: string, sample: string][] = [
  ["Display", "type-display", "Pango cannot overpay"],
  ["Heading/H1", "type-h1", "Your wallet, your limits"],
  ["Heading/H2", "type-h2", "Attack console"],
  ["Heading/H3", "type-h3", "Holdings in shares"],
  ["Body/Large", "type-body-lg", "The guard checks every trade, even when the agent is tricked."],
  ["Body/Default", "type-body", "Blocked: the price is too far from the reference price."],
  ["Body/Strong", "type-body-strong", "Nothing moved. Your balance did not change."],
  ["Label/Default", "type-label", "Daily buy limit"],
  ["Label/Caption", "type-caption", "Updated 4 s ago"],
  ["Number/Large", "type-num-lg", "500.00 tUSDC"],
  ["Number/Default", "type-num", "0.9594 tNVDA shares"],
  ["Number/Small", "type-num-sm", "0x3f9a…c21e"],
];

const spaces = [1, 2, 3, 4, 6, 8, 12, 16];
const labels = ["Base Sepolia test network", "Test money: tUSDC", "Test stock, not NVIDIA stock", "Sample data"];

// "bg/page" -> "--color-bg-page"
const colorVar = (token: string) => `var(--color-${token.replace("/", "-")})`;

function Section({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-[20px] items-start">
      <h2 className="type-h2 text-text-primary">{title}</h2>
      <p className="type-body text-text-secondary w-[880px]">{intro}</p>
      {children}
    </section>
  );
}

export default function FoundationsSpecimen() {
  return (
    <main className="bg-bg-page flex flex-col gap-[56px] items-start p-(--space-16)">
      <header className="flex flex-col gap-(--space-3)">
        <h1 className="type-display text-text-primary">Pango foundations</h1>
        <p className="type-body-lg text-text-secondary w-[880px]">
          Direction Burrow. Light theme, desktop. Every value on a screen must come from these tokens.
        </p>
      </header>

      <Section
        title="Colour has one job each"
        intro="Colour says who or what happened. Shape and badges say the state. Green, red and amber are never decoration."
      >
        {swatchRows.map((row) => (
          <div key={row.title} className="contents">
            <h3 className="type-h3 text-text-primary">{row.title}</h3>
            <div className="flex gap-(--space-4) items-start">
              {row.items.map(([token, label]) => (
                <div key={token} className="flex flex-col gap-(--space-2) w-[152px]">
                  <div
                    className="h-[88px] rounded-md border-2 border-border-strong"
                    style={{ background: colorVar(token) }}
                  />
                  <p className="type-num-sm text-text-primary">{token}</p>
                  <p className="type-caption text-text-secondary">{label}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Section>

      <Section
        title="Type"
        intro="Bricolage Grotesque for headings, Inter for reading, JetBrains Mono for numbers, amounts and hashes. Smallest text is 12 px. Never scale text down to fit: reflow or give it its own row."
      >
        {typeRows.map(([style, cls, sample]) => (
          <div key={style} className="flex gap-(--space-8) items-center">
            <p className="type-num-sm text-text-secondary w-[160px]">{style}</p>
            <p className={`${cls} text-text-primary whitespace-nowrap`}>{sample}</p>
          </div>
        ))}
      </Section>

      <Section
        title="Spacing, radius, outline"
        intro="Spacing on a 4 px base. Buttons are pills. Cards have no outline: a soft clay shadow with a white inner highlight lifts them. Glass panels float over scenes."
      >
        <div className="flex gap-(--space-6) items-end">
          {spaces.map((n) => (
            <div key={n} className="flex flex-col gap-(--space-2) items-start">
              <div className="h-(--space-6) bg-brand-pango" style={{ width: `var(--space-${n})` }} />
              <p className="type-num-sm text-text-secondary whitespace-nowrap">space/{n}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-(--space-6) items-start">
          {[
            ["radius/sm", "h-[80px] rounded-sm border border-border-default"],
            ["radius/md + Shadow/Card", "h-[80px] rounded-md border border-border-default shadow-card"],
            ["radius/lg + Shadow/Card Raised", "h-[80px] rounded-lg border border-border-default shadow-card-raised"],
            ["radius/full", "h-[40px] rounded-full border border-border-default"],
          ].map(([label, cls]) => (
            <div key={label} className="flex flex-col gap-(--space-2) items-start">
              <div className={`w-[120px] bg-bg-surface ${cls}`} />
              {/* zero width space after "/" so it wraps where Figma wraps */}
              <p className="type-num-sm text-text-secondary w-[160px]">{label.replaceAll("/", "/​")}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Labels that never go away"
        intro="Every screen shows the test network. Every money amount says test money. Every sample block says sample."
      >
        <div className="flex gap-(--space-3) items-start">
          {labels.map((l) => (
            <span
              key={l}
              className="type-label text-text-primary bg-bg-glass border border-border-default rounded-full px-(--space-3) py-[6px] whitespace-nowrap"
            >
              {l}
            </span>
          ))}
        </div>
      </Section>
    </main>
  );
}
