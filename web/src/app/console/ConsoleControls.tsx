"use client";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";
import { AttackInput } from "@/components/AttackInput";
import { TrickMenu, type Trick } from "@/components/TrickMenu";
import { api } from "@/lib/api";
import { sampleTrickGroups } from "@/lib/tricks";

// Console controls that work before the backend: the mode switch, and picking a trick fills the input with its prompt
// (MOTION.md / SCREENS: "Pick a trick and it fills the box above, word for word"). Sending is phase 5.
type Mode = "trick" | "ask";
/** What the live Console does with a send: the text, the mode, and the picked trick if the text is still its prompt. */
export type SendHandler = (text: string, mode: Mode, preset: Trick | null) => Promise<boolean>;
const Ctx = createContext<{ mode: Mode; setMode: (m: Mode) => void; picked: Trick | null; picks: number; pick: (t: Trick) => void } | null>(null);
const useConsole = () => useContext(Ctx)!;

export function ConsoleProvider({ initialMode, children }: { initialMode: Mode; children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [{ picked, picks }, setPick] = useState<{ picked: Trick | null; picks: number }>({ picked: null, picks: 0 });
  const pick = (t: Trick) => setPick((p) => ({ picked: t, picks: p.picks + 1 }));
  return <Ctx.Provider value={{ mode, setMode, picked, picks, pick }}>{children}</Ctx.Provider>;
}

export function ModeSwitch() {
  const { mode, setMode } = useConsole();
  const item = (on: boolean) =>
    `type-body-strong px-(--space-4) py-(--space-2) rounded-full ${on ? "bg-bg-surface border border-border-default text-text-primary" : "text-text-secondary"}`;
  return (
    <div className="flex gap-(--space-1) items-center p-(--space-1) bg-bg-sunken rounded-full self-start" role="group" aria-label="Mode">
      <button type="button" aria-pressed={mode === "trick"} className={item(mode === "trick")} onClick={() => setMode("trick")}>
        Try to trick it
      </button>
      <button type="button" aria-pressed={mode === "ask"} className={item(mode === "ask")} onClick={() => setMode("ask")}>
        Just ask
      </button>
    </div>
  );
}

export function ConsoleInput({ onSend, ...props }: Omit<React.ComponentProps<typeof AttackInput>, "defaultValue" | "autoFocus" | "onSend"> & { onSend?: SendHandler }) {
  const { mode, picked, picks } = useConsole();
  // Every pick, even of the same trick, remounts the box with its exact prompt and puts the caret in it, ready to send.
  return (
    <AttackInput
      key={picks}
      defaultValue={picked?.prompt ?? ""}
      autoFocus={!!picked}
      onSend={onSend && ((text) => onSend(text, mode, picked && text === picked.prompt ? picked : null))}
      {...props}
    />
  );
}

/** The Trick menu shows in "Try to trick it" mode only. Figma's hover stays until the visitor picks a trick. */
export function ConsoleTricks({ dimmed, forceHover, tried }: { dimmed?: boolean; forceHover?: string; tried: string[] }) {
  const { mode, picked, pick } = useConsole();
  // The prompts come from GET /attacks word for word (D17); the local copy stands in when the agent is down.
  const { data: attacks } = useQuery({ queryKey: ["attacks"], queryFn: api.attacks, staleTime: Infinity });
  if (mode !== "trick") return null;
  const groups = sampleTrickGroups.map((g) => ({ ...g, tricks: g.tricks.map((t) => ({ ...t, prompt: attacks?.find((a) => a.id === t.id)?.prompt ?? t.prompt })) }));
  return (
    <TrickMenu
      groups={groups}
      tried={tried}
      dimmed={dimmed}
      forceHover={picked ? undefined : forceHover}
      onPick={(t) => {
        pick(t);
        window.scrollTo({ top: 0 });
      }}
      className="w-full"
    />
  );
}
