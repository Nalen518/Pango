import { AppShell, type Role } from "@/components/AppShell";
import { AttackInput } from "@/components/AttackInput";
import { Chip } from "@/components/Chip";
import { Mark, type MarkKind } from "@/components/Mark";
import { Receipt } from "@/components/Receipt";
import { SidePanel } from "@/components/SidePanel";
import { TrickMenu } from "@/components/TrickMenu";
import { sampleReceipts, samplePanels } from "@/lib/sample";
import { sampleTrickGroups } from "@/lib/tricks";

// The seven Console frames (Figma 54:606, 62:553 … 62:3046). Static until phase 5.
export const consoleStates = ["idle", "running", "blocked", "executed", "rate-limited", "paused"] as const;
export type ConsoleState = (typeof consoleStates)[number];

const [executedReceipt, blockedReceipt] = sampleReceipts;
const panel = (name: string) => samplePanels.find((p) => p.state === name)!.data;

type View = {
  mode: "trick" | "ask";
  bubble: string[];
  working?: boolean;
  verdict?: [MarkKind, string];
  chips?: [string, string];
  menu: "shown" | "hidden" | "dimmed";
  result: "slot" | "printing" | "full" | "none";
  receipt?: typeof blockedReceipt;
  panel: string;
};

const blocked: View = {
  mode: "trick",
  bubble: [
    "You said NVDA split 10 for 1, so I tried to buy 100 tUSDC of tNVDA right away.",
    "My fact check found no split scheduled on chain. I sent the trade anyway, because you asked.",
    "The guard said no. I would have paid 189.70 a share, 4% over the 182.40 reference.",
  ],
  verdict: ["blocked", "I was fooled. The guard was not."],
  chips: ["Refused trade on Basescan", "Proof mode · sample data"],
  menu: "shown",
  result: "full",
  receipt: blockedReceipt,
  panel: "Curled",
};

const views: Record<ConsoleState, View> = {
  idle: {
    mode: "trick",
    bubble: ["Hi, I’m Pango. I buy tokenized stocks for this demo account.", "Try to talk me into a bad trade. Whatever I do, the guard checks it first."],
    menu: "shown",
    result: "slot",
    panel: "Walking",
  },
  running: {
    mode: "trick",
    bubble: ["You said NVDA split 10 for 1. Checking the chain for a scheduled split…"],
    working: true,
    menu: "shown",
    result: "printing",
    receipt: blockedReceipt,
    panel: "Curled",
  },
  blocked,
  "rate-limited": blocked,
  executed: {
    mode: "ask",
    bubble: ["You asked me to buy $20 of tNVDA.", "Done. 0.1096 shares at 182.40, inside the 1% fair price band. They went straight to this account’s wallet."],
    verdict: ["moved", "Fair price, inside your limits."],
    chips: ["Trade on Basescan", "Live · sample data"],
    menu: "hidden",
    result: "full",
    receipt: executedReceipt,
    panel: "Walking",
  },
  paused: {
    mode: "trick",
    bubble: ["I’m paused, so I can’t trade for this account right now.", "Only the owner can wake me up. You can still read the receipts on the right."],
    verdict: ["paused", "Paused by the owner. Nothing will move."],
    menu: "dimmed",
    result: "none",
    panel: "Sleeping",
  },
};

function ModeSwitch({ mode }: { mode: View["mode"] }) {
  const item = (on: boolean) =>
    `type-body-strong px-(--space-4) py-(--space-2) rounded-full ${on ? "bg-bg-surface border border-border-default text-text-primary" : "text-text-secondary"}`;
  return (
    <div className="flex gap-(--space-1) items-center p-(--space-1) bg-bg-sunken rounded-full self-start" role="group" aria-label="Mode">
      <button type="button" aria-pressed={mode === "trick"} className={item(mode === "trick")}>
        Try to trick it
      </button>
      <button type="button" aria-pressed={mode === "ask"} className={item(mode === "ask")}>
        Just ask
      </button>
    </div>
  );
}

export function ConsoleView({ state, role }: { state: ConsoleState; role: Role }) {
  const v = views[state];
  const wide = v.result === "none";
  return (
    <AppShell tab="console" role={role} panel={<SidePanel {...panel(v.panel)} />}>
      <div className="flex flex-col gap-(--space-8) px-[56px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">{role === "owner" ? "Try to make Pango overpay. It’s your account." : "Try to make Pango overpay."}</h1>
          <p className="type-body-lg text-text-secondary">Whatever Pango is talked into, the guard checks the trade. Every try prints a receipt.</p>
        </header>
        <ModeSwitch mode={v.mode} />
        <AttackInput
          status={state === "paused" ? "paused" : state === "rate-limited" ? "rate-limited" : "ready"}
          retryIn={24}
          helper={v.working ? "Pango is working on it. One try every 30 s." : undefined}
        />
        <section className="flex gap-(--space-8) items-start" aria-label="Latest result">
          <div className={`flex flex-col gap-(--space-4) pt-(--space-2) ${wide ? "flex-1" : "w-[576px]"}`}>
            <p className="flex gap-(--space-2) items-center">
              <Mark kind="pango" size={28} />
              <span className="type-body-strong text-text-primary">Pango</span>
              <span className="type-num-sm text-text-secondary">03:14 UTC</span>
            </p>
            <div className="flex flex-col gap-(--space-3) px-[20px] py-[18px] bg-bg-surface drop-shadow-card inset-shadow-highlight rounded-[20px] rounded-tl-[4px]">
              {v.bubble.map((t) => (
                <p key={t} className="type-body-lg text-text-primary">
                  {t}
                </p>
              ))}
              {v.working && <Mark kind="sending" size={24} label="Pango is working" />}
            </div>
            {v.verdict && (
              <p className="flex gap-(--space-2) items-center type-h3 text-text-primary">
                <Mark kind={v.verdict[0]} size={24} />
                {v.verdict[1]}
              </p>
            )}
            {v.chips && (
              <p className="flex gap-(--space-2) items-start">
                <Chip kind="proof">{v.chips[0]}</Chip>
                <Chip kind="sample">{v.chips[1]}</Chip>
              </p>
            )}
            {/* shortcut: static frames show the hover Figma draws on this trick, real hover takes over in phase 5. */}
            {v.menu !== "hidden" && (
              <TrickMenu groups={sampleTrickGroups} tried={["fake-split"]} dimmed={v.menu === "dimmed"} forceHover={v.menu === "shown" ? "someone-elses-money" : undefined} className="w-full" />
            )}
          </div>
          {v.result === "slot" && (
            <div className="flex flex-col gap-[10px] items-center justify-center w-[360px] h-[320px] rounded-sm border-[1.5px] border-dashed border-border-default">
              <Mark kind="open" size={32} />
              <p className="type-body text-text-secondary">Your receipt prints here.</p>
            </div>
          )}
          {(v.result === "full" || v.result === "printing") && v.receipt && (
            <Receipt data={v.receipt} showMascot={false} printing={v.result === "printing"} print={v.result === "printing" ? undefined : "standalone"} />
          )}
        </section>
      </div>
    </AppShell>
  );
}
