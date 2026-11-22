import { Mark } from "./Mark";

// Figma Money cell 13:184. One number from chain. Cannot reach chain keeps the last known value and says so.
export type MoneyCellState = "default" | "loading" | "no-data" | "cannot-reach";

export function MoneyCell({
  label,
  value,
  sub,
  state = "default",
}: {
  label: string;
  value?: string;
  /** Line under the number, e.g. "of 250 tUSDC". */
  sub?: string;
  state?: MoneyCellState;
}) {
  return (
    <div className="bg-bg-surface border border-border-default rounded-md flex flex-col gap-(--space-1) items-start px-(--space-4) py-(--space-3) w-[220px]">
      <p className="type-caption text-text-secondary">{label}</p>
      {state === "loading" ? (
        <>
          <span className="bg-bg-sunken h-[28px] w-[120px] rounded-sm" />
          <span className="bg-bg-sunken h-[14px] w-[80px] rounded-sm" />
          <span className="sr-only">Reading your account</span>
        </>
      ) : (
        <>
          <p className={`text-text-primary whitespace-nowrap ${state === "default" ? "type-num-lg" : "type-num"}`}>
            {state === "no-data" ? "Not yet" : state === "cannot-reach" ? `Last known ${value}` : value}
          </p>
          <div className="type-caption text-text-secondary flex gap-(--space-1) items-center w-full">
            {state === "cannot-reach" && <Mark kind="unknown" size={16} />}
            <p className="flex-1">
              {state === "no-data" ? "Connect to read your account" : state === "cannot-reach" ? "Cannot reach Base Sepolia. Retrying" : sub}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
