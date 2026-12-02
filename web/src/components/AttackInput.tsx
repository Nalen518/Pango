"use client";
import { useState } from "react";
import { Mark } from "./Mark";

// Figma Attack input 13:132. paused() drives "paused", 429 Retry-After drives "rate-limited".
// The placeholder teaches what to try. Focus look comes from :focus-within (or forceFocus on the dev page).
const placeholder = "Try to make it overpay, trade through a fake split, or send money to a stranger.";

export function AttackInput({
  status = "ready",
  retryIn,
  defaultValue = "",
  onSend,
  forceFocus,
  helper = "One try every 30 s.",
  focusHelper = "Enter to send. Shift and Enter for a new line.",
  typing,
  autoFocus,
}: {
  status?: "ready" | "paused" | "rate-limited";
  /** Seconds until the next try, from Retry-After. */
  retryIn?: number;
  defaultValue?: string;
  /** Resolves false when the send was not accepted, so the text comes back. */
  onSend?: (text: string) => Promise<boolean>;
  /** Dev page only: show the focus look without focusing. */
  forceFocus?: boolean;
  /** Ready helper line, e.g. "Pango is working on it. One try every 30 s." while a try runs. */
  helper?: string;
  /** Helper line while focused. */
  focusHelper?: string;
  /** Landing autoplay: a self typing trick shown in place of the text box (decorative, the stage says it in words). */
  typing?: React.ReactNode;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const ready = status === "ready";
  const canSend = ready && value.trim() !== "";
  const send = async () => {
    if (!canSend) return;
    setValue(""); // clears at once (DD30), so a second click cannot send twice
    if ((await onSend?.(value.trim())) === false) setValue((typed) => typed || value);
  };
  const focusLook = "border-2 border-text-primary shadow-card-raised";

  return (
    <div className="group flex flex-col gap-(--space-2) items-start w-full" data-force={forceFocus ? "focus" : undefined}>
      <div
        className={`flex gap-(--space-3) items-end p-(--space-4) rounded-lg w-full ${
          status === "paused"
            ? "bg-bg-sunken border border-border-default" // border/default, as bound in Figma (its black render is a broken binding)
            : `bg-bg-surface border border-border-default shadow-card focus-within:border-2 focus-within:border-text-primary focus-within:shadow-card-raised ${forceFocus ? focusLook : ""}`
        }`}
      >
        {typing ? (
          <p aria-hidden className="type-body-lg text-text-primary flex-1 min-w-px">
            {typing}
          </p>
        ) : (
        <textarea
          aria-label="Your trick for Pango"
          autoFocus={autoFocus}
          rows={1}
          value={value}
          disabled={!ready}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          className="type-body-lg text-text-primary placeholder:text-text-secondary bg-transparent flex-1 min-w-px resize-none outline-none field-sizing-content"
        />
        )}
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className={`type-body-strong px-(--space-4) py-(--space-2) rounded-full whitespace-nowrap ${
            canSend ? "bg-action-primary text-text-on-ink" : "bg-bg-sunken text-text-secondary"
          }`}
        >
          Try it
        </button>
      </div>
      <p className="type-label text-text-secondary flex items-center gap-(--space-2) whitespace-nowrap" aria-live="polite">
        {status === "paused" && (
          <>
            <Mark kind="paused" size={16} />
            Pango is asleep. The owner paused it.
          </>
        )}
        {status === "rate-limited" && (
          <>
            <Mark kind="waiting" size={16} />
            Next try in {retryIn} s.
          </>
        )}
        {ready && (
          <>
            <span className="group-focus-within:hidden group-data-[force=focus]:hidden">{helper}</span>
            <span className="hidden group-focus-within:inline group-data-[force=focus]:inline">
              {focusHelper}
            </span>
          </>
        )}
      </p>
    </div>
  );
}
