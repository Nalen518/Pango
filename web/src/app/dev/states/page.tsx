import { Mark } from "@/components/Mark";
import { stateGroups, type StateCard, type StateGroup } from "@/lib/states";

// States board (Figma 80:3): every refusal, wait and edge case. Gate 4 check page.
const titleTone: Record<StateGroup["tone"], string> = {
  blocked: "text-status-blocked",
  waiting: "text-status-waiting-text",
  neutral: "text-text-primary",
};

function Card({ c, tone }: { c: StateCard; tone: StateGroup["tone"] }) {
  return (
    <article className="w-[338px] flex flex-col gap-[10px] px-[20px] py-[18px] bg-bg-surface rounded-md drop-shadow-card inset-shadow-highlight">
      <header className="flex gap-[10px] items-start">
        <Mark kind={c.mark} size={22} />
        <div className="flex-1 min-w-px flex flex-col gap-[2px]">
          <h3 className={`type-body-strong ${titleTone[tone]}`}>{c.title}</h3>
          <p className="type-num-sm text-text-secondary">{c.code}</p>
        </div>
      </header>
      <dl className="contents">
        {(
          [
            ["Happened", c.happened],
            ["Next", c.next],
            ["Money", c.money],
          ] as const
        ).map(([label, text]) => (
          <div key={label} className="flex gap-[10px] items-start pt-[6px] border-t border-border-default">
            <dt className="w-[64px] shrink-0 type-caption text-text-secondary">{label}</dt>
            <dd className="flex-1 min-w-px type-label text-text-primary">{text}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export default function StatesBoard() {
  return (
    <main className="w-[1520px] flex flex-col gap-[56px] p-[48px] bg-bg-page">
      <header className="flex flex-col gap-(--space-2)">
        <h1 className="type-h1 text-text-primary">States board</h1>
        <p className="w-[1000px] type-body-lg text-text-secondary">
          Every refusal, wait and edge case. Each card says what happened, what to do next, and what happened to the money. Titles are the exact receipt texts.
        </p>
      </header>
      {stateGroups.map((g) => (
        <section key={g.title} className="flex flex-col gap-(--space-4)" aria-label={g.title}>
          <p className="flex gap-(--space-3) items-end whitespace-nowrap">
            <span className="type-h2 text-text-primary">{g.title}</span>
            <span className="type-label text-text-secondary">{g.note}</span>
          </p>
          <div className="flex flex-wrap gap-(--space-6) items-start">
            {g.cards.map((c) => (
              <Card key={c.code} c={c} tone={g.tone} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
