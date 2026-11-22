"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { AttackInput } from "@/components/AttackInput";
import { TrickMenu, type Trick } from "@/components/TrickMenu";
import { sampleTrickGroups } from "@/lib/tricks";

// Console controls that work before the backend: the mode switch, and picking a trick fills the input with its prompt
// (MOTION.md / SCREENS: "Pick a trick and it fills the box above, word for word"). Sending is phase 5.
type Mode = "trick" | "ask";
const Ctx = createContext<{ mode: Mode; setMode: (m: Mode) => void; picked: Trick | null; pick: (t: Trick) => void } | null>(null);
const useConsole = () => useContext(Ctx)!;

export function ConsoleProvider({ initialMode, children }: { initialMode: Mode; children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [picked, pick] = useState<Trick | null>(null);
  return <Ctx.Provider value={{ mode, setMode, picked, pick }}>{children}</Ctx.Provider>;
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

export function ConsoleInput(props: Omit<React.ComponentProps<typeof AttackInput>, "defaultValue" | "autoFocus">) {
  const { picked } = useConsole();
  // A pick remounts the box with the trick's exact prompt and puts the caret in it, ready to send.
  return <AttackInput key={picked?.id ?? "empty"} defaultValue={picked?.prompt ?? ""} autoFocus={!!picked} {...props} />;
}

/** The Trick menu shows in "Try to trick it" mode only. Figma's hover stays until the visitor picks a trick. */
export function ConsoleTricks({ dimmed, forceHover }: { dimmed?: boolean; forceHover?: string }) {
  const { mode, picked, pick } = useConsole();
  if (mode !== "trick") return null;
  return (
    <TrickMenu
      groups={sampleTrickGroups}
      tried={["fake-split"]}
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
