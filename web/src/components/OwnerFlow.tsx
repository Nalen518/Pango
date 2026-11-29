import Image from "next/image";
import { Fragment } from "react";
import { Mark, type MarkKind } from "./Mark";
import Link from "next/link";
import { Button, buttonLook } from "./Button";
import { FadeOnChange } from "./motion/FadeOnChange";
import { Replay } from "./motion/Replay";
import { m } from "@/lib/motion";

// Figma Owner flow 46:1734. Boxless. Every wallet step says what is signed, what it costs and whether money moves.
export type OwnerFlowState =
  | "connect"
  | "not-base-account"
  | "set-limits"
  | "allow-spending"
  | "signing"
  | "submitting"
  | "active"
  | "could-not-submit"
  | "rejected"
  | "revoke"
  | "pause"
  | "resume";

/** proof: a link line; a string is its href (a transaction on Basescan). */
type Line = [label: string, value: string, proof?: true | string];
type PermStatus = [MarkKind, string, "waiting"?];
type Btn = [label: string, variant: "primary" | "secondary" | "ghost", loading?: true];

const steps = ["Connect", "Set limits", "Allow spending"];
const permissions = [
  ["tUSDC, up to 300 tUSDC a day", "for buys"],
  ["tNVDA, up to 0.5 shares a day", "for sells"],
  ["tAAPL, up to 0.5 shares a day", "for sells"],
];
const all = (s: PermStatus): PermStatus[] => [s, s, s];

// trail: index of the current step (3 = all done), absent for the confirm modals.
const states: Record<OwnerFlowState, { trail?: number; title: string; perms?: PermStatus[]; lines: Line[]; buttons: Btn[] }> = {
  connect: {
    trail: 0,
    title: "Connect your Base Account",
    lines: [
      ["Why Base Account", "Only a Base Account can give Pango a capped spending permission you can revoke. MetaMask cannot."],
      ["It costs", "Nothing. Connecting is free."],
    ],
    buttons: [["Connect Base Account", "primary"]],
  },
  "not-base-account": {
    trail: 0,
    title: "This wallet can’t give spending permission",
    lines: [
      ["What happened", "You connected a wallet that is not a Base Account."],
      ["What to do", "Connect a Base Account. You can make one with a passkey in a minute."],
    ],
    buttons: [["Use a Base Account", "secondary"]],
  },
  "set-limits": {
    trail: 1,
    title: "Set your agent and limits",
    lines: [
      ["Agent", "Pango agent 0x41d2…9b07"],
      ["Limits", "100 tUSDC per trade. 250 a day for buys, 150 a day for sells."],
      ["It costs", "A quick wallet confirmation, test gas only."],
      ["Money moves", "No."],
    ],
    buttons: [["Save in wallet", "primary"]],
  },
  "allow-spending": {
    trail: 2,
    title: "Let Pango spend, within your limits",
    perms: all(["allowance", "to sign"]),
    lines: [
      ["Your money", "Stays in your wallet. PangoGuard pulls only what one trade needs and sends the result straight back."],
      ["It costs", "Free. You only sign."],
      ["Money moves", "No, not now."],
      ["Change your mind", "Revoke any time from your wallet."],
    ],
    buttons: [["Sign 3 permissions", "primary"]],
  },
  signing: {
    trail: 2,
    title: "Signing 2 of 3",
    perms: [["passed", "signed"], ["sending", "signing", "waiting"], ["open", "next"]],
    lines: [["Waiting for", "Your wallet window."]],
    buttons: [["Waiting for wallet", "primary", true]],
  },
  submitting: {
    trail: 2,
    title: "Submitting your permissions",
    perms: all(["sending", "submitting", "waiting"]),
    lines: [
      ["What happens", "Pango’s agent puts your signed permissions on chain and pays the gas."],
      ["Money moves", "No."],
    ],
    buttons: [],
  },
  active: {
    trail: 3,
    title: "Pango can trade within your limits",
    perms: all(["allowance", "active"]),
    lines: [
      ["Main limits", "100 per trade, 250 a day buys, 150 a day sells"],
      ["Wallet ceiling", "300 tUSDC a day"],
      ["Proof", "0x7d21…a03f", true],
    ],
    buttons: [],
  },
  "could-not-submit": {
    trail: 2,
    title: "We couldn’t submit your permissions",
    lines: [
      ["What happened", "The network did not take the transaction."],
      ["Money moved", "None. Nothing changed in your wallet."],
      ["What to do", "Try again."],
    ],
    buttons: [["Try again", "primary"]],
  },
  rejected: {
    trail: 2,
    title: "You said no in your wallet",
    lines: [
      ["Money moved", "None."],
      ["What it means", "Pango can’t trade for you until you allow spending."],
    ],
    buttons: [["Try again", "secondary"]],
  },
  revoke: {
    title: "Stop Pango from spending?",
    lines: [
      ["What happens", "Pango can’t pull any more money. Your balances stay in your wallet."],
      ["It costs", "A quick wallet confirmation, test gas only."],
    ],
    buttons: [["Revoke in wallet", "primary"], ["Keep it", "ghost"]],
  },
  pause: {
    title: "Pause Pango?",
    lines: [
      ["What happens", "Pango stops trading for your account. Your permissions stay."],
      ["It costs", "A quick wallet confirmation, test gas only."],
    ],
    buttons: [["Pause in wallet", "primary"], ["Keep trading", "ghost"]],
  },
  resume: {
    title: "Wake Pango up?",
    lines: [
      ["What happens", "Pango can trade again, within your limits."],
      ["It costs", "A quick wallet confirmation, test gas only."],
    ],
    buttons: [["Resume in wallet", "primary"], ["Keep paused", "ghost"]],
  },
};
export type OwnerFlowCopy = Partial<{ title: string; perms: PermStatus[]; lines: Line[]; buttons: Btn[] }>;

// Motion (MOTION.md "Permission grant", Figma 108:702): when a step changes the flow fades in (240 ms) and each
// permission row whose status changed pops its mark from 0.6 (240 ms spring). Nothing moves on first load.
/** cancelHref: where the ghost button ("Keep it", "Keep trading") goes; it closes the confirm dialogs.
 *  copy: the live owner flow's wording for this step (D34: MetaMask transactions); the ?state= frames use the design's.
 *  onPrimary: the step's wallet action, run by its primary or secondary button. */
export function OwnerFlow({ state, cancelHref, copy, onPrimary }: { state: OwnerFlowState; cancelHref?: string; copy?: OwnerFlowCopy; onPrimary?: () => void }) {
  const s = { ...states[state], ...copy };
  return (
    <FadeOnChange on={state} className="flex flex-col gap-(--space-6) items-start w-[480px]">
      {s.trail !== undefined && (
        <ol className="flex gap-(--space-2) items-center" aria-label="Setup steps">
          {steps.map((step, i) => {
            const done = i < s.trail!;
            const here = i === s.trail;
            return (
              <Fragment key={step}>
                {i > 0 && <Image src="/icons/trail-dash.svg" width={31} height={4} alt="" aria-hidden />}
                <li className="flex gap-(--space-2) items-center" aria-current={here ? "step" : undefined}>
                  <Mark kind={done ? "passed" : here ? "pango" : "open"} size={22} />
                  <span className={`type-body-strong whitespace-nowrap ${here ? "text-text-primary" : "text-text-secondary"}`}>{step}</span>
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}

      <h2 className="type-h2 text-text-primary">{s.title}</h2>

      {s.perms && (
        <ul className="flex flex-col w-full">
          {permissions.map(([title, sub], i) => {
            const [mark, status, tone] = s.perms![i];
            return (
              <li key={title} className={`flex gap-(--space-3) items-center py-(--space-3) border-t border-border-default ${i === 2 ? "border-b" : ""}`}>
                <Replay on={status} motion="m-in" style={m({ f: 0, t: 240, s: 0.6, spring: true })} className="flex">
                  <Mark kind={mark} size={22} />
                </Replay>
                <div className="flex flex-col gap-[2px] flex-1 min-w-px whitespace-nowrap">
                  <p className="type-body-strong text-text-primary">{title}</p>
                  <p className="type-label text-text-secondary">{sub}</p>
                </div>
                <p className={`type-num-sm whitespace-nowrap ${tone === "waiting" ? "text-status-waiting-text" : "text-text-secondary"}`}>{status}</p>
              </li>
            );
          })}
        </ul>
      )}

      <dl className="flex flex-col gap-(--space-3) w-full">
        {s.lines.map(([label, value, proof]) => (
          <div key={label} className="flex gap-(--space-4) items-start w-full">
            <dt className="type-label text-text-secondary w-[120px] shrink-0">{label}</dt>
            {proof ? (
              <dd className="flex-1 min-w-px type-num-sm">
                <a href={typeof proof === "string" ? proof : "#"} target={typeof proof === "string" ? "_blank" : undefined} rel="noreferrer" className="text-proof-link underline">
                  {value}
                </a>
              </dd>
            ) : (
              <dd className="flex-1 min-w-px type-body text-text-primary">{value}</dd>
            )}
          </div>
        ))}
      </dl>

      {s.buttons.length > 0 && (
        <div className="flex gap-(--space-2) items-center">
          {s.buttons.map(([label, variant, loading]) =>
            variant === "ghost" && cancelHref ? (
              <Link key={label} href={cancelHref} scroll={false} className={buttonLook("ghost")}>
                {label}
              </Link>
            ) : (
              <Button key={label} variant={variant} loading={loading} loadingLabel={label} onClick={onPrimary}>
                {label}
              </Button>
            ),
          )}
        </div>
      )}
    </FadeOnChange>
  );
}

export const ownerFlowStates = Object.keys(states) as OwnerFlowState[];
