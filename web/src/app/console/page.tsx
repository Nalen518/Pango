import { Suspense } from "react";
import { ConsoleView, consoleStates, type ConsoleState } from "./ConsoleView";
import { LiveConsole } from "./LiveConsole";

// Console (Figma page 54:1179). Live from the agent by default; ?state= still shows a static Figma frame.
export default function ConsolePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const role = q.role === "owner" ? "owner" : "visitor";
  if (!(consoleStates as readonly string[]).includes(String(q.state))) return <LiveConsole role={role} account={typeof q.account === "string" ? q.account : undefined} />;
  return <ConsoleView state={q.state as ConsoleState} role={role} />;
}
