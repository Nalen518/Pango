"use client";
import Link from "next/link";
import { useState } from "react";
import { AppShell, type Role } from "@/components/AppShell";
import { Button, buttonLook } from "@/components/Button";
import { Mark, type MarkKind } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { PangoCapsule } from "@/components/PangoCapsule";
import { PlateMeter } from "@/components/PlateMeter";
import { pose, stockState } from "@/lib/account";
import { fixed } from "@/lib/attempt";
import type { Snapshot } from "@/lib/chain";
import { plateFor } from "@/lib/limits";

// Limits (Figma 77:3 Owner, 77:492 Visitor, 95:413 Form error). Values from SAMPLE-DATA, or the chain (F2, read only).
// Live with the owner connected, the fields are a form (lib/limits.ts) saved in one wallet transaction. The static
// frames keep their sample edits and errors. Discard works in both: it drops the pending edits (and the error frame's bad values) back to the saved limits.
export type LimitsState = "owner" | "visitor" | "error";

type Field = {
  label: string;
  hint: string;
  value: string;
  unit: string;
  /** Owner frame: the pending edit; the saved value shows as "changed, was …". */
  edit?: string;
  /** Form error frame only: value shown and the one line fix. */
  error?: [value: string, message: string];
};
type Group = { mark: MarkKind; title: string; intro?: string; fields: Field[] };

const groups: Group[] = [
  {
    mark: "pango",
    title: "Your agent",
    fields: [{ label: "Agent address", hint: "The only key that can ask PangoGuard to trade for you. It can never withdraw.", value: "0x41d2…9b07", unit: "Pango" }],
  },
  {
    mark: "owner",
    title: "Money limits",
    intro: "Checked before any money leaves your wallet. They reset at 00:00 UTC.",
    fields: [
      {
        label: "Most for one trade",
        hint: "Pango can’t spend more than this in a single buy.",
        value: "100",
        unit: "tUSDC",
        error: ["400", "Must be 300 or less, what Pango can buy in a whole day."],
      },
      { label: "Buys a day", hint: "Total Pango can buy in one day.", value: "250", unit: "tUSDC", edit: "300" },
      { label: "Sells a day", hint: "Total value Pango can sell in one day.", value: "150", unit: "tUSDC" },
    ],
  },
  {
    mark: "passed",
    title: "Fair price",
    intro: "How far a trade may be from the reference price.",
    fields: [
      { label: "Band when the price is fresh", hint: "A buy above this, or a sell below it, is refused.", value: "1", unit: "%" },
      { label: "Band when the price is old", hint: "Tighter, because an old price is less trustworthy.", value: "0.25", unit: "%" },
      { label: "Price counts as old after", hint: "Weekends usually pass this.", value: "26", unit: "hours" },
      { label: "Stop trading after", hint: "No trades at all with a price older than this.", value: "72", unit: "hours" },
    ],
  },
  {
    mark: "allowance",
    title: "Per stock",
    intro: "Same for tNVDA and tAAPL in this demo. Shown for tNVDA.",
    fields: [
      {
        label: "Share limit",
        hint: "Most shares Pango can hold for you. After a split, raise it by the split ratio, for example 10 times for a 10 for 1 split.",
        value: "1.5",
        unit: "shares",
      },
      {
        label: "Weight range",
        hint: "The research can’t set a target outside this.",
        value: "10 to 40",
        unit: "%",
        error: ["45 to 40", "The low end must be below the high end, 40."],
      },
      { label: "Split pause", hint: "No trading this long before and after a split takes effect.", value: "1", unit: "hour" },
    ],
  },
  {
    mark: "checked",
    title: "Rebalancing",
    intro: "When Pango trades back to target.",
    fields: [
      { label: "Close enough", hint: "A trade may land this far from the target.", value: "2", unit: "points" },
      { label: "Rebalance when off by", hint: "Pango starts trading back past this drift.", value: "5", unit: "points", edit: "4" },
      { label: "Wait between new targets", hint: "Stops anyone rewriting targets in a loop.", value: "60", unit: "seconds" },
    ],
  },
];

// One plate per 25 tUSDC of the limit. shortcut: SAMPLE-DATA values until phase 5 reads the day's totals from chain.
const meters: [used: number, limit: number, label: string, cap: string][] = [
  [150, 250, "Bought today", "limit"],
  [0, 150, "Sold today", "limit"],
  [150, 300, "Pulled from the wallet", "ceiling"],
];

/** The live values by field label, plus the meters and the wallet ceiling line, from the chain snapshot. */
export function liveValues(s: Snapshot) {
  const whole = (v: bigint) => fixed(v.toString(), 6, 0);
  const c = s.stocks[0].cfg;
  const [min, max] = s.stocks[0].bounds;
  const n = (x: number) => String(x);
  const usdcPerm = s.permissions[0];
  const values: Record<string, string> = {
    "Agent address": `${s.agent.slice(0, 6)}…${s.agent.slice(-4)}`,
    "Most for one trade": whole(s.mandate[0]),
    "Buys a day": whole(s.mandate[1]),
    "Sells a day": whole(s.mandate[2]),
    "Band when the price is fresh": n(c.bandBps / 100),
    "Band when the price is old": n(c.staleBandBps / 100),
    "Price counts as old after": n(c.maxStaleness / 3600),
    "Stop trading after": n(c.hardStaleLimit / 3600),
    "Share limit": fixed(c.maxShares.toString(), 18, 1),
    "Weight range": `${min / 100} to ${max / 100}`,
    "Split pause": n(c.corporateActionWindow / 3600),
    "Close enough": n(s.tolerance[0] / 100),
    "Rebalance when off by": n(s.tolerance[1] / 100),
    "Wait between new targets": n(Number(s.targetsCooldown)),
  };
  const num = (v: bigint) => Number(whole(v));
  const live: typeof meters = [
    [num(s.spentToday), num(s.mandate[1]), "Bought today", "limit"],
    [num(s.soldToday), num(s.mandate[2]), "Sold today", "limit"],
    [num(usdcPerm.period?.spend ?? 0n), num(usdcPerm.allowance), "Pulled from the wallet", "ceiling"],
  ];
  const shares = fixed(s.permissions[1].allowance.toString(), 18, 1);
  return { values, meters: live, ceiling: `${whole(usdcPerm.allowance)} tUSDC a day, plus ${shares} shares a day of each stock for sells` };
}

/** The live owner form: edits by field label, their errors, and the wallet save (LiveLimits). */
export type LimitsForm = {
  edits: Record<string, string>;
  errors: Record<string, string>;
  changed: string[];
  set: (label: string, value: string) => void;
  discard: () => void;
  save: () => void;
  busy?: string;
  note?: string;
};

/** D39: the owner's wallet ceiling editor (LiveLimits). One batch revokes the old permission and approves the new one. */
export type CeilingForm = {
  open: boolean;
  value: string;
  error?: string;
  changed: boolean;
  busy?: string;
  note?: string;
  unsent: boolean;
  start: () => void;
  set: (v: string) => void;
  cancel: () => void;
  save: () => void;
  resend: () => void;
};

function Row({ f, state, discarded, form }: { f: Field; state: LimitsState; discarded: boolean; form?: LimitsForm }) {
  const live = f.label === "Agent address" ? undefined : form; // the agent key stays read only
  const typed = live?.edits[f.label] ?? f.value;
  const error: Field["error"] = live ? (live.errors[f.label] ? [typed, live.errors[f.label]] : undefined) : state === "error" && !discarded ? f.error : undefined;
  const changed = live ? live.changed.includes(f.label) : state !== "visitor" && !discarded && f.edit !== undefined;
  const value = live ? typed : state === "visitor" ? f.value : (error?.[0] ?? (changed ? f.edit! : f.value));
  const asText = !live && (state === "visitor" || !!form);
  return (
    <div className="flex gap-(--space-8) items-center py-[14px] border-b border-border-default">
      <div className="flex-1 min-w-px flex flex-col gap-[2px]">
        <p className="flex gap-[6px] items-center type-body-strong text-text-primary whitespace-nowrap">
          {error && <Mark kind="unknown" size={18} />}
          {f.label}
        </p>
        <p className="type-label text-text-secondary">{f.hint}</p>
      </div>
      <div className="flex flex-col gap-(--space-1) items-end">
        {asText ? (
          <p className="flex gap-(--space-2) items-center w-[240px] py-[10px]">
            <span className="flex-1 type-num text-text-primary">{value}</span>
            <span className="type-label text-text-secondary">{f.unit}</span>
          </p>
        ) : (
          <label
            className={`flex gap-(--space-2) items-center w-[240px] px-[14px] py-[10px] bg-bg-surface rounded-[12px] ${
              error ? "border-3 border-border-strong" : changed ? "border-2 border-border-strong" : "border border-border-default"
            }`}
          >
            {error && <Mark kind="unknown" size={18} />}
            <span className="sr-only">{f.label}</span>
            {live ? (
              <input
                className="flex-1 min-w-px bg-transparent type-num text-text-primary"
                aria-label={`${f.label}, ${f.unit}`}
                inputMode="decimal"
                value={value}
                aria-invalid={!!error}
                disabled={!!live.busy}
                onChange={(e) => live.set(f.label, e.target.value)}
              />
            ) : (
              <span className="flex-1 min-w-px type-num text-text-primary">{value}</span>
            )}
            <span className="type-label text-text-secondary">{f.unit}</span>
          </label>
        )}
        {error && (
          <p className="flex gap-[6px] items-center type-caption text-text-primary whitespace-nowrap" role="alert">
            <Mark kind="unknown" size={16} />
            {error[1]}
          </p>
        )}
        {!error && changed && <p className="type-caption text-text-primary whitespace-nowrap">changed, was {f.value}</p>}
      </div>
    </div>
  );
}

function GroupHead({ mark, title, intro }: { mark: MarkKind; title: string; intro?: string }) {
  return (
    <>
      <h2 className="flex gap-(--space-2) items-center pb-(--space-1) type-h3 text-text-primary">
        <Mark kind={mark} size={22} />
        {title}
      </h2>
      {intro && <p className="type-label text-text-secondary">{intro}</p>}
    </>
  );
}

/** live: the chain snapshot (read only until F3); unlinked: live mode with no account known, so this is the sample. */
/** owner: live mode with the owner connected (role from the wallet); form: the editable fields, live owner only. */
export function LimitsView({ state, live, unlinked, owner, form, ceiling }: { state: LimitsState; live?: Snapshot; unlinked?: boolean; owner?: boolean; form?: LimitsForm; ceiling?: CeilingForm }) {
  const role: Role = owner || state !== "visitor" ? "owner" : "visitor";
  const v = live ? liveValues(live) : null;
  const p = live ? pose(live, false).pose : "Walking";
  const [discarded, setDiscarded] = useState(false);
  return (
    <AppShell tab="limits" role={role} paused={live?.paused} capsule={<PangoCapsule pose={p} words={live?.paused ? "Paused" : live?.stocks.some((_, i) => stockState(live, i).stopped) ? "Price too old" : "All clear"} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">Your limits are the hard edges.</h1>
          <p className="type-body-lg text-text-secondary">
            {role === "visitor"
              ? "PangoGuard enforces these on every trade, whatever Pango is told. You are viewing a demo account, so only its owner can change them."
              : "PangoGuard enforces these on every trade, whatever Pango is told. Only your Base Account can change them."}
          </p>
          {unlinked && <p className="type-label text-text-secondary">Sample data: the demo account is not connected yet.</p>}
        </header>

        <section className="flex items-end justify-between px-[40px] pt-[36px] pb-(--space-8) border border-border-default rounded-lg" aria-label="Used today">
          {(v?.meters ?? meters).map(([used, limit, label, cap]) => {
            const size = plateFor(limit);
            const plates = Math.ceil(limit / size); // uneven limits round up: 310 is 13 plates of 25
            const filled = Math.min(plates, Math.floor(used / size));
            return (
              <div key={label} className="flex flex-col gap-(--space-1) items-center">
                <div className="relative h-[150px] w-[260px]">
                  <PlateMeter plates={plates} filled={filled} />
                  <p className="absolute inset-x-0 top-[70px] text-center type-num-display text-text-primary">{used}</p>
                </div>
                <p className="type-body-strong text-text-primary">{label}</p>
                <p className="type-label text-text-secondary">
                  {filled} of {plates} plates of {size} · {cap} {limit} tUSDC
                </p>
              </div>
            );
          })}
          <Mascot pose={p} size={140} />
        </section>

        {groups.map((g) => (
          <section key={g.title} className="flex flex-col" aria-label={g.title}>
            <GroupHead mark={g.mark} title={g.title} intro={g.intro} />
            {g.fields.map((f) => (
              <Row key={f.label} f={v ? { ...f, value: v.values[f.label] ?? f.value } : f} state={state} discarded={discarded} form={form} />
            ))}
          </section>
        ))}

        <section className="flex flex-col" aria-label="Wallet ceiling">
          <GroupHead mark="allowance" title="Wallet ceiling" intro="An outer cap set in your wallet, not here. Changing it asks for a new spend permission." />
          <div className="flex gap-(--space-4) items-center py-[14px]">
            <p className="flex-1 type-body-strong text-text-primary">{v?.ceiling ?? "300 tUSDC a day, plus 0.5 shares a day of each stock for sells"}</p>
            {ceiling && !ceiling.open && (
              <Button variant="ghost" onClick={ceiling.start} disabled={!!ceiling.busy}>
                Change in wallet
              </Button>
            )}
            {role === "owner" && (
              <Link href="/overview?confirm=revoke" className={buttonLook("ghost")}>
                Revoke
              </Link>
            )}
          </div>
          {ceiling?.open && (
            <div className="flex flex-col gap-(--space-2) items-start pb-[14px]">
              <div className="flex gap-(--space-4) items-center">
                <label
                  className={`flex gap-(--space-2) items-center w-[240px] px-[14px] py-[10px] bg-bg-surface rounded-[12px] ${
                    ceiling.error ? "border-3 border-border-strong" : ceiling.changed ? "border-2 border-border-strong" : "border border-border-default"
                  }`}
                >
                  {ceiling.error && <Mark kind="unknown" size={18} />}
                  <input
                    className="flex-1 min-w-px bg-transparent type-num text-text-primary"
                    aria-label="Wallet ceiling, tUSDC a day"
                    inputMode="decimal"
                    value={ceiling.value}
                    aria-invalid={!!ceiling.error}
                    disabled={!!ceiling.busy}
                    onChange={(e) => ceiling.set(e.target.value)}
                  />
                  <span className="type-label text-text-secondary">tUSDC a day</span>
                </label>
                <Button variant="ghost" onClick={ceiling.cancel} disabled={!!ceiling.busy}>
                  Cancel
                </Button>
                <Button onClick={ceiling.save} disabled={!!ceiling.busy || !!ceiling.error || !ceiling.changed}>
                  {ceiling.busy ?? "Save in wallet"}
                </Button>
              </div>
              {ceiling.error && (
                <p className="flex gap-[6px] items-center type-caption text-text-primary whitespace-nowrap" role="alert">
                  <Mark kind="unknown" size={16} />
                  {ceiling.error}
                </p>
              )}
              <p className="type-label text-text-secondary">Changing the ceiling replaces your spend permission. One wallet confirmation, test gas only. Money does not move.</p>
            </div>
          )}
          {ceiling?.note && (
            <div className="flex gap-(--space-4) items-center pb-[14px]">
              <p className="type-body text-text-primary" role="status">
                {ceiling.note}
              </p>
              {ceiling.unsent && (
                <Button variant="ghost" onClick={ceiling.resend} disabled={!!ceiling.busy}>
                  Tell Pango again
                </Button>
              )}
            </div>
          )}
        </section>
      </div>

      {form && (form.changed.length > 0 || form.busy || form.note) && (
        <div className="fixed left-[120px] bottom-[56px] flex gap-(--space-4) items-center px-(--space-6) py-[14px] rounded-full bg-bg-glass backdrop-blur-[6px] drop-shadow-glass" role="region" aria-label="Unsaved changes">
          <p className="type-body text-text-primary whitespace-nowrap" role="status">
            {form.note ??
              (Object.keys(form.errors).length
                ? `Fix ${Object.keys(form.errors).length} limits before saving. Nothing was sent to your wallet.`
                : `${form.changed.length} changes. Saving is a quick wallet confirmation, test gas only. Money does not move.`)}
          </p>
          {form.changed.length > 0 && (
            <>
              <Button variant="ghost" onClick={form.discard} disabled={!!form.busy}>
                Discard
              </Button>
              <Button onClick={form.save} disabled={!!form.busy || Object.keys(form.errors).length > 0}>
                {form.busy ?? "Save in wallet"}
              </Button>
            </>
          )}
        </div>
      )}
      {!form && state !== "visitor" && !discarded && (
        <div className="fixed left-[120px] bottom-[56px] flex gap-(--space-4) items-center px-(--space-6) py-[14px] rounded-full bg-bg-glass backdrop-blur-[6px] drop-shadow-glass" role="region" aria-label="Unsaved changes">
          <p className="type-body text-text-primary whitespace-nowrap">
            {state === "error"
              ? "Fix 2 limits before saving. Nothing was sent to your wallet."
              : "2 changes. Saving is a quick wallet confirmation, test gas only. Money does not move."}
          </p>
          <Button variant="ghost" onClick={() => setDiscarded(true)}>
            Discard
          </Button>
          <Button disabled={state === "error"}>Save in wallet</Button>
        </div>
      )}
    </AppShell>
  );
}
