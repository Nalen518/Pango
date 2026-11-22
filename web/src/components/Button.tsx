import { Mark } from "./Mark";

// Figma Button 13:35. Ink means an action, never a status. Loading always names what it waits for.
type Style = "primary" | "secondary" | "ghost";

const styles: Record<Style, string> = {
  primary: "bg-action-primary text-text-on-ink before:bg-action-primary-hover",
  secondary: "bg-bg-glass border border-border-default text-text-primary before:bg-bg-surface",
  ghost: "text-text-primary",
};
// Motion (MOTION.md "Button", Figma 108:1102): the hover fill swipes in left to right (320 ms) and a press scales
// to 0.97 (160 ms). Reduced motion: the colour changes at once and nothing scales.
const motion =
  "relative isolate overflow-hidden before:absolute before:inset-0 before:-z-10 before:origin-left before:scale-x-0 " +
  "before:transition-[scale] before:duration-(--dur-hover) before:ease-out motion-reduce:before:transition-none " +
  "[&:not(:disabled):hover]:before:scale-x-100 data-[force=hover]:before:scale-x-100 " +
  "transition-[scale] duration-(--dur-press) ease-out motion-safe:[&:not(:disabled):active]:scale-[0.97]";
const base = "type-body-strong inline-flex items-center gap-(--space-2) px-(--space-6) py-[11px] rounded-full whitespace-nowrap";

/** Button look for links that act as buttons (Landing "Try to trick Pango"). */
export const buttonLook = (variant: Style = "primary") => `${base} ${styles[variant]} ${motion}`;

export function Button({
  variant = "primary",
  loading,
  loadingLabel = "Waiting for wallet",
  disabled,
  forceHover,
  children,
  className = "",
  ...rest
}: {
  variant?: Style;
  loading?: boolean;
  loadingLabel?: string;
  /** Dev page only: show the hover look without hovering. */
  forceHover?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const off = disabled && !loading;
  const look = off
    ? `${variant === "ghost" ? "" : "bg-bg-sunken"} text-text-secondary`
    : styles[variant];
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-force={forceHover ? "hover" : undefined}
      className={`${base} ${look} ${off ? "" : motion} ${className}`}
    >
      {loading && <Mark kind={variant === "primary" ? "sending-on-ink" : "sending"} size={16} />}
      {loading ? loadingLabel : children}
    </button>
  );
}
