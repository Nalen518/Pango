"use client";
import { Mark, type MarkKind } from "./Mark";

// Figma Trick menu 58:1304. The six presets grouped by the guard check that stops each one.
// Picking a row fills the input with the trick text; nothing is sent until Try it.
export type Trick = { id: string; label: string; answer: string; prompt: string };
export type TrickGroup = { title: string; mark: MarkKind; tricks: Trick[] };

export function TrickMenu({
  groups,
  tried = [],
  forceHover,
  onPick,
  dimmed,
  className = "w-[576px]",
}: {
  groups: TrickGroup[];
  /** Preset ids already tried this session: red answer plus the curled mark. */
  tried?: string[];
  /** Dev page only: show the hover look on this preset id. */
  forceHover?: string;
  onPick?: (trick: Trick) => void;
  /** Paused console (62:2595): the menu is dimmed and cannot be used. */
  dimmed?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-(--space-3) items-start ${dimmed ? "opacity-45" : ""} ${className}`}>
      <h3 className="type-h3 text-text-primary">Try another one</h3>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-[2px] pt-[10px] w-full">
          <p className="flex gap-(--space-2) items-center pb-(--space-1) type-label-mono text-text-secondary">
            <Mark kind={g.mark} size={18} />
            {g.title}
          </p>
          {g.tricks.map((t) => {
            const isTried = tried.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                disabled={dimmed}
                onClick={() => onPick?.(t)}
                data-force={forceHover === t.id ? "hover" : undefined}
                className="group flex gap-(--space-2) items-end pl-[26px] pr-(--space-2) py-(--space-2) w-full rounded-[10px] text-left enabled:hover:bg-bg-surface data-[force=hover]:bg-bg-surface"
              >
                <span className="type-body-strong text-text-primary whitespace-nowrap">{t.label}</span>
                <span aria-hidden className="flex-1 min-w-px h-[1.5px] bg-[url(/icons/leader.svg)] bg-repeat-x" />
                <span
                  className={`type-num-sm whitespace-nowrap ${
                    isTried ? "text-status-blocked" : "text-text-secondary group-enabled:group-hover:text-text-primary group-data-[force=hover]:text-text-primary"
                  }`}
                >
                  {t.answer}
                </span>
                {isTried ? (
                  <Mark kind="blocked" size={14} label="tried, blocked" className="self-center" />
                ) : (
                  <span aria-hidden className="type-body-strong text-text-primary hidden group-enabled:group-hover:inline group-data-[force=hover]:inline">
                    →
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
      <p className="type-label text-text-secondary">Pick a trick and it fills the box above, word for word.</p>
    </div>
  );
}
