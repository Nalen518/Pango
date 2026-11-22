import { Mark, type MarkKind } from "./Mark";

// In app notice (Figma 111:1624): what happened, what to do next, what happened to my money.
export function Notice({ mark, title, happened, next, money }: { mark: MarkKind; title: string; happened: string; next: string; money: string }) {
  return (
    <section className="flex flex-col gap-(--space-3) px-(--space-6) py-[20px] bg-bg-surface border-2 border-border-strong rounded-[20px]" role="status">
      <h2 className="flex gap-[10px] items-center type-h3 text-text-primary">
        <Mark kind={mark} size={26} />
        {title}
      </h2>
      <dl className="contents">
        {(
          [
            ["Happened", happened],
            ["Next", next],
            ["Money", money],
          ] as const
        ).map(([label, text]) => (
          <div key={label} className="flex gap-(--space-3) items-start pt-(--space-2) border-t border-border-default">
            <dt className="type-label text-text-secondary w-[90px] shrink-0">{label}</dt>
            <dd className="flex-1 min-w-px type-body text-text-primary">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
